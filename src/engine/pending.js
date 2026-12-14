/**
 * 대응 대기열 (s.pending, 맨 뒤가 지금 처리할 항목).
 *
 * - attack : 공격 (attack.js). 대상이 빗나감!(need='dodge') 또는 뱅!(need='attack')을 내거나, 내지 않으면 명중
 * - duel   : current 가 뱅!을 내면 상대에게 차례가 넘어가고, 못 내면 생명력 −1
 * - store  : order[0] 이 펼친 카드 중 1장을 가져감
 * - choice : player 가 options 중 하나를 고름 (반응 스킬 쓸지, 버릴 카드 고르기 등). kind 로 처리 방법을 고른다
 *
 * 대응 행동 = { type: 'RESPOND', player, copyId } — copyId 이 null 이면 "내지 않음"
 * 고르기 행동 = { type: 'CHOOSE', player, option }
 */
import { atkKind, hitAttack, newAttack, processTargeting, declareAttack, removePending, applyWeaponBoost, bangMissed, aruSide, askSuzumi } from './attack.js'
import { damage } from './damage.js'
import { trackHongwha } from './helpers.js'
import { fixJosa } from './josa.js'
import { randomInt } from './rng.js'
import {
  cardLabel,
  cardOf,
  discardCard,
  discardFromPlay,
  drawTo,
  fail,
  inRange,
  isChar,
  isStealthed,
  isDodgeCard,
  isShotCard,
  isTemporaryEquip,
  log,
  nameOf,
  nextAlive,
  nextId,
  placeStatus,
  removeFromHand,
  removeFromPlay,
} from './helpers.js'
import { beginTurn } from './turn.js'
import { forceDiscard } from './effects/index.js'

export function responderOf(item) {
  if (item.type === 'attack') return item.target
  if (item.type === 'duel') return item.current
  if (item.type === 'store') return item.order[0]
  if (item.type === 'choice') return item.player
  return null
}

/** 대응으로 낼 수 있는 카드인지. 모모이 크리에이티브 센스: 뱅! 카드와 빗나감! 카드를 서로 바꿔 쓸 수 있다 */
const matches = (ctx, i, item, card) => {
  const momoi = isChar(ctx, i, 'momoi')
  if (item.need === 'dodge') return isDodgeCard(card) || (momoi && isShotCard(card))
  return isShotCard(card) || (momoi && isDodgeCard(card))
}
/** 결투에 낼 수 있는 카드 */
const duelCard = (ctx, i, card) => isShotCard(card) || (isChar(ctx, i, 'momoi') && isDodgeCard(card))

/** 공격을 막는 데 낼 수 있는 앞에 놓인 카드 (페로로 인형 = 빗나감!) */
const isPeroro = (ctx, copyId) => cardOf(ctx.db, copyId)?.id === 'bond-peroro'
/** 앞에 놓인 녹색 빗나감! (철판·성서 등) */
const isPlayDodge = (card) => isTemporaryEquip(card) && card.effects?.some((e) => e.kind === 'dodge')

const HANDLERS = {
  attack(ctx, i, item, copyId) {
    if (copyId) {
      const p = ctx.s.players[i]
      const card = cardOf(ctx.db, copyId)
      const fromPlay = p.inPlay.includes(copyId) && (isPeroro(ctx, copyId) || isPlayDodge(card))
      if (fromPlay) {
        if ((p.flipped ?? []).some((x) => x.copyId === copyId)) fail('소진된 카드는 쓸 수 없습니다.')
        if (item.need !== 'dodge') fail(`${card.name}은(는) 빗나감!으로만 쓸 수 있습니다.`)
        if (isTemporaryEquip(card) && (ctx.s.placed ?? {})[copyId] === ctx.s.turn.number) fail(`${card.name}은(는) 놓은 차례에는 쓸 수 없습니다.`)
        removeFromPlay(p, copyId)
      } else {
        if (!matches(ctx, i, item, card)) fail(item.need === 'dodge' ? '빗나감!으로만 피할 수 있습니다.' : '뱅!을 버려야 막을 수 있습니다.')
        removeFromHand(p, copyId)
      }
      item.remaining -= 1
      const voided = item.remaining > 0
      log(
        ctx,
        voided && item.aimed
          ? `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 냈습니다. 조준: 빗나감!이 ${item.remaining}개 더 필요합니다.`
          : voided
          ? `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 냈지만 일발필중으로 무효가 됩니다.`
          : `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}(으)로 ${item.label}을(를) 막습니다.`,
        { t: 'respond', player: i, copyId, ...(voided ? {} : { atk: atkKind(item) }) }, // 공격 종류는 다 막았을 때만 (연출용)
      )
      discardCard(ctx, copyId)
      // 회피·성서: 빗나감! + 카드 뽑기
      const extra = card.effects?.find((e) => e.kind === 'dodge')?.draw
      if (extra) {
        const n = drawTo(ctx, i, extra)
        if (n) log(ctx, `${nameOf(ctx, i)} 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
      }
      if (item.remaining <= 0) {
        removePending(ctx, item.id)
        bangMissed(ctx, item)
      }
      return
    }
    log(ctx, `${nameOf(ctx, i)} ${item.label}을(를) 막지 못했습니다.`, { t: 'nohit', player: i, atk: atkKind(item) })
    hitAttack(ctx, item)
  },

  duel(ctx, i, item, copyId) {
    const other = i === item.challenger ? item.target : item.challenger
    if (copyId) {
      const card = cardOf(ctx.db, copyId)
      if (!duelCard(ctx, i, card)) fail('결투에서는 뱅!만 낼 수 있습니다.')
      removeFromHand(ctx.s.players[i], copyId)
      discardCard(ctx, copyId)
      item.current = other
      log(ctx, `${nameOf(ctx, i)} 결투: ${cardLabel(ctx, copyId)}을(를) 냅니다.`, { t: 'respond', player: i, copyId })
      return
    }
    removePending(ctx, item.id)
    log(ctx, `${nameOf(ctx, i)} 결투에서 졌습니다.`, { t: 'duel_lost', player: i })
    damage(ctx, i, 1, other)
  },

  store(ctx, i, item, copyId) {
    if (!copyId || !item.revealed.includes(copyId)) fail('펼쳐진 카드 중 1장을 고르세요.')
    item.revealed.splice(item.revealed.indexOf(copyId), 1)
    item.order.shift()
    ctx.s.players[i].hand.push(copyId)
    log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 가져갑니다.`, { t: 'store_pick', player: i, copyId })
    if (item.revealed.length === 0) removePending(ctx, item.id)
  },
}

export function respond(ctx, i, action) {
  const item = ctx.s.pending.at(-1)
  if (!item) fail('지금은 대응할 상황이 아닙니다.')
  if (item.type === 'choice') fail('고를 항목이 있습니다.')
  if (responderOf(item) !== i) fail('지금 대응할 차례가 아닙니다.')
  if (item.type === 'attack' && item.stage !== 'respond') fail('아직 대응할 단계가 아닙니다.')
  HANDLERS[item.type](ctx, i, item, action.copyId ?? null)
}

// ── 고르기 (choice) ──
const findAttack = (ctx, id) => ctx.s.pending.find((x) => x.id === id && x.type === 'attack')

const CHOICES = {
  /** 난투극: 그 플레이어에게서 버리게 할 카드 */
  brawl(ctx, item, option) {
    forceDiscard(ctx, item.player, item.target, option)
  },
  snipe(ctx, item, option) {
    applyWeaponBoost(ctx, item, option)
  },
  aim(ctx, item, option) {
    applyWeaponBoost(ctx, item, option)
  },
  /** 페로로 인형 도발: 다른 플레이어에게 쓴 뱅!의 대상을 나로 바꾼다 (그 뒤 빗나감!으로 막을 수 있음) */
  taunt(ctx, item, option) {
    const atk = findAttack(ctx, item.attackId)
    if (option !== 'yes' || !atk) return
    const p = ctx.s.players[item.player]
    const doll = p.inPlay.find((c) => isPeroro(ctx, c))
    if (!doll) return
    const before = atk.target
    atk.target = item.player
    log(ctx, `${nameOf(ctx, item.player)} 도발: ${nameOf(ctx, before)} 대신 ${atk.label}의 대상이 됩니다.`, {
      t: 'ability',
      player: item.player,
      target: before,
      copyId: doll,
    })
  },
  /** 유우카 능력: 덱 위 3장 중 되돌릴 1장 */
  yuuka_draw(ctx, item, option) {
    const p = ctx.s.players[item.player]
    if (!item.revealed.includes(option)) fail('펼친 카드 중 되돌릴 1장을 고르세요.')
    for (const copyId of item.revealed) if (copyId !== option) p.hand.push(copyId)
    ctx.s.deck.push(option)
    log(ctx, `${nameOf(ctx, item.player)} 최적해 도출: 2장을 가져오고 1장을 덱 위에 되돌립니다.`, { t: 'draw', player: item.player, count: 2 })
    item.revealed = []
  },
  /** 이오리 EX: 뱅!을 쓸 대상 고르기 (남은 횟수만큼 반복) */
  iori_target(ctx, item, option) {
    const t = Number(option)
    if (!item.options.some((o) => o.id === option)) fail('고를 수 있는 대상이 아닙니다.')
    item.chosen.push(t)
    item.remaining -= 1
    const s = ctx.s
    const atk = newAttack(ctx, item.player, t, { bang: true, label: '일망타진' })
    if (item.remaining > 0) {
      // 다음 대상 고르기를 다시 올리되, 이번 뱅!이 먼저 처리되도록 그 위에 공격을 올린다
      s.pending.push({ ...item, id: item.id, options: ioriOptions(ctx, item.player, item.chosen) })
    }
    s.pending.push(atk)
  },
  haruna_discard(ctx, item, option) {
    if (option === 'no') return
    const tp = ctx.s.players[item.target]
    if (!tp.inPlay.includes(option)) return
    log(ctx, `${nameOf(ctx, item.player)} 관통하는 우아함: ${nameOf(ctx, item.target)}의 ${cardLabel(ctx, option)}을(를) 버립니다.`, {
      t: 'force_discard',
      player: item.player,
      target: item.target,
      copyId: option,
    })
    discardFromPlay(ctx, item.target, option)
  },
  hoshino_second(ctx, item, option) {
    if (option === 'no') return
    const t = Number(option)
    if (!ctx.s.players[t]?.alive || !inRange(ctx, item.player, t)) return
    hoshinoStrike(ctx, item.player, t)
  },
  /** 호시노 EX: 해킹 효과 — 손패(무작위) 또는 앞에 놓인 카드 1장을 버리게 한다 */
  hoshino_discard(ctx, item, option) {
    const tp = ctx.s.players[item.target]
    if (!tp.alive) return
    let copyId = null
    if (option === 'hand') {
      if (!tp.hand.length) return
      copyId = tp.hand.splice(randomInt(ctx.s, tp.hand.length), 1)[0]
    } else {
      if (!tp.inPlay.includes(option)) return
      removeFromPlay(tp, option)
      copyId = option
    }
    log(ctx, `${nameOf(ctx, item.player)} 전술 진압: ${nameOf(ctx, item.target)}의 ${option === 'hand' ? '손패 ' : ''}${cardLabel(ctx, copyId)}이(가) 버려집니다.`, {
      t: 'force_discard',
      player: item.player,
      target: item.target,
      copyId,
    })
    discardCard(ctx, copyId)
  },
  aru_side(ctx, item, option) {
    const j = Number(option)
    if (!ctx.s.players[j]?.alive) return
    aruSide(ctx, item.player, j)
  },
  /** 유우카 EX Q.E.D: take = 가져올 카드 (그만 = done), order = 덱 맨 위에 올릴 카드부터 차례로 */
  yuuka_qed(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    const p = s.players[i]
    const left = item.revealed.filter((c) => !item.top.includes(c))
    if (item.phase === 'take') {
      if (option !== 'done') {
        p.hand.push(option)
        const next = { ...item, revealed: item.revealed.filter((c) => c !== option), taken: item.taken + 1 }
        if (left.length > 1) return askYuukaQed(ctx, i, next)
        return finishYuukaQed(ctx, next)
      }
      return finishYuukaQed(ctx, item)
    }
    const next = { ...item, top: [...item.top, option] }
    if (left.length > 2) return askYuukaQed(ctx, i, next)
    return returnYuukaQed(ctx, next)
  },
  /** 스즈미 긴급 회피: 손패 2장을 버리면 빗나감! 카드를 쓴 것처럼 회피 */
  suzumi_evade(ctx, item, option) {
    const atk = findAttack(ctx, item.attackId)
    if (option === 'no' || !atk) return
    const p = ctx.s.players[item.player]
    if (item.first == null) return askSuzumi(ctx, item.player, atk, option)
    const cards = [item.first, option]
    if (!cards.every((c) => p.hand.includes(c))) return
    for (const c of cards) {
      removeFromHand(p, c)
      discardCard(ctx, c)
    }
    atk.remaining -= 1
    log(
      ctx,
      atk.remaining > 0
        ? `${nameOf(ctx, item.player)} 긴급 회피: ${cardLabel(ctx, cards[0])}, ${cardLabel(ctx, cards[1])}을(를) 버립니다. 빗나감!이 ${atk.remaining}개 더 필요합니다.`
        : `${nameOf(ctx, item.player)} 긴급 회피: ${cardLabel(ctx, cards[0])}, ${cardLabel(ctx, cards[1])}을(를) 버리고 ${atk.label}을(를) 회피합니다.`,
      { t: 'respond', player: item.player, copyIds: cards },
    )
    if (atk.remaining <= 0) {
      removePending(ctx, atk.id)
      bangMissed(ctx, atk)
    }
  },
  maki_flip(ctx, item, option) {
    if (option === 'no') return
    const tp = ctx.s.players[item.target]
    if (!tp.inPlay.includes(option)) return
    if ((tp.flipped ?? []).some((x) => x.copyId === option)) return
    tp.flipped = [...(tp.flipped ?? []), { copyId: option, turn: ctx.s.turn.number }]
    log(ctx, `${nameOf(ctx, item.player)} 받아라, 페인트볼!: ${nameOf(ctx, item.target)}의 ${cardLabel(ctx, option)}이(가) 소진됩니다.`, {
      t: 'flip',
      player: item.player,
      target: item.target,
      copyId: option,
    })
  },
}

/** 다른 파일(skills.js)에서 등록하는 고르기 처리 (캐릭터 EX·능력) */
export const registerChoices = (table) => Object.assign(CHOICES, table)

/** 호시노 EX 전술 진압: 해킹 효과(버릴 카드 고르기) + 혼란 상태 카드 */
export function hoshinoStrike(ctx, i, t) {
  const tp = ctx.s.players[t]
  if (!tp.alive || ctx.s.winner) return
  placeStatus(ctx, t, 'status-confusion', `${nameOf(ctx, i)} 전술 진압`)
  const cards = tp.inPlay.filter((c) => {
    const card = cardOf(ctx.db, c)
    return card && card.type !== 'bond' && card.type !== 'status'
  })
  const options = [...(tp.hand.length ? [{ id: 'hand', label: `손패 (${tp.hand.length}장 중 무작위)` }] : []), ...cards.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId }))]
  if (!options.length) return
  if (options.length === 1) return CHOICES.hoshino_discard(ctx, { player: i, target: t }, options[0].id)
  ctx.s.pending.push({
    type: 'choice',
    id: nextId(ctx),
    player: i,
    kind: 'hoshino_discard',
    prompt: fixJosa(`전술 진압: ${nameOf(ctx, t)}의 카드 1장을 버리게 합니다.`),
    target: t,
    options,
  })
}

/** 유우카 Q.E.D 고르기를 올린다 */
export function askYuukaQed(ctx, i, st) {
  // revealed = 아직 손패로 가져오지 않은 카드 (덱에서 빠져 있는 동안), top = 덱 위에 놓을 순서로 고른 것
  const left = st.revealed.filter((c) => !st.top.includes(c))
  const cards = left.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId }))
  ctx.s.pending.push({
    type: 'choice',
    id: nextId(ctx),
    player: i,
    kind: 'yuuka_qed',
    ...st,
    prompt:
      st.phase === 'take'
        ? `Q.E.D: 손패로 가져올 카드를 고르세요. 가져오지 않은 카드 수만큼 보호막을 얻습니다 (지금 ${left.length}).`
        : `Q.E.D: 덱 맨 위${st.top.length ? `(${st.top.length}번째 아래)` : ''}에 놓을 카드를 고르세요.`,
    options: st.phase === 'take' ? [...cards, { id: 'done', label: `그만 가져오기 (보호막 +${left.length})` }] : cards,
  })
}

/** 가져오기를 끝냄: 남은 수만큼 보호막, 2장 이상이면 순서 고르기 */
function finishYuukaQed(ctx, st) {
  const s = ctx.s
  const i = st.player
  const p = s.players[i]
  const left = st.revealed
  log(ctx, `${nameOf(ctx, i)} Q.E.D: ${st.taken}장을 가져옵니다${left.length ? `. 보호막 +${left.length}` : ''}.`, { t: 'draw', player: i, count: st.taken })
  if (left.length) p.shield = { amount: (p.shield?.amount ?? 0) + left.length, turn: s.turn.number }
  if (left.length >= 2) return askYuukaQed(ctx, i, { ...st, phase: 'order' })
  returnYuukaQed(ctx, st)
}

/** 남은 카드를 덱 위에 되돌린다. top[0] 이 맨 위 */
function returnYuukaQed(ctx, st) {
  const rest = st.revealed.filter((c) => !st.top.includes(c))
  const order = [...st.top, ...rest]
  if (!order.length) return
  ctx.s.deck.push(...[...order].reverse())
  log(ctx, `${nameOf(ctx, st.player)} Q.E.D: ${order.length}장을 덱 위에 되돌립니다.`, { t: 'ability', player: st.player })
}

/** 호시노 EX: 두 번째 대상을 고르게 한다 (사정거리 안, 첫 대상 제외, 고르지 않아도 됨) */
export function askHoshinoSecond(ctx, i, first) {
  const s = ctx.s
  if (s.winner || !s.players[i].alive) return
  const opts = s.players.filter((q) => q.alive && q.index !== i && q.index !== first && inRange(ctx, i, q.index) && !isStealthed(ctx, q.index))
  if (!opts.length) return
  s.pending.push({
    type: 'choice',
    id: nextId(ctx),
    player: i,
    kind: 'hoshino_second',
    prompt: '전술 진압: 두 번째 대상을 고르세요.',
    options: [...opts.map((q) => ({ id: String(q.index), label: nameOf(ctx, q.index) })), { id: 'no', label: '고르지 않음' }],
  })
}

/** 이오리 EX 대상 후보: 사정거리 안에서 아직 고르지 않은 플레이어 (모자라면 이미 고른 플레이어도) */
export function ioriOptions(ctx, i, chosen) {
  const s = ctx.s
  const reach = s.players.filter((p) => p.alive && p.index !== i && inRange(ctx, i, p.index) && !isStealthed(ctx, p.index)).map((p) => p.index)
  const fresh = reach.filter((t) => !chosen.includes(t))
  return (fresh.length ? fresh : reach).map((t) => ({ id: String(t), label: nameOf(ctx, t) }))
}

export function choose(ctx, i, action) {
  const item = ctx.s.pending.at(-1)
  if (!item || item.type !== 'choice') fail('지금은 고를 항목이 없습니다.')
  if (item.player !== i) fail('지금 고를 차례가 아닙니다.')
  const option = String(action.option)
  if (!item.options.some((o) => o.id === option)) fail('고를 수 없는 항목입니다.')
  removePending(ctx, item.id)
  CHOICES[item.kind](ctx, item, option)
}

/** 대응할 수 있는 카드가 있는지 */
function canRespond(ctx, item) {
  const p = ctx.s.players[responderOf(item)]
  if (item.type === 'attack') {
    if (p.hand.some((c) => matches(ctx, p.index, item, cardOf(ctx.db, c)))) return true
    return item.need === 'dodge' && p.inPlay.some((c) => isPeroro(ctx, c) || (isPlayDodge(cardOf(ctx.db, c)) && (ctx.s.placed ?? {})[c] !== ctx.s.turn.number))
  }
  if (item.type === 'duel') return p.hand.some((c) => duelCard(ctx, p.index, cardOf(ctx.db, c)))
  return true
}

/** 결투: 히나가 끼면 언제나 히나가 이긴다 */
function hinaDuel(ctx, item) {
  const hina = [item.challenger, item.target].find((j) => cardOf(ctx.db, ctx.s.players[j].character)?.id === 'char-hina')
  if (hina == null) return false
  const other = hina === item.challenger ? item.target : item.challenger
  removePending(ctx, item.id)
  log(ctx, `${nameOf(ctx, hina)} 게헨나 최강: 결투에서 승리합니다.`, { t: 'ability', player: hina })
  damage(ctx, other, 1, hina)
  return true
}

/**
 * 행동 후 정리:
 * - 대상이 전투 불능이 된 대기 항목 제거
 * - 공격의 대상 지정 단계(세리카·도발·엄폐 판정) 진행
 * - 낼 카드가 없는 대응은 자동으로 "내지 않음" 처리
 * - 매점에서 마지막 1장은 자동으로 가져감
 * - 대기열이 비었는데 차례 주인이 전투 불능이면 다음 사람 차례 시작
 */
export function settle(ctx) {
  const s = ctx.s
  trackHongwha(ctx)
  for (let guard = 0; guard < 500 && !s.winner; guard++) {
    const item = s.pending.at(-1)
    if (!item) break
    if (item.type === 'choice' && item.auto) {
      s.pending.pop()
      if (s.players[item.player]?.alive) CHOICES[item.kind](ctx, item, 'go')
      continue
    }
    if (item.type === 'choice') {
      const alive = s.players[item.player]?.alive
      const stale = (item.attackId && !findAttack(ctx, item.attackId)) || (item.target != null && !s.players[item.target].alive)
      if (!alive || stale || !item.options.length) {
        s.pending.pop()
        continue
      }
      break
    }
    if (item.type === 'attack') {
      if (!s.players[item.target].alive) {
        s.pending.pop()
        continue
      }
      if (item.stage === 'target') {
        processTargeting(ctx, item)
        continue
      }
      if (item.need === 'none' || !canRespond(ctx, item)) {
        if (item.need !== 'none') log(ctx, `${nameOf(ctx, item.target)} 막을 카드가 없습니다.`, { t: 'nohit', player: item.target, atk: atkKind(item) })
        hitAttack(ctx, item)
        continue
      }
      break
    }
    if (item.type === 'duel') {
      if (!(s.players[item.challenger].alive && s.players[item.target].alive)) {
        s.pending.pop()
        continue
      }
      if (hinaDuel(ctx, item)) continue
      if (!canRespond(ctx, item)) {
        HANDLERS.duel(ctx, item.current, item, null)
        continue
      }
      break
    }
    if (item.type === 'store') {
      item.order = item.order.filter((j) => s.players[j].alive)
      if (item.order.length === 0) {
        s.discard.push(...item.revealed)
        s.pending.pop()
        continue
      }
      if (item.revealed.length === 1) {
        HANDLERS.store(ctx, item.order[0], item, item.revealed[0])
        continue
      }
      break
    }
    s.pending.pop()
  }
  // 홍화: 손패에서 사용하거나 버린 플레이어는 피해 1
  if (!s.winner && s.hongwhaHits?.length) {
    const hits = s.hongwhaHits
    s.hongwhaHits = []
    for (const j of hits) {
      if (s.winner || !s.players[j].alive) continue
      log(ctx, `${nameOf(ctx, j)} 홍화: 피해 1.`, { t: 'ability', player: j })
      damage(ctx, j, 1, null)
    }
    return settle(ctx)
  }
  if (!s.winner && s.pending.length === 0 && !s.players[s.turn.player].alive) beginTurn(ctx, nextAlive(s, s.turn.player))
}
