/**
 * 카드 사용(PLAY) 처리. 카드에는 AP 비용이 없다 (AP는 EX 스킬에만 씀).
 * 효과 종류(kind)마다 validate(사용 가능 여부 검사, 상태 변경 없음) + resolve(실행) 를 둔다.
 *
 * action = { type: 'PLAY', player, copyId, target?, targetCard?, cost? }
 *   cost       : 대가 카드(card.cost)를 쓸 때 함께 버리는 손패 카드
 *   copyId     : 손패의 카드, 또는 앞에 놓인 일시적 결속 카드(공격 드론)
 *   target     : 대상 플레이어 번호
 *   targetCard : 대상의 앞에 놓인 카드 사본 id, 또는 'hand' (손패에서 무작위)
 */
import { randomInt, shuffleInPlace } from '../rng.js'
import {
  declareAttack,
  gainFury,
  neruFury,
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
  isDodgeCard,
  isPileCard,
  isShotCard,
  isStealthed,
  isTemporaryEquip,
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
  if (t !== i && isStealthed(ctx, t)) fail('은신 상태인 플레이어는 대상으로 고를 수 없습니다.')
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

/** 버리게 할 수 있는 카드 고르기 항목: 손패(무작위) + 앞에 놓인 카드 (결속 카드 제외) */
export function discardOptions(ctx, t) {
  const tp = ctx.s.players[t]
  const opts = tp.hand.length ? [{ id: 'hand', label: `손패에서 무작위 1장 (${tp.hand.length}장)` }] : []
  for (const c of tp.inPlay) if (cardOf(ctx.db, c)?.type !== 'bond') opts.push({ id: c, label: cardLabel(ctx, c), copyId: c })
  return opts
}

/** t 의 카드 1장을 버리게 한다 (option: 'hand' = 손패 무작위, 아니면 앞에 놓인 카드) */
export function forceDiscard(ctx, i, t, option) {
  const tp = ctx.s.players[t]
  if (option === 'hand' ? !tp.hand.length : !tp.inPlay.includes(option)) return
  const { copyId } = takeTargetCard(ctx, t, option)
  log(ctx, `${nameOf(ctx, t)}의 ${cardLabel(ctx, copyId)}이(가) 버려집니다.`, { t: 'force_discard', player: i, target: t, copyId })
  discardCard(ctx, copyId)
}

/** 디스트로이어를 장착한 히나의 뱅! 카드: 사정거리 안의 다른 플레이어 모두 */
const destroyerTargets = (ctx, i) => othersInOrder(ctx.s, i).filter((t) => inRange(ctx, i, t))


const EFFECTS = {
  attack: {
    validate(ctx, i, e, action, card) {
      requireNoFear(ctx, i)
      const w = activeWeaponId(ctx, i)
      if (w === 'bond-destroyer' && isShotCard(card)) {
        const ts = destroyerTargets(ctx, i)
        if (!ts.length) fail('사정거리 안에 다른 플레이어가 없습니다.')
      } else if (e.target === 'any_player') {
        requireTarget(ctx, i, action)
      } else if (e.target === 'player_at_distance') {
        const t = requireTarget(ctx, i, action)
        const d = distance(ctx, i, t)
        if (d > e.maxDistance) fail(`거리 ${e.maxDistance} 이내 플레이어만 고를 수 있습니다 (거리 ${d}).`)
      } else {
        requireInRange(ctx, i, action)
      }
      // 와카모 약탈의 시간: 이번 차례 뱅! 1장 더
      const shotLimit = 1
      if (e.countsAsShot && ctx.s.turn.shotsUsed >= shotLimit && !hasUnlimitedShots(ctx, i)) fail(`뱅!은 차례마다 ${shotLimit}장만 쓸 수 있습니다.`)
    },
    resolve(ctx, i, e, action, card) {
      if (e.countsAsShot) ctx.s.turn.shotsUsed += 1
      // 하스미 목표 수색: 내 차례마다 처음 사용하는 뱅! 카드는 조준 (빗나감! 2개 필요, 엄폐는 1개로 침)
      let aim = false
      if (isShotCard(card) && isChar(ctx, i, 'hasumi') && ctx.s.turn.player === i && !ctx.s.turn.used?.hasumiAim) {
        ctx.s.turn.used = { ...(ctx.s.turn.used ?? {}), hasumiAim: true }
        aim = true
      }
      const w = activeWeaponId(ctx, i)
      const targets = w === 'bond-destroyer' && isShotCard(card) ? destroyerTargets(ctx, i) : [action.target]
      // 빛의 검: 슈퍼노바 충전 — 뱅!을 쓸 때마다 AP 1
      if (w === 'bond-supernova' && isShotCard(card)) {
        const p = ctx.s.players[i]
        const before = p.ap ?? 0
        gainAp(ctx, i, 1)
        if (p.ap > before) log(ctx, `${nameOf(ctx, i)} 충전: AP +1 (AP ${p.ap}/${apMax(ctx)})`, { t: 'refresh', player: i })
      }
      if (declareAttack(ctx, i)) {
        const attacks = targets.map((t) => newAttack(ctx, i, t, { bang: true, label: card.name, cardCopy: isShotCard(card) ? action.copyId : null }))
        if (aim) {
          for (const a of attacks) {
            a.remaining += 1
            a.aimed = true
          }
          log(ctx, `${nameOf(ctx, i)} 목표 수색: 이 뱅!은 조준 효과를 얻습니다.`, { t: 'ability', player: i })
        }
        pushInOrder(ctx, attacks)
        if (isShotCard(card)) offerWeaponBoost(ctx, i, attacks)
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
        othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { need: e.respondWith, label: card.name, volley: e.respondWith === 'dodge' })),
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
    validate(ctx, i, e, action) {
      if (e.noEffectAtPlayers && alivePlayers(ctx.s).length <= e.noEffectAtPlayers)
        fail(`살아 있는 플레이어가 ${e.noEffectAtPlayers}명이면 효과가 없습니다.`)
      if (e.target === 'chosen_player') {
        const t = requireTarget(ctx, i, action, { allowSelf: true })
        const tp = ctx.s.players[t]
        if (tp.hp >= tp.maxHp && !isChar(ctx, t, 'haruna')) fail('그 플레이어의 생명력이 이미 가득 찼습니다.')
      }
      if (e.target === 'self') {
        const p = ctx.s.players[i]
        if (p.hp >= p.maxHp && !isChar(ctx, i, 'haruna')) fail('생명력이 이미 가득 찼습니다.')
      }
    },
    resolve(ctx, i, e, action) {
      const targets = e.target === 'all' ? alivePlayers(ctx.s).map((p) => p.index) : e.target === 'chosen_player' ? [action.target] : [i]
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
      const stolen = cardOf(ctx.db, copyId)
      if (stolen?.id === 'status-hongwha') ctx.s.hongwhaAt = { ...(ctx.s.hongwhaAt ?? {}), [copyId]: i }
      if (isPileCard(stolen) && stolen.id !== 'status-hongwha') {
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
      forceDiscard(ctx, i, action.target, action.targetCard)
    },
  },

  // 난투극: 나를 제외한 모두에게 해킹 효과 — 플레이어마다 버리게 할 카드를 고른다 (고를 것이 1가지면 바로)
  force_discard_all: {
    validate() {},
    resolve(ctx, i, e, action, card) {
      const items = []
      for (const t of othersInOrder(ctx.s, i)) {
        const opts = discardOptions(ctx, t)
        if (!opts.length) continue
        if (opts.length === 1) {
          forceDiscard(ctx, i, t, opts[0].id)
          continue
        }
        items.push({
          type: 'choice',
          id: nextId(ctx),
          player: i,
          kind: 'brawl',
          target: t,
          prompt: `${card.name}: ${nameOf(ctx, t)}에게서 버리게 할 카드를 고르세요.`,
          options: opts,
        })
      }
      // 맨 뒤가 먼저 처리되므로 거꾸로 쌓는다 (나 다음 사람부터)
      ctx.s.pending.push(...items.reverse())
    },
  },

  duel: {
    validate(ctx, i, e, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, e, action, card) {
      gainFury(ctx, action.target)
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

  // 아카네 철거 전문: 내가 다이너마이트 카드를 쓸 때는 다른 플레이어 1명 앞에 놓을 수 있다 (거리 상관없음)
  if (card.id === 'eq-bomb' && action.target != null && action.target !== i) {
    if (!isChar(ctx, i, 'akane')) fail(`${card.name}은(는) 내 앞에 놓습니다.`)
    const t = requireTarget(ctx, i, action)
    if (s.players[t].inPlay.some((sr) => cardOf(ctx.db, sr).id === card.id)) fail(`대상 앞에 이미 ${card.name}이(가) 있습니다.`)
    removeFromHand(p, copyId)
    s.players[t].inPlay.push(copyId)
    log(ctx, `${nameOf(ctx, i)} 철거 전문: ${nameOf(ctx, t)} 앞에 ${cardLabel(ctx, copyId)}을(를) 놓습니다.`, { t: 'place', player: i, target: t, copyId })
    return
  }

  // gear, 또는 자기 앞에 놓는 status (다이너마이트). 아리스는 같은 이름의 장비를 여러 장 놓을 수 있다
  const dup = p.inPlay.some((sr) => cardOf(ctx.db, sr).id === card.id)
  if (dup && !(isChar(ctx, i, 'arisu') && eq.slot === 'gear')) fail(`이미 ${card.name}을(를) 가지고 있습니다.`)
  removeFromHand(p, copyId)
  p.inPlay.push(copyId)
  if (eq.slot === 'temporary') s.placed = { ...(s.placed ?? {}), [copyId]: s.turn.number }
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
const TARGETED = new Set(['player_in_range', 'player_at_distance', 'any_player', 'chosen_player'])

/**
 * 이 카드를 쓸 때 대상 플레이어를 골라야 하는지. 회복·수송 차량처럼 나에게 적용하는 카드나 모두에게 적용하는 카드는 고르지 않는다.
 * 종막: 디스트로이어를 든 뱅!은 사정거리 안 모두가 대상이라 고르지 않는다.
 */
export function needsTarget(ctx, i, card, copyId = null) {
  if (!card) return false
  if (card.id === 'bond-drone-attack') return true
  // 일시적 장비: 손패에서 놓을 때는 대상이 없고, 앞에 놓인 것을 쓸 때는 효과대로
  if (isTemporaryEquip(card) && copyId != null && ctx.s.players[i].inPlay.includes(copyId)) return (card.effects ?? []).some((e) => TARGETED.has(e.target))
  if (card.type === 'equipment') return card.equip?.placeOn === 'other_player' || (card.id === 'eq-bomb' && isChar(ctx, i, 'akane'))
  if (card.type !== 'action') return false
  // 모모이 크리에이티브 센스: 빗나감! 카드를 뱅!으로 쓸 수 있다
  if (isChar(ctx, i, 'momoi') && isDodgeCard(card)) return true
  if (activeWeaponId(ctx, i) === 'bond-destroyer' && isShotCard(card)) return false
  return (card.effects ?? []).some((e) => TARGETED.has(e.target))
}

/** 손패의 카드 1장(또는 앞에 놓인 공격 드론)을 사용한다 */
/** 앞에 놓고 버려서 쓰는 결속 카드 (녹색, effects 가 있는 것: 리틀 머신건 V·알바비) */
export const isPlayableBond = (card) => card?.type === 'bond' && card.use === 'temporary' && Array.isArray(card.effects)
/** 앞에 놓인 채로 (버려서) 쓸 수 있는 카드: 일시적 결속 카드 + 녹색(일시적) 장비 */
export const isPlayableInPlay = (card) => isPlayableBond(card) || isTemporaryEquip(card)

function useBond(ctx, i, copyId, card, action) {
  const p = ctx.s.players[i]
  if ((p.flipped ?? []).some((x) => x.copyId === copyId)) fail('소진된 카드는 쓸 수 없습니다.')
  if (isTemporaryEquip(card) && (ctx.s.placed ?? {})[copyId] === ctx.s.turn.number) fail(`${card.name}은(는) 놓은 차례에는 쓸 수 없습니다.`)
  if (action.target != null && !needsTarget(ctx, i, card, copyId)) fail(`${card.name}은(는) 대상을 고르지 않는 카드입니다.`)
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
  const physical = cardOf(ctx.db, copyId)
  const card = asPlayed(ctx, i, physical)
  if (p.inPlay.includes(copyId) && card?.id === 'bond-drone-attack') return useDrone(ctx, i, copyId, action)
  if (p.inPlay.includes(copyId) && isPlayableInPlay(card)) return useBond(ctx, i, copyId, card, action)
  if (!p.hand.includes(copyId)) fail('손패에 없는 카드입니다.')
  // 홍화: 내 차례에 사용하면 피해 1을 받고 게임에서 뺀다
  if (physical?.id === 'status-hongwha') {
    if (action.target != null) fail('홍화는 대상을 고르지 않는 카드입니다.')
    removeFromHand(p, copyId)
    log(ctx, `${nameOf(ctx, i)} 홍화를 사용합니다.`, { t: 'play', player: i, copyId })
    discardCard(ctx, copyId)
    return
  }
  if (action.target != null && !needsTarget(ctx, i, card)) fail(`${card.name}은(는) 대상을 고르지 않는 카드입니다.`)
  if (card.type === 'equipment') return playEquipment(ctx, i, copyId, card, action)
  if (card.type !== 'action') fail('사용할 수 없는 카드입니다.')
  if (card !== physical) log(ctx, `${nameOf(ctx, i)} 크리에이티브 센스: ${physical.name}을(를) 뱅!으로 씁니다.`, { t: 'ability', player: i })
  if (card.cost && (action.cost == null || action.cost === copyId || !p.hand.includes(action.cost)))
    fail(`${card.name}은(는) 대가로 손패 1장을 더 버려야 합니다.`)

  for (const e of card.effects) {
    const h = EFFECTS[e.kind]
    if (!h) fail(`아직 구현되지 않은 효과입니다: ${e.kind}`)
    h.validate(ctx, i, e, action, card)
  }
  removeFromHand(p, copyId)
  discardCard(ctx, copyId)
  if (card.cost) {
    removeFromHand(p, action.cost)
    discardCard(ctx, action.cost)
  }
  const destroyer = activeWeaponId(ctx, i) === 'bond-destroyer' && isShotCard(card)
  const target = Number.isInteger(action.target) && !destroyer ? ` → ${nameOf(ctx, action.target)}` : destroyer ? ' → 사정거리 안 모두' : ''
  const paid = card.cost ? ` (대가: ${cardLabel(ctx, action.cost)})` : ''
  log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)} 사용${target}${paid}`, {
    t: 'play',
    player: i,
    copyId,
    target: destroyer ? undefined : action.target,
  })
  for (const e of card.effects) EFFECTS[e.kind].resolve(ctx, i, e, action, card)
  // 노아 완전기억능력: 내가 마지막으로 사용한 행동 카드
  p.lastAction = card.id
}

/** 모모이 크리에이티브 센스: 손패의 빗나감! 카드를 쓰면 뱅! 카드로 친다 */
export function asPlayed(ctx, i, card) {
  if (card?.type === 'action' && isChar(ctx, i, 'momoi') && isDodgeCard(card)) {
    const shot = ctx.db.cardsById.get('act-shot')
    return { ...shot, name: card.name }
  }
  return card
}
