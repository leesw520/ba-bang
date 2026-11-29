/** 턴 시작(시한폭탄·구속 판정) / 뽑기 / 턴 종료 */
import { damage } from './damage.js'
import { cardLabel, cardOf, drawTo, fail, log, nameOf, nextAlive, removeFromHand, removeFromPlay, runCheck } from './helpers.js'

/** 판정 결과 목록 적용. 돌려주는 값: { skip: 턴을 건너뛰는지 } */
export function applyOutcomes(ctx, i, serial, outcomes = []) {
  const s = ctx.s
  const p = s.players[i]
  let skip = false
  for (const o of outcomes) {
    switch (o.do) {
      case 'damage':
        damage(ctx, i, o.amount, null)
        break
      case 'discard_self':
        if (removeFromPlay(p, serial)) s.discard.push(serial)
        break
      case 'pass_left': {
        if (!removeFromPlay(p, serial)) break
        const to = nextAlive(s, i)
        s.players[to].inPlay.push(serial)
        log(ctx, `${cardLabel(ctx, serial)}이(가) ${nameOf(ctx, to)}에게 넘어갑니다.`, { t: 'pass', from: i, to })
        break
      }
      case 'skip_turn':
        skip = true
        break
    }
  }
  return { skip }
}

/** status 카드 중 판정이 필요한 것 (placeOn self = 시한폭탄류 먼저, other_player = 구속류 나중) */
const statusWithCheck = (placeOn) => (card) =>
  card.equip?.slot === 'status' && card.equip.placeOn === placeOn && card.equip.check?.when === 'turn_start'

/**
 * i 의 턴을 시작한다. 뱅 규칙대로 시한폭탄 → 구속 순으로 판정하고, 탈락하거나 턴을 건너뛰면 다음 사람으로 넘어간다.
 */
export function beginTurn(ctx, i) {
  const s = ctx.s
  for (let guard = 0; guard <= s.players.length * 3 && !s.winner; guard++) {
    s.turn = { player: i, phase: 'start', shotsUsed: 0, number: (s.turn?.number ?? 0) + 1 }
    log(ctx, `── ${s.turn.number}턴: ${nameOf(ctx, i)} ──`, { t: 'turn_start', player: i })
    const p = s.players[i]

    const bomb = p.inPlay.find((serial) => statusWithCheck('self')(cardOf(ctx.db, serial)))
    if (bomb) {
      const card = cardOf(ctx.db, bomb)
      const ok = runCheck(ctx, i, card.equip.check, card.name)
      applyOutcomes(ctx, i, bomb, ok ? card.equip.check.onMatch : card.equip.check.onMiss)
      if (s.winner) return
      if (!p.alive) {
        i = nextAlive(s, i)
        continue
      }
    }

    const jail = p.inPlay.find((serial) => statusWithCheck('other_player')(cardOf(ctx.db, serial)))
    if (jail) {
      const card = cardOf(ctx.db, jail)
      const ok = runCheck(ctx, i, card.equip.check, card.name)
      const { skip } = applyOutcomes(ctx, i, jail, ok ? card.equip.check.onMatch : card.equip.check.onMiss)
      if (skip) {
        log(ctx, `${nameOf(ctx, i)} ${card.name} 상태라 이번 턴을 건너뜁니다.`, { t: 'skip', player: i })
        i = nextAlive(s, i)
        continue
      }
    }

    s.turn.phase = 'draw'
    return
  }
}

export function drawPhase(ctx, i) {
  const n = drawTo(ctx, i, 2)
  log(ctx, `${nameOf(ctx, i)} 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
  ctx.s.turn.phase = 'play'
}

/** 턴 종료. 손패가 현재 체력보다 많으면 그만큼 discard 로 골라 버려야 한다 */
export function endTurn(ctx, i, discard = []) {
  const p = ctx.s.players[i]
  const excess = Math.max(0, p.hand.length - p.hp)
  if (new Set(discard).size !== discard.length) fail('같은 카드를 두 번 고를 수 없습니다.')
  if (discard.length !== excess)
    fail(excess ? `손패가 체력보다 ${excess}장 많습니다. ${excess}장을 골라 버리세요.` : '버릴 카드가 없습니다.')
  for (const serial of discard) {
    removeFromHand(p, serial)
    ctx.s.discard.push(serial)
  }
  if (excess) log(ctx, `${nameOf(ctx, i)} 손패 ${excess}장을 버립니다.`, { t: 'discard', player: i, serials: discard })
  log(ctx, `${nameOf(ctx, i)} 턴 종료`, { t: 'turn_end', player: i })
  beginTurn(ctx, nextAlive(ctx.s, i))
}
