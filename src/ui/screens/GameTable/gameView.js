/** 게임 화면에서 쓰는 도우미 (엔진 상태 → 화면 정보). React 와 무관한 순수 함수 */
import { apMaxOf, distance, rangeOf, equipActive, isLifesaverCard } from '../../../engine/helpers.js'
import { fixJosa } from '../../../engine/josa.js'

export { fixJosa }

export const PHASES = [
  ['start', '시작'],
  ['draw', '드로우'],
  ['play', '메인'],
  ['end', '끝'],
]
export const PHASE_LABEL = { start: '시작 페이즈', draw: '드로우 페이즈', play: '메인 페이즈', over: '게임 끝' }

export const cardOfCopy = (db, copyId) => db.cardsById.get(db.copiesById.get(copyId)?.card)

export const playerName = (db, p) => cardOfCopy(db, p.character)?.name ?? ''

/**
 * 좌석 위치 (테이블 영역 기준 %). 시점 플레이어(me)는 아래 가운데에 따로 그리므로
 * 나머지를 시계 방향(화면에서 아래 → 왼쪽 → 위 → 오른쪽) 순서로 타원 위에 고르게 놓는다.
 */
export function seatPositions(n, me) {
  const out = {}
  for (let k = 1; k < n; k++) {
    const idx = (me + k) % n
    const deg = 90 + (k * 360) / n
    const rad = (deg * Math.PI) / 180
    out[idx] = { left: 50 + 43 * Math.cos(rad), top: 42 + 36 * Math.sin(rad) }
  }
  return out
}

/**
 * 세로 폰 배치: 상대 자리를 왼쪽 열(아래→위) · 위 줄(왼→오) · 오른쪽 열(위→아래) 순서로 (내 다음 사람이 왼쪽 아래).
 * 값은 테이블 영역 안의 % 위치 (자리 가운데).
 */
const PORTRAIT_SLOTS = {
  1: [[50, 9]],
  2: [[25, 12], [75, 12]],
  3: [[19, 34], [50, 9], [81, 34]],
  4: [[19, 34], [32, 9], [68, 9], [81, 34]],
  5: [[19, 40], [19, 17], [50, 7], [81, 17], [81, 40]],
  6: [[19, 42], [19, 22], [33, 5], [67, 5], [81, 22], [81, 42]],
}
export function seatSlotsPortrait(n, me) {
  const slots = PORTRAIT_SLOTS[n - 1] ?? PORTRAIT_SLOTS[6]
  const out = {}
  for (let k = 1; k < n; k++) {
    const [left, top] = slots[k - 1]
    out[(me + k) % n] = { left, top }
  }
  return out
}

/** a 가 b 를 볼 때의 거리와, a 의 사거리 */
export function distanceInfo(state, db, a, b) {
  const ctx = { s: state, db }
  return { distance: distance(ctx, a, b), range: rangeOf(ctx, a) }
}

/**
 * listActions 결과를 화면 조작용으로 정리.
 *   plays     : copyId → [PLAY 행동] (손패에서 쓸 수 있는 카드)
 *   responses : copyId → RESPOND 행동 (대응으로 낼 수 있는 카드)
 *   pass      : '내지 않음' RESPOND 행동
 *   draw, endTurn : 해당 행동 (가능할 때만)
 */
export function groupActions(actions) {
  const plays = new Map()
  const responses = new Map()
  let pass = null
  const draws = []
  let endTurn = null
  let advance = null
  const ex = []
  const ability = []
  const choices = []
  for (const a of actions) {
    if (a.type === 'PLAY') {
      if (!plays.has(a.copyId)) plays.set(a.copyId, [])
      plays.get(a.copyId).push(a)
    } else if (a.type === 'RESPOND') {
      if (a.copyId == null) pass = a
      else responses.set(a.copyId, a)
    } else if (a.type === 'DRAW') draws.push(a)
    else if (a.type === 'END_TURN') endTurn = a
    else if (a.type === 'ADVANCE') advance = a
    else if (a.type === 'EX') ex.push(a)
    else if (a.type === 'ABILITY') ability.push(a)
    else if (a.type === 'CHOOSE') choices.push(a)
  }
  return { plays, responses, pass, draws, draw: draws.find((a) => a.from == null) ?? null, endTurn, advance, ex, ability, choices }
}

/**
 * 플레이어 상태 표시 (자리·현황판에 쓰는 작은 표시들).
 *   [{ key, label, tip, tone }]  tone: good / bad / info
 */
export function playerBadges(state, db, i) {
  const p = state.players[i]
  const out = []
  const card = (c) => cardOfCopy(db, c)
  if (p.shield?.amount) out.push({ key: 'shield', label: `보호막 ${p.shield.amount}`, tip: '보호막', tone: 'good', icon: 'shield' })
  if (p.invincible === state.turn?.number || p.exInvincible) out.push({ key: 'inv', label: '무적', tip: '무적', tone: 'good', icon: 'immortal' })
  if (p.fury) out.push({ key: 'fury', label: `분노 ${p.fury}`, tip: '분노', tone: 'info', icon: 'fury' })
  for (const c of p.inPlay) {
    const k = card(c)
    if (k?.type === 'status') out.push({ key: c, label: k.name, tip: k.name, tone: 'bad', icon: k.icons?.[0]?.[0] })
  }
  // 이즈나 닌닌!: 두루마리 (뒷면으로 놓은 카드 — 본인에게만 카드 이름이 보임)
  if ((p.stash ?? []).length) out.push({ key: 'stash', label: `두루마리 ${p.stash.length}`, tip: p.stash.every((x) => x.copyId) ? p.stash.map((x) => card(x.copyId)?.name).join(', ') : '닌닌!으로 뒷면으로 놓은 카드', tone: 'info' })
  if ((p.flipped ?? []).length) out.push({ key: 'flip', label: `소진 ${p.flipped.length}`, tip: '소진된 카드는 쓸 수 없고 효과가 없음. 다음 차례가 끝나면 앞면', tone: 'bad' })
  if (state.turn?.player === i && state.turn.used?.exTurn) out.push({ key: 'exturn', label: 'EX 사용', tip: '이번 차례 카드·능력 사용 불가', tone: 'bad' })
  return out
}

/** 앞에 놓인 카드가 지금 효과가 없는지 (아즈사 능력·마키 능력) */
export const inactiveInPlay = (state, db, i, copyId) => !equipActive({ s: state, db }, i, copyId)
/** 소진된(뒤집힌) 카드인지 */
export const exhaustedInPlay = (state, i, copyId) => (state.players[i].flipped ?? []).some((x) => x.copyId === copyId)

export const apMaxOfState = () => apMaxOf()

/**
 * 대응 대기 항목 설명 (구경하는 쪽 시점). 두 줄로:
 *   { head: 누가 누구에게 무엇을, sub: 지금 누가 무엇을 하는 중 }
 */
export function describePending(db, state, item) {
  const P = (i) => playerName(db, state.players[i])
  if (item.type === 'attack') {
    const how = item.need === 'dodge' ? '빗나감!으로 막을 수 있음' : item.need === 'attack' ? '뱅!을 버려 막을 수 있음' : '막을 수 없음'
    return {
      source: item.source,
      target: item.target,
      head: fixJosa(`${item.label} · 피해 ${item.amount ?? 1}`),
      sub: fixJosa(`${P(item.target)}의 대응 (${how})`),
    }
  }
  if (item.type === 'duel') return { source: item.challenger, target: item.target, head: '결투', sub: fixJosa(`${P(item.current)}이(가) 뱅!을 낼 차례`) }
  if (item.type === 'store') return { head: item.label, sub: fixJosa(`${P(item.order[0])}이(가) 펼친 카드 중 1장을 고르는 중`) }
  if (item.type === 'choice') return { head: P(item.player), sub: fixJosa(item.prompt) }
  return { head: item.type, sub: '' }
}

/**
 * 내가 공격받았을 때의 안내: 무엇에 맞는지 + 막지 않으면 어떻게 되는지 (예상 결과).
 *   → { title, outcome, pass }   pass: "막지 않음" 버튼에 붙일 결과
 */
export function describeIncoming(db, state, item, me) {
  const P = (i) => playerName(db, state.players[i])
  const p = state.players[me]
  if (item.type === 'duel') {
    return {
      title: fixJosa(`결투! ${P(item.challenger)} vs ${P(item.target)} — 내가 뱅!을 낼 차례입니다.`),
      outcome: '뱅!을 내면 상대 차례로 넘어가고, 못 내면 생명력을 잃습니다.',
      pass: lossText(db, state, p, 1),
    }
  }
  const amount = item.amount ?? 1
  const src = item.source != null ? P(item.source) : '누군가'
  const how = item.need === 'dodge' ? '빗나감!을 내면 피해 없이 막습니다.' : item.need === 'attack' ? '뱅!을 버리면 막습니다.' : '막을 방법이 없습니다.'
  return {
    title: fixJosa(`${src}이(가) ${item.label}(으)로 나를 공격합니다! (피해 ${amount})`),
    outcome: how,
    pass: lossText(db, state, p, amount),
  }
}

/** 생명력을 amount 잃을 때 예상 결과 (보호막 먼저, 생명력 0 이하면 손패의 회복으로 버틸 수 있는지) */
function lossText(db, state, p, amount) {
  const shield = p.shield?.amount ?? 0
  const absorbed = Math.min(shield, amount)
  const rest = Math.min(2, amount - absorbed)
  if (rest <= 0) return `보호막 ${shield} → ${shield - absorbed}`
  const after = p.hp - rest
  const pre = absorbed ? `보호막 ${absorbed} 소모, ` : ''
  if (after > 0) return `${pre}생명력 ${p.hp} → ${after}`
  const savers = (p.hand ?? []).filter((c) => isLifesaverCard(cardOfCopy(db, c))).length
  const alive = state.players.filter((q) => q.alive).length
  if (alive > 2 && savers >= 1 - after) return `${pre}생명력 ${p.hp} → ${after} · 회복 ${1 - after}장으로 버팀`
  return `${pre}생명력 ${p.hp} → ${after} · 전투 불능!`
}
