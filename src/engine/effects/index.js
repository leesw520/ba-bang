/**
 * 카드 사용(PLAY) 처리. 카드에는 AP 비용이 없다 (AP는 EX 스킬에만 씀).
 * 효과 종류(kind)마다 validate(사용 가능 여부 검사, 상태 변경 없음) + resolve(실행) 를 둔다.
 *
 * action = { type: 'PLAY', player, copyId, target?, targetCard? }
 *   copyId     : 손패의 카드, 또는 앞에 놓인 일시적 결속 카드(공격 드론)
 *   target     : 대상 플레이어 번호
 *   targetCard : 대상의 앞에 놓인 카드 사본 id, 또는 'hand' (손패에서 무작위)
 */
import { randomInt, shuffleInPlace } from '../rng.js'
import {
  declareAttack,
  newAttack,
  offerWeaponBoost,
  pushInOrder,
  requireNoFear,
} from '../attack.js'
import { heal } from '../damage.js'
import {
  activeWeaponId,
  alivePlayers,
  apMax,
  cardLabel,
  cardOf,
  discardCard,
  distance,
  drawCard,
  drawTo,
  fail,
  gainAp,
  hasUnlimitedShots,
  inRange,
  isChar,
  isPileCard,
  isShotCard,
  log,
  nameOf,
  nextId,
  othersInOrder,
  rangeOf,
  removeFromHand,
  removeFromPlay,
  weaponOf,
} from '../helpers.js'

export function requireAp(ctx, i, cost) {
  const p = ctx.s.players[i]
  if (p.ap < cost) fail(`AP가 부족합니다 (필요 ${cost}, 남은 AP ${p.ap}).`)
}

// ── 대상 검사 ──
export function requireTarget(ctx, i, action, { allowSelf = false } = {}) {
  const t = action.target
  const tp = ctx.s.players[t]
  if (!Number.isInteger(t) || !tp) fail('대상 플레이어를 고르세요.')
  if (t === i && !allowSelf) fail('자기 자신은 대상으로 고를 수 없습니다.')
  if (!tp.alive) fail('전투 불능인 플레이어는 대상으로 고를 수 없습니다.')
  return t
}

export function requireInRange(ctx, i, action) {
  const t = requireTarget(ctx, i, action)
  const d = distance(ctx, i, t)
  const r = rangeOf(ctx, i)
  if (d > r) fail(`사거리가 닿지 않습니다 (거리 ${d}, 사거리 ${r}).`)
  return t
}

function checkTargetCard(ctx, t, targetCard) {
  const tp = ctx.s.players[t]
  if (targetCard == null) fail('가져오거나 버리게 할 카드를 고르세요 (손패 또는 앞에 놓인 카드).')
  if (targetCard === 'hand') {
    if (tp.hand.length === 0) fail('대상의 손패가 없습니다.')
    return
  }
  if (!tp.inPlay.includes(targetCard)) fail('대상 앞에 없는 카드입니다.')
  if (cardOf(ctx.db, targetCard)?.type === 'bond') fail('결속 카드는 빼앗거나 버리게 할 수 없습니다.')
}

/** 대상 카드를 떼어 낸다 (손패면 무작위 1장) */
function takeTargetCard(ctx, t, targetCard) {
  const tp = ctx.s.players[t]
  if (targetCard === 'hand') {
    const idx = randomInt(ctx.s, tp.hand.length)
    return { copyId: tp.hand.splice(idx, 1)[0], fromHand: true }
  }
  removeFromPlay(tp, targetCard)
  return { copyId: targetCard, fromHand: false }
}

/** 디스트로이어를 장착한 히나의 뱅! 카드: 사정거리 안의 다른 플레이어 모두 */
const destroyerTargets = (ctx, i) => othersInOrder(ctx.s, i).filter((t) => inRange(ctx, i, t))

/** 네루의 분노 패시브: 뱅! 카드를 쓴 뒤 덱 위 분노 수만큼 보고 뱅! 1장을 가져온다. 나머지는 섞어 덱 위에 되돌린다 */
function neruFury(ctx, i) {
  const p = ctx.s.players[i]
  const n = Math.min(p.fury ?? 0, ctx.s.deck.length)
  if (!n) return
  const top = ctx.s.deck.splice(-n)
  const pick = [...top].reverse().find((c) => isShotCard(cardOf(ctx.db, c)))
  const rest = top.filter((c) => c !== pick)
  ctx.s.deck.push(...shuffleInPlace(ctx.s, rest))
  if (!pick) {
    log(ctx, `${nameOf(ctx, i)} 분노: 덱 위 ${n}장에 뱅!이 없어 섞어 되돌립니다.`, { t: 'ability', player: i })
    return
  }
  p.hand.push(pick)
  log(ctx, `${nameOf(ctx, i)} 분노: 덱 위 ${n}장에서 뱅! 1장을 가져오고 나머지를 섞어 되돌립니다.`, { t: 'draw', player: i, count: 1 })
}

const EFFECTS = {
  attack: {
    validate(ctx, i, e, action, card) {
      requireNoFear(ctx, i)
      const w = activeWeaponId(ctx, i)
      if (w === 'bond-destroyer' && isShotCard(card)) {
        const ts = destroyerTargets(ctx, i)
        if (!ts.length) fail('사정거리 안에 다른 플레이어가 없습니다.')
      } else {
        requireInRange(ctx, i, action)
      }
      // 와카모 약탈의 시간: 이번 차례 뱅! 1장 더
      const shotLimit = 1
      if (e.countsAsShot && ctx.s.turn.shotsUsed >= shotLimit && !hasUnlimitedShots(ctx, i)) fail(`뱅!은 차례마다 ${shotLimit}장만 쓸 수 있습니다.`)
    },
    resolve(ctx, i, e, action, card) {
      if (e.countsAsShot) ctx.s.turn.shotsUsed += 1
      const w = activeWeaponId(ctx, i)
      const targets = w === 'bond-destroyer' && isShotCard(card) ? destroyerTargets(ctx, i) : [action.target]
      const beam = w === 'bond-supernova' && isShotCard(card)
      if (declareAttack(ctx, i)) {
        const attacks = targets.map((t) =>
          newAttack(ctx, i, t, beam ? { beam: true, label: '빔!' } : { bang: true, label: card.name, cardCopy: isShotCard(card) ? action.copyId : null }),
        )
        pushInOrder(ctx, attacks)
        if (!beam && isShotCard(card)) offerWeaponBoost(ctx, i, attacks)
      }
      if (isChar(ctx, i, 'neru') && isShotCard(card)) neruFury(ctx, i)
    },
  },

  attack_all: {
    validate() {},
    resolve(ctx, i, e, action, card) {
      if (!declareAttack(ctx, i)) return
      pushInOrder(
        ctx,
        othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { need: e.respondWith, label: card.name })),
      )
    },
  },

  dodge: {
    validate(ctx, i, e, action, card) {
      fail(`${card.name}은(는) 공격을 받았을 때만 쓸 수 있습니다.`)
    },
    resolve() {},
  },

  heal: {
    validate(ctx, i, e) {
      if (e.noEffectAtPlayers && alivePlayers(ctx.s).length <= e.noEffectAtPlayers)
        fail(`살아 있는 플레이어가 ${e.noEffectAtPlayers}명이면 효과가 없습니다.`)
      if (e.target === 'self') {
        const p = ctx.s.players[i]
        if (p.hp >= p.maxHp && !isChar(ctx, i, 'haruna')) fail('생명력이 이미 가득 찼습니다.')
      }
    },
    resolve(ctx, i, e) {
      const targets = e.target === 'all' ? alivePlayers(ctx.s).map((p) => p.index) : [i]
      for (const t of targets) heal(ctx, t, e.amount)
    },
  },

  draw: {
    validate() {},
    resolve(ctx, i, e) {
      const n = drawTo(ctx, i, e.amount)
      log(ctx, `${nameOf(ctx, i)} 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
    },
  },

  steal: {
    validate(ctx, i, e, action) {
      const t = requireTarget(ctx, i, action)
      const d = distance(ctx, i, t)
      if (d > e.maxDistance) fail(`거리 ${e.maxDistance} 이내 플레이어만 고를 수 있습니다 (거리 ${d}).`)
      checkTargetCard(ctx, t, action.targetCard)
    },
    resolve(ctx, i, e, action) {
      const { copyId, fromHand } = takeTargetCard(ctx, action.target, action.targetCard)
      const what = fromHand ? '손패 1장' : cardLabel(ctx, copyId)
      if (isPileCard(cardOf(ctx.db, copyId))) {
        discardCard(ctx, copyId)
        log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, action.target)}의 ${what}을(를) 빼앗지만, 결속 카드라 결속 더미로 돌아갑니다.`, {
          t: 'steal',
          player: i,
          target: action.target,
        })
        return
      }
      ctx.s.players[i].hand.push(copyId)
      log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, action.target)}의 ${what}을(를) 가져옵니다.`, { t: 'steal', player: i, target: action.target, seen: fromHand ? copyId : undefined })
    },
  },

  force_discard: {
    validate(ctx, i, e, action) {
      const t = requireTarget(ctx, i, action)
      checkTargetCard(ctx, t, action.targetCard)
    },
    resolve(ctx, i, e, action) {
      const { copyId } = takeTargetCard(ctx, action.target, action.targetCard)
      log(ctx, `${nameOf(ctx, action.target)}의 ${cardLabel(ctx, copyId)}이(가) 버려집니다.`, {
        t: 'force_discard',
        player: i,
        target: action.target,
        copyId,
      })
      discardCard(ctx, copyId)
    },
  },

  duel: {
    validate(ctx, i, e, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, e, action, card) {
      ctx.s.pending.push({ type: 'duel', id: nextId(ctx), challenger: i, target: action.target, current: action.target, label: card.name })
    },
  },

  general_store: {
    validate() {},
    resolve(ctx, i, e, action, card) {
      const order = [i, ...othersInOrder(ctx.s, i)]
      const revealed = []
      for (let k = 0; k < order.length; k++) {
        const copyId = drawCard(ctx)
        if (copyId) revealed.push(copyId)
      }
      log(ctx, `${card.name}: ${revealed.map((sr) => cardLabel(ctx, sr)).join(', ')} 를 펼칩니다.`, { t: 'store', revealed })
      if (revealed.length)
        ctx.s.pending.push({ type: 'store', id: nextId(ctx), order: order.slice(0, revealed.length), revealed, label: card.name })
    },
  },
}

export const EFFECT_HANDLERS = EFFECTS

/** 무기를 바꿔 끼운다 (원래 무기는 버림, 결속 무기는 결속 더미로) */
export function equipWeapon(ctx, i, copyId) {
  const p = ctx.s.players[i]
  const old = weaponOf(ctx, i)
  if (old) {
    removeFromPlay(p, old)
    discardCard(ctx, old)
  }
  p.inPlay.push(copyId)
  return old
}

// ── 장비 ──
function playEquipment(ctx, i, copyId, card, action) {
  const s = ctx.s
  const p = s.players[i]
  const eq = card.equip

  if (eq.slot === 'status' && eq.placeOn === 'other_player') {
    const t = requireTarget(ctx, i, action)
    const tp = s.players[t]
    if (eq.notOnRoles?.includes(tp.role) && tp.roleRevealed) fail(`${card.name}은(는) 그 플레이어에게 놓을 수 없습니다.`)
    if (tp.inPlay.some((sr) => cardOf(ctx.db, sr).id === card.id)) fail(`대상 앞에 이미 ${card.name}이(가) 있습니다.`)
    removeFromHand(p, copyId)
    tp.inPlay.push(copyId)
    log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, t)} 앞에 ${cardLabel(ctx, copyId)}을(를) 놓습니다.`, { t: 'place', player: i, target: t, copyId })
    return
  }

  if (eq.slot === 'weapon') {
    removeFromHand(p, copyId)
    const old = equipWeapon(ctx, i, copyId)
    log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 장착합니다${old ? ` (원래 무기 ${cardOf(ctx.db, old).name} 버림)` : ''}.`, {
      t: 'equip',
      player: i,
      copyId,
    })
    return
  }

  // gear, 또는 자기 앞에 놓는 status (다이너마이트). 아리스는 같은 이름의 장비를 여러 장 놓을 수 있다
  const dup = p.inPlay.some((sr) => cardOf(ctx.db, sr).id === card.id)
  if (dup && !(isChar(ctx, i, 'arisu') && eq.slot === 'gear')) fail(`이미 ${card.name}을(를) 가지고 있습니다.`)
  removeFromHand(p, copyId)
  p.inPlay.push(copyId)
  log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 앞에 놓습니다.`, { t: 'equip', player: i, copyId })
}

/** 앞에 놓인 공격 드론을 버려 뱅!을 쓴다 (AP 0, 차례당 뱅! 제한에 포함되지 않음, 놓은 차례에는 못 씀) */
function useDrone(ctx, i, copyId, action) {
  const s = ctx.s
  const p = s.players[i]
  if ((s.placed ?? {})[copyId] === s.turn.number) fail('공격 드론은 놓은 차례에는 쓸 수 없습니다.')
  if ((p.flipped ?? []).some((x) => x.copyId === copyId)) fail('소진된 카드는 쓸 수 없습니다.')
  const t = requireInRange(ctx, i, action)
  removeFromPlay(p, copyId)
  log(ctx, `${nameOf(ctx, i)} 공격 드론 사용 → ${nameOf(ctx, t)}`, { t: 'play', player: i, copyId, target: t })
  discardCard(ctx, copyId)
  if (declareAttack(ctx, i)) s.pending.push(newAttack(ctx, i, t, { bang: true, label: '공격 드론' }))
}

/** 대상 플레이어를 골라야 하는 효과 */
const TARGETED = new Set(['player_in_range', 'player_at_distance', 'any_player'])

/**
 * 이 카드를 쓸 때 대상 플레이어를 골라야 하는지. 회복·수송 차량처럼 나에게 적용하는 카드나 모두에게 적용하는 카드는 고르지 않는다.
 * 종막: 디스트로이어를 든 뱅!은 사정거리 안 모두가 대상이라 고르지 않는다.
 */
export function needsTarget(ctx, i, card) {
  if (!card) return false
  if (card.id === 'bond-drone-attack') return true
  if (card.type === 'equipment') return card.equip?.placeOn === 'other_player'
  if (card.type !== 'action') return false
  if (activeWeaponId(ctx, i) === 'bond-destroyer' && isShotCard(card)) return false
  return (card.effects ?? []).some((e) => TARGETED.has(e.target))
}

/** 손패의 카드 1장(또는 앞에 놓인 공격 드론)을 사용한다 */
/** 앞에 놓고 버려서 쓰는 결속 카드 (녹색, effects 가 있는 것: 리틀 머신건 V·알바비) */
export const isPlayableBond = (card) => card?.type === 'bond' && card.use === 'temporary' && Array.isArray(card.effects)

function useBond(ctx, i, copyId, card, action) {
  const p = ctx.s.players[i]
  if ((p.flipped ?? []).some((x) => x.copyId === copyId)) fail('소진된 카드는 쓸 수 없습니다.')
  if (action.target != null && !needsTarget(ctx, i, card)) fail(`${card.name}은(는) 대상을 고르지 않는 카드입니다.`)
  for (const e of card.effects) EFFECTS[e.kind].validate(ctx, i, e, action, card)
  removeFromPlay(p, copyId)
  discardCard(ctx, copyId)
  log(ctx, `${nameOf(ctx, i)} ${card.name} 사용`, { t: 'play', player: i, copyId })
  for (const e of card.effects) EFFECTS[e.kind].resolve(ctx, i, e, action, card)
}

export function playCard(ctx, i, action) {
  const s = ctx.s
  const p = s.players[i]
  const { copyId } = action
  const card = cardOf(ctx.db, copyId)
  if (p.inPlay.includes(copyId) && card?.id === 'bond-drone-attack') return useDrone(ctx, i, copyId, action)
  if (p.inPlay.includes(copyId) && isPlayableBond(card)) return useBond(ctx, i, copyId, card, action)
  if (!p.hand.includes(copyId)) fail('손패에 없는 카드입니다.')
  if (action.target != null && !needsTarget(ctx, i, card)) fail(`${card.name}은(는) 대상을 고르지 않는 카드입니다.`)
  if (card.type === 'equipment') return playEquipment(ctx, i, copyId, card, action)
  if (card.type !== 'action') fail('사용할 수 없는 카드입니다.')

  for (const e of card.effects) {
    const h = EFFECTS[e.kind]
    if (!h) fail(`아직 구현되지 않은 효과입니다: ${e.kind}`)
    h.validate(ctx, i, e, action, card)
  }
  removeFromHand(p, copyId)
  discardCard(ctx, copyId)
  const destroyer = activeWeaponId(ctx, i) === 'bond-destroyer' && isShotCard(card)
  const target = Number.isInteger(action.target) && !destroyer ? ` → ${nameOf(ctx, action.target)}` : destroyer ? ' → 사정거리 안 모두' : ''
  log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)} 사용${target}`, {
    t: 'play',
    player: i,
    copyId,
    target: destroyer ? undefined : action.target,
  })
  for (const e of card.effects) EFFECTS[e.kind].resolve(ctx, i, e, action, card)
}
