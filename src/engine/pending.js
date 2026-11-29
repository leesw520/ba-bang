/**
 * 대응 대기열 (s.pending, 맨 뒤가 지금 처리할 항목).
 *
 * - attack : 공격받은 사람이 엄폐(need='dodge') 또는 사격 카드(need='attack')를 내거나, 내지 않고 체력 −1
 * - duel   : current 가 사격 카드를 내면 상대에게 차례가 넘어가고, 못 내면 체력 −1
 * - store  : order[0] 이 펼친 카드 중 1장을 가져감
 *
 * action = { type: 'RESPOND', player, serial } — serial 이 null 이면 "내지 않음"
 */
import { damage } from './damage.js'
import { cardLabel, cardOf, fail, isDodgeCard, isShotCard, log, nameOf, nextAlive, removeFromHand } from './helpers.js'
import { beginTurn } from './turn.js'

export function responderOf(item) {
  if (item.type === 'attack') return item.target
  if (item.type === 'duel') return item.current
  if (item.type === 'store') return item.order[0]
  return null
}

const matches = (item, card) => (item.need === 'dodge' ? isDodgeCard(card) : isShotCard(card))

const HANDLERS = {
  attack(ctx, i, item, serial) {
    if (serial) {
      const card = cardOf(ctx.db, serial)
      if (!matches(item, card)) fail(item.need === 'dodge' ? '엄폐 카드로만 막을 수 있습니다.' : '사격 카드를 버려야 막을 수 있습니다.')
      removeFromHand(ctx.s.players[i], serial)
      ctx.s.discard.push(serial)
      item.remaining -= 1
      log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, serial)}(으)로 ${item.label}을(를) 막습니다.`, { t: 'respond', player: i, serial })
      if (item.remaining <= 0) ctx.s.pending.pop()
      return
    }
    ctx.s.pending.pop()
    log(ctx, `${nameOf(ctx, i)} ${item.label}을(를) 막지 못했습니다.`, { t: 'hit', player: i })
    damage(ctx, i, 1, item.source)
  },

  duel(ctx, i, item, serial) {
    const other = i === item.challenger ? item.target : item.challenger
    if (serial) {
      const card = cardOf(ctx.db, serial)
      if (!isShotCard(card)) fail('결투에서는 사격 카드만 낼 수 있습니다.')
      removeFromHand(ctx.s.players[i], serial)
      ctx.s.discard.push(serial)
      item.current = other
      log(ctx, `${nameOf(ctx, i)} 결투: ${cardLabel(ctx, serial)}을(를) 냅니다.`, { t: 'respond', player: i, serial })
      return
    }
    ctx.s.pending.pop()
    log(ctx, `${nameOf(ctx, i)} 결투에서 졌습니다.`, { t: 'duel_lost', player: i })
    damage(ctx, i, 1, other)
  },

  store(ctx, i, item, serial) {
    if (!serial || !item.revealed.includes(serial)) fail('펼쳐진 카드 중 1장을 고르세요.')
    item.revealed.splice(item.revealed.indexOf(serial), 1)
    item.order.shift()
    ctx.s.players[i].hand.push(serial)
    log(ctx, `${nameOf(ctx, i)} ${cardLabel(ctx, serial)}을(를) 가져갑니다.`, { t: 'store_pick', player: i, serial })
    if (item.revealed.length === 0) ctx.s.pending.pop()
  },
}

export function respond(ctx, i, action) {
  const item = ctx.s.pending.at(-1)
  if (!item) fail('지금은 대응할 상황이 아닙니다.')
  if (responderOf(item) !== i) fail('지금 대응할 차례가 아닙니다.')
  HANDLERS[item.type](ctx, i, item, action.serial ?? null)
}

/** 대응할 수 있는 카드가 손에 있는지 */
function canRespond(ctx, item) {
  const p = ctx.s.players[responderOf(item)]
  if (item.type === 'attack') return p.hand.some((sr) => matches(item, cardOf(ctx.db, sr)))
  if (item.type === 'duel') return p.hand.some((sr) => isShotCard(cardOf(ctx.db, sr)))
  return true
}

/**
 * 행동 후 정리:
 * - 대상이 탈락한 대기 항목 제거
 * - 낼 카드가 없는 대응은 자동으로 "내지 않음" 처리
 * - 매점에서 마지막 1장은 자동으로 가져감
 * - 대기열이 비었는데 턴 주인이 탈락했으면 다음 사람 턴 시작
 */
export function settle(ctx) {
  const s = ctx.s
  for (let guard = 0; guard < 500 && !s.winner; guard++) {
    const item = s.pending.at(-1)
    if (!item) break
    if (item.type === 'attack' && !s.players[item.target].alive) {
      s.pending.pop()
      continue
    }
    if (item.type === 'duel' && !(s.players[item.challenger].alive && s.players[item.target].alive)) {
      s.pending.pop()
      continue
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
    if (!canRespond(ctx, item)) {
      HANDLERS[item.type](ctx, responderOf(item), item, null)
      continue
    }
    break
  }
  if (!s.winner && s.pending.length === 0 && !s.players[s.turn.player].alive) beginTurn(ctx, nextAlive(s, s.turn.player))
}
