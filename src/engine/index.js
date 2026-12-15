/**
 * 게임 엔진 진입점. React·Vite 와 무관한 순수 JS.
 *
 *   const engine = createEngine({ cardsById, copiesById })
 *   let state = engine.newGame({ deck, playerCount: 5, seed: 42 })
 *   state = engine.apply(state, { type: 'ADVANCE', player: 0 })
 *
 * apply 는 원래 상태를 바꾸지 않고 새 상태를 돌려준다. 규칙 위반이면 RuleError 를 던진다.
 *
 * 행동(action) 종류
 *   ADVANCE  { player }                                   단계 넘기기 (시작 → 드로우 → 메인)
 *   DRAW     { player, from? }                            드로우 페이즈: 2장 뽑기 (시로코 from)
 *   PLAY     { player, copyId, target?, targetCard? }     카드 사용 (AP 비용)
 *   EX       { player, target?, targetCard? }             EX 스킬 (AP 비용, 소진)
 *   ABILITY  { player, cards?, targetCard? }              직접 쓰는 능력 (지금은 없음)
 *   RESPOND  { player, copyId | null }                    공격·결투·잡화점 대응 (null = 내지 않음)
 *   CHOOSE   { player, option }                           반응 스킬을 쓸지, 무엇을 고를지
 *   END_TURN { player, discard?: [copyId], scroll?: copyId }  차례 끝 (손패가 생명력보다 많으면 그만큼 버림. scroll: 이즈나 닌닌! 두루마리)
 */
import { AP_MAX, cardOf, fail, gainAp, isChar, isDodgeCard, isLifesaverCard, isPileCard, isShotCard, log, nameOf, RuleError } from './helpers.js'
import { characterCandidates, createGame } from './setup.js'
import { advance, drawPhase, endDiscardCount, endTurn } from './turn.js'
import { isPlayableInPlay, needsTarget, playCard } from './effects/index.js'
import { choose, respond, responderOf, settle } from './pending.js'
import { abilityOf, exInfoOf, statusCardsOf, useAbility, useEx } from './skills.js'
import { viewFor, actorOf } from './view.js'

export { RuleError, viewFor, actorOf }

const PHASE_NAME = { start: '시작 페이즈', draw: '드로우 페이즈', play: '메인 페이즈' }

function requireTurn(s, i, phase) {
  if (s.pending.length) fail('다른 플레이어의 대응을 기다리는 중입니다.')
  if (s.turn.player !== i) fail('지금은 그 플레이어의 차례가 아닙니다.')
  if (s.turn.phase !== phase) fail(`${PHASE_NAME[phase] ?? phase}가 아닙니다.`)
}

/** 메인 페이즈에 카드·능력을 쓸 수 있는지 (재장전 뒤에는 차례를 끝내야 함) */
function requireMain(s, i) {
  requireTurn(s, i, 'play')
  if (s.turn.mustEnd) fail('재장전을 써서 차례를 끝내야 합니다.')
}

/** 자유 타이밍: 내 메인 페이즈, 또는 공격·결투에 내가 대응할 때 */
function requireFree(s, i) {
  const top = s.pending.at(-1)
  if (!top) return requireMain(s, i)
  if (responderOf(top) !== i || !(top.type === 'attack' || top.type === 'duel')) fail('지금은 쓸 수 없습니다.')
  if (top.type === 'attack' && top.stage !== 'respond') fail('지금은 쓸 수 없습니다.')
}

/**
 * 내 차례에는 행동(카드·능력 사용)과 EX 스킬 중 하나만 한다.
 *   EX 스킬을 쓴 차례에는 카드·능력을 쓸 수 없고, 카드·능력을 쓴 차례에는 EX 스킬을 쓸 수 없다.
 *   반응 EX(아스나 직감)와 freeAction EX는 예외. 대응(RESPOND·CHOOSE)은 행동이 아님.
 */
function requireNoExThisTurn(s, i) {
  if (s.turn.player === i && s.turn.used?.exTurn) fail('이번 차례에 EX 스킬을 써서 카드·능력을 쓸 수 없습니다.')
}
function markActed(s, i) {
  if (s.turn.player === i) s.turn.used = { ...(s.turn.used ?? {}), acted: true }
}

/**
 * 상태 복사: 로그는 덧붙이기만 하고 지난 줄을 고치지 않으므로 배열만 새로 만들고 줄은 함께 쓴다
 * (판이 길어질수록 커지는 로그를 행동 후보마다 깊은 복사하지 않도록)
 */
function cloneState(state) {
  const { log, ...rest } = state
  const s = structuredClone(rest)
  s.log = log ? log.slice() : log
  return s
}

export function apply(db, state, action) {
  if (state.winner) fail('게임이 이미 끝났습니다.')
  const s = cloneState(state)
  const ctx = { s, db }
  const i = action.player
  if (!s.players[i]?.alive) fail('행동할 수 없는 플레이어입니다.')
  const arisuBefore = arisuSnapshot(ctx)

  switch (action.type) {
    case 'ADVANCE':
      if (s.pending.length) fail('다른 플레이어의 대응을 기다리는 중입니다.')
      if (s.turn.player !== i) fail('지금은 그 플레이어의 차례가 아닙니다.')
      advance(ctx, i)
      break
    case 'DRAW':
      requireTurn(s, i, 'draw')
      drawPhase(ctx, i, action)
      break
    case 'PLAY':
      requireMain(s, i)
      requireNoExThisTurn(s, i)
      playCard(ctx, i, action)
      markActed(s, i)
      if (s.turn.player === i) s.turn.used = { ...(s.turn.used ?? {}), cardPlayed: true }
      break
    case 'EX': {
      const info = exInfoOf(ctx, i)
      if (info?.timing === 'free') requireFree(s, i)
      else requireMain(s, i)
      const own = s.turn.player === i && !info?.freeAction
      if (own && s.turn.used?.acted) fail('이번 차례에 카드·능력을 써서 EX 스킬을 쓸 수 없습니다.')
      useEx(ctx, i, action)
      if (own) s.turn.used = { ...(s.turn.used ?? {}), exTurn: true }
      break
    }
    case 'ABILITY': {
      const a = abilityOf(ctx, i)
      if (a?.timing === 'free') requireFree(s, i)
      else requireMain(s, i)
      // 이즈나 닌닌!처럼 EX 스킬과 함께 쓸 수 있는 능력은 "행동 또는 EX" 규칙에서 빠진다
      if (!a?.withEx) requireNoExThisTurn(s, i)
      useAbility(ctx, i, action)
      if (!a?.withEx) markActed(s, i)
      break
    }
    case 'RESPOND':
      respond(ctx, i, action)
      break
    case 'CHOOSE':
      choose(ctx, i, action)
      break
    case 'END_TURN':
      requireTurn(s, i, 'play')
      endTurn(ctx, i, action.discard ?? [], action.scroll ?? null)
      break
    default:
      fail(`알 수 없는 행동: ${action.type}`)
  }
  settle(ctx)
  arisuGain(ctx, arisuBefore)
  return s
}

// ── 아리스 세상의 규칙을 깨겠습니다!: 내 앞에 장착 카드(장비·감옥·다이너마이트·결속 장착 카드)가 놓일 때마다 AP 1 ──
const isEquipCard = (card) => card?.type === 'equipment' || card?.type === 'bond'
function arisuSnapshot(ctx) {
  const out = new Map()
  for (const p of ctx.s.players) if (p.alive && isChar(ctx, p.index, 'arisu')) out.set(p.index, new Set(p.inPlay))
  return out
}
function arisuGain(ctx, before) {
  for (const [i, prev] of before) {
    const p = ctx.s.players[i]
    if (!p.alive || ctx.s.winner) continue
    const n = p.inPlay.filter((c) => !prev.has(c) && isEquipCard(cardOf(ctx.db, c))).length
    if (!n) continue
    const was = p.ap ?? 0
    gainAp(ctx, i, n)
    if (p.ap > was) log(ctx, `${nameOf(ctx, i)} 세상의 규칙을 깨겠습니다!: AP +${p.ap - was} (AP ${p.ap}/${AP_MAX})`, { t: 'refresh', player: i })
  }
}

/** 실제로 적용해 보고 되는 것만 남긴다 */
function filterLegal(db, state, candidates) {
  return candidates.filter((a) => {
    try {
      apply(db, state, a)
      return true
    } catch (e) {
      if (e instanceof RuleError) return false
      throw e
    }
  })
}

/** EX 스킬 후보 (대상·방식마다 하나씩) */
function exCandidates(db, s, i) {
  const ctx = { s, db }
  const info = exInfoOf(ctx, i)
  if (!info || info.timing === 'reaction' || !s.players[i].exReady) return []
  const others = s.players.filter((q) => q.alive && q.index !== i).map((q) => q.index)
  const base = { type: 'EX', player: i }
  if (info.target === 'none') return [base]
  if (info.target === 'anyOrSelf') {
    const out = []
    for (const t of [i, ...others]) {
      const st = statusCardsOf(ctx, t)
      if (!st.length) out.push({ ...base, target: t })
      for (const c of st) out.push({ ...base, target: t, targetCard: c })
    }
    return out
  }
  return others.map((t) => ({ ...base, target: t }))
}

/**
 * 그 플레이어가 자기 메인 페이즈라면 지금 EX 스킬을 쓸 수 있는지 (화면 표시용: 준비·AP·대상·조건을 모두 확인).
 * 지금 대응을 기다리는 중이든 남의 차례든 상관없이 "자기 차례였다면"으로 본다.
 */
export function exUsableAsMain(db, state, i) {
  const p = state.players[i]
  if (!p?.alive || !p.exReady) return false
  // 반응으로 쓰는 EX는 정해진 때가 오면 물어보므로, 준비되어 있고 AP가 충분하면 쓸 수 있는 상태
  const info = exInfoOf({ s: state, db }, i)
  if (info?.timing === 'reaction') return p.ap >= info.cost
  const own = state.turn?.player === i
  const probe = { ...state, pending: [], turn: { ...state.turn, player: i, phase: 'play', mustEnd: false, used: own ? state.turn.used : {} } }
  return filterLegal(db, probe, exCandidates(db, probe, i)).length > 0
}

/** 능력 후보. 고를 카드가 필요한 능력은 대표 조합 하나만 (화면에서 직접 고름) */
function abilityCandidates(db, s, i) {
  const a = abilityOf({ s, db }, i)
  if (!a) return []
  if (a.candidates) return a.candidates({ s, db }, i)
  const p = s.players[i]
  return p.hand.length >= 2 ? [{ type: 'ABILITY', player: i, cards: p.hand.slice(-2) }] : []
}

/** 대가로 버릴 기본 카드: 빗나감!·뱅!·회복이 아닌 카드를 먼저 */
export function cheapestCost(db, hand, except) {
  const rank = (c) => {
    const card = cardOf(db, c)
    if (isLifesaverCard(card)) return 3
    if (isDodgeCard(card)) return 2
    if (isShotCard(card)) return 1
    return 0
  }
  const rest = hand.filter((c) => c !== except)
  if (!rest.length) return null
  return rest.reduce((best, c) => (rank(c) < rank(best) ? c : best), rest[0])
}

/**
 * 지금 가능한 행동 목록 (화면의 버튼 활성화, 테스트, AI 에 사용).
 * 대상이 여럿인 카드는 대상마다 하나씩 나열한다. 손패 대상은 targetCard: 'hand' 하나로 묶는다.
 */
export function listActions(db, state) {
  if (state.winner) return []
  const s = state
  const top = s.pending.at(-1)

  if (top) {
    const i = responderOf(top)
    const p = s.players[i]
    if (top.type === 'store') return top.revealed.map((copyId) => ({ type: 'RESPOND', player: i, copyId }))
    if (top.type === 'choice') return top.options.map((o) => ({ type: 'CHOOSE', player: i, option: o.id }))
    const options = [...new Set([...p.hand, ...p.inPlay])].map((copyId) => ({ type: 'RESPOND', player: i, copyId }))
    const extra = [...exCandidates(db, s, i), ...abilityCandidates(db, s, i)]
    return [...filterLegal(db, s, [...options, ...extra]), { type: 'RESPOND', player: i, copyId: null }]
  }

  const i = s.turn.player
  const p = s.players[i]
  if (s.turn.phase === 'start') return [{ type: 'ADVANCE', player: i }]
  if (s.turn.phase === 'draw') {
    if (s.turn.drawn) return [{ type: 'ADVANCE', player: i }]
    const draws = [{ type: 'DRAW', player: i }]
    for (const q of s.players) if (q.alive && q.index !== i) draws.push({ type: 'DRAW', player: i, from: q.index })
    return filterLegal(db, s, draws)
  }
  if (s.turn.phase !== 'play') return []

  const others = s.players.filter((q) => q.alive && q.index !== i)
  const candidates = []
  const fromPlay = (card) => card?.id === 'bond-drone-attack' || isPlayableInPlay(card)
  const inPlayUsable = p.inPlay.filter((c) => fromPlay(cardOf(db, c)))
  const usable = [...p.hand, ...inPlayUsable]
  for (const copyId of usable) {
    const card = cardOf(db, copyId)
    if (isPileCard(card) && !fromPlay(card) && card.id !== 'status-hongwha') continue
    const inPlay = inPlayUsable.includes(copyId)
    // 대가: 함께 버릴 손패 1장 (기본은 가장 덜 아까운 카드, 화면에서 바꿀 수 있음)
    let paid = {}
    if (card.cost && !inPlay) {
      const cost = cheapestCost(db, p.hand, copyId)
      if (cost == null) continue
      paid = { cost }
    }
    // 대상을 고르는 카드만 대상마다 나열한다 (회복·수송 차량 등은 대상 없이 한 가지)
    if (!needsTarget({ s, db }, i, card, copyId)) {
      candidates.push({ type: 'PLAY', player: i, copyId, ...paid })
      continue
    }
    const needsCard = card.effects?.some((e) => e.kind === 'steal' || e.kind === 'force_discard')
    const selfOk = card.effects?.some((e) => e.target === 'chosen_player') || card.id === 'eq-bomb'
    const pool = selfOk ? [p, ...others] : others
    for (const q of pool) {
      if (!needsCard) candidates.push({ type: 'PLAY', player: i, copyId, target: q.index, ...paid })
      else for (const targetCard of ['hand', ...q.inPlay]) candidates.push({ type: 'PLAY', player: i, copyId, target: q.index, targetCard, ...paid })
    }
  }
  candidates.push(...exCandidates(db, s, i), ...abilityCandidates(db, s, i))
  const excess = endDiscardCount({ s, db }, i).total
  candidates.push({ type: 'END_TURN', player: i, discard: p.hand.slice(0, excess) })
  return filterLegal(db, s, candidates)
}

export { exInfoOf, abilityOf }

export function createEngine(db) {
  return {
    newGame: (opts) => createGame(db, opts),
    characterCandidates: (opts) => characterCandidates(db, opts),
    apply: (state, action) => apply(db, state, action),
    listActions: (state) => listActions(db, state),
    exInfo: (state, i) => exInfoOf({ s: state, db }, i),
    exUsableAsMain: (state, i) => exUsableAsMain(db, state, i),
    ability: (state, i) => abilityOf({ s: state, db }, i),
    endDiscards: (state, i) => endDiscardCount({ s: state, db }, i).total,
    viewFor,
    actorOf,
  }
}
