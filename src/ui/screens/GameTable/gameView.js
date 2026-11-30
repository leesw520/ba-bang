/** 게임 화면에서 쓰는 도우미 (엔진 상태 → 화면 정보). React 와 무관한 순수 함수 */
import { distance, rangeOf } from '../../../engine/helpers.js'

export const cardOfCopy = (db, copyId) => db.cardsById.get(db.copiesById.get(copyId)?.card)

export const playerName = (db, p) => `P${p.index + 1} ${cardOfCopy(db, p.character)?.name ?? ''}`.trim()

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
  let draw = null
  let endTurn = null
  for (const a of actions) {
    if (a.type === 'PLAY') {
      if (!plays.has(a.copyId)) plays.set(a.copyId, [])
      plays.get(a.copyId).push(a)
    } else if (a.type === 'RESPOND') {
      if (a.copyId == null) pass = a
      else responses.set(a.copyId, a)
    } else if (a.type === 'DRAW') draw = a
    else if (a.type === 'END_TURN') endTurn = a
  }
  return { plays, responses, pass, draw, endTurn }
}

/** 대응 대기 항목을 한 줄 설명으로 */
export function describePending(db, state, item) {
  const P = (i) => playerName(db, state.players[i])
  if (item.type === 'attack') {
    const how = item.need === 'dodge' ? '빗나감!으로 막거나' : '뱅!을 버려 막거나'
    return `${item.source != null ? `${P(item.source)}의 ` : ''}${item.label} → ${P(item.target)}: ${how} 생명력 −1`
  }
  if (item.type === 'duel') return `결투 (${P(item.challenger)} vs ${P(item.target)}) — ${P(item.current)}이(가) 뱅!을 낼 차례`
  if (item.type === 'store') return `${item.label} — ${P(item.order[0])}이(가) 펼친 카드 중 1장을 고를 차례`
  return item.type
}
