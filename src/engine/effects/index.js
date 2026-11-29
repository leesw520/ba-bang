/**
 * 카드 사용(PLAY) 처리.
 * 효과 종류(kind)마다 validate(사용 가능 여부 검사, 상태 변경 없음) + resolve(실행) 를 둔다.
 * 새 효과를 추가할 때는 EFFECTS 에 항목을 추가하면 된다.
 *
 * action = { type: 'PLAY', player, copyId, target?, targetCard? }
 *   target     : 대상 플레이어 번호
 *   targetCard : 대상의 앞에 놓인 카드 사본 id, 또는 'hand' (손패에서 무작위)
 */
import { random } from '../rng.js'
import {
  alivePlayers,
  cardLabel,
  cardOf,
  distance,
  drawCard,
  drawTo,
  fail,
  findInPlay,
  hasUnlimitedShots,
  log,
  nameOf,
  othersInOrder,
  rangeOf,
  removeFromHand,
  removeFromPlay,
  runCheck,
  weaponOf,
} from '../helpers.js'

// ── 대상 검사 ──
function requireTarget(ctx, i, action) {
  const t = action.target
  const tp = ctx.s.players[t]
  if (!Number.isInteger(t) || !tp) fail('대상 플레이어를 고르세요.')
  if (t === i) fail('자기 자신은 대상으로 고를 수 없습니다.')
  if (!tp.alive) fail('탈락한 플레이어는 대상으로 고를 수 없습니다.')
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
}

/** 대상 카드를 떼어 낸다 (손패면 무작위 1장) */
function takeTargetCard(ctx, t, targetCard) {
  const tp = ctx.s.players[t]
  if (targetCard === 'hand') {
    const idx = Math.floor(random(ctx.s) * tp.hand.length)
    return { copyId: tp.hand.splice(idx, 1)[0], fromHand: true }
  }
  removeFromPlay(tp, targetCard)
  return { copyId: targetCard, fromHand: false }
}

// ── 공격 ──
/**
 * t 에게 공격 대응을 요청한다. need = 'dodge'(엄폐로 막음) | 'attack'(사격 카드로 막음).
 * 엄폐로 막는 공격은 방탄 방패(공격받을 때 판정)를 먼저 자동으로 판정한다.
 * 돌려주는 값: 대응 대기열에 올릴 항목 (방패로 막았으면 null)
 */
function makeAttack(ctx, source, t, need, label) {
  if (need === 'dodge') {
    const shield = findInPlay(ctx, t, (c) => c.equip?.check?.when === 'attacked')
    if (shield) {
      const card = cardOf(ctx.db, shield)
      if (runCheck(ctx, t, card.equip.check, card.name)) {
        log(ctx, `${nameOf(ctx, t)} ${card.name}(으)로 ${label}을(를) 막았습니다.`, { t: 'blocked', player: t })
        return null
      }
    }
  }
  return { type: 'attack', source, target: t, need, remaining: 1, label }
}

/** 여러 공격을 좌석 순서대로 처리되도록 대기열(스택)에 올린다 */
function pushInOrder(ctx, items) {
  for (const item of items.filter(Boolean).reverse()) ctx.s.pending.push(item)
}

const EFFECTS = {
  attack: {
    validate(ctx, i, e, action) {
      const t = requireTarget(ctx, i, action)
      const d = distance(ctx, i, t)
      const r = rangeOf(ctx, i)
      if (d > r) fail(`사거리가 닿지 않습니다 (거리 ${d}, 사거리 ${r}).`)
      if (e.countsAsShot && ctx.s.turn.shotsUsed >= 1 && !hasUnlimitedShots(ctx, i))
        fail('뱅!은 한 턴에 1장만 쓸 수 있습니다.')
    },
    resolve(ctx, i, e, action, card) {
      if (e.countsAsShot) ctx.s.turn.shotsUsed += 1
      pushInOrder(ctx, [makeAttack(ctx, i, action.target, 'dodge', card.name)])
    },
  },

  attack_all: {
    validate() {},
    resolve(ctx, i, e, action, card) {
      const items = othersInOrder(ctx.s, i).map((t) => makeAttack(ctx, i, t, e.respondWith, card.name))
      pushInOrder(ctx, items)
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
        if (p.hp >= p.maxHp) fail('생명력이 이미 가득 찼습니다.')
      }
    },
    resolve(ctx, i, e) {
      const targets = e.target === 'all' ? alivePlayers(ctx.s).map((p) => p.index) : [i]
      for (const t of targets) {
        const p = ctx.s.players[t]
        const before = p.hp
        p.hp = Math.min(p.maxHp, p.hp + e.amount)
        if (p.hp > before) log(ctx, `${nameOf(ctx, t)} 생명력 +${p.hp - before} (${p.hp}/${p.maxHp})`, { t: 'heal', player: t })
      }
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
      ctx.s.players[i].hand.push(copyId)
      log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, action.target)}의 ${fromHand ? '손패 1장' : cardLabel(ctx, copyId)}을(를) 가져옵니다.`, {
        t: 'steal',
        player: i,
        target: action.target,
      })
    },
  },

  force_discard: {
    validate(ctx, i, e, action) {
      const t = requireTarget(ctx, i, action)
      checkTargetCard(ctx, t, action.targetCard)
    },
    resolve(ctx, i, e, action) {
      const { copyId } = takeTargetCard(ctx, action.target, action.targetCard)
      ctx.s.discard.push(copyId)
      log(ctx, `${nameOf(ctx, action.target)}의 ${cardLabel(ctx, copyId)}이(가) 버려집니다.`, {
        t: 'force_discard',
        player: i,
        target: action.target,
        copyId,
      })
    },
  },

  duel: {
    validate(ctx, i, e, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, e, action, card) {
      ctx.s.pending.push({ type: 'duel', challenger: i, target: action.target, current: action.target, label: card.name })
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
      if (revealed.length) ctx.s.pending.push({ type: 'store', order: order.slice(0, revealed.length), revealed, label: card.name })
    },
  },
}

export const EFFECT_HANDLERS = EFFECTS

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
    const old = weaponOf(ctx, i)
    removeFromHand(p, copyId)
    if (old) {
      removeFromPlay(p, old)
      s.discard.push(old)
    }
    p.inPlay.push(copyId)
    log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 장착합니다${old ? ` (${cardOf(ctx.db, old).name} 교체)` : ''}.`, {
      t: 'equip',
      player: i,
      copyId,
    })
    return
  }

  // gear, 또는 자기 앞에 놓는 status (시한폭탄)
  if (p.inPlay.some((sr) => cardOf(ctx.db, sr).id === card.id)) fail(`이미 ${card.name}을(를) 가지고 있습니다.`)
  removeFromHand(p, copyId)
  p.inPlay.push(copyId)
  log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)}을(를) 앞에 놓습니다.`, { t: 'equip', player: i, copyId })
}

/** 손패의 카드 1장을 사용한다 */
export function playCard(ctx, i, action) {
  const s = ctx.s
  const p = s.players[i]
  const { copyId } = action
  if (!p.hand.includes(copyId)) fail('손패에 없는 카드입니다.')
  const card = cardOf(ctx.db, copyId)

  if (card.type === 'equipment') return playEquipment(ctx, i, copyId, card, action)
  if (card.type !== 'action') fail('사용할 수 없는 카드입니다.')

  for (const e of card.effects) {
    const h = EFFECTS[e.kind]
    if (!h) fail(`아직 구현되지 않은 효과입니다: ${e.kind}`)
    h.validate(ctx, i, e, action, card)
  }

  removeFromHand(p, copyId)
  s.discard.push(copyId)
  const target = Number.isInteger(action.target) ? ` → ${nameOf(ctx, action.target)}` : ''
  log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, copyId)} 사용${target}`, { t: 'play', player: i, copyId, target: action.target })
  for (const e of card.effects) EFFECTS[e.kind].resolve(ctx, i, e, action, card)
}
