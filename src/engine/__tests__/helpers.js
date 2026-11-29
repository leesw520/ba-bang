/** 엔진 테스트용 도우미: 실제 content/ 데이터로 엔진을 만들고, 상태를 원하는 장면으로 조작한다 */
import { cardsById, printsBySerial, prints, decks } from '../../content/index.js'
import { createEngine } from '../index.js'

export const db = { cardsById, printsBySerial }
export const engine = createEngine(db)
export const deck = decks.find((d) => d.id === 'base-deck')

/** 카드 id 의 시리얼 목록 */
export const serialsOf = (cardId) => prints.filter((p) => p.card === cardId).map((p) => p.serial)
export const printOf = (serial) => printsBySerial.get(serial)

/** 조건에 맞는 플레이 카드 시리얼 하나 (판정용 카드 준비) */
export function findSerial(pred) {
  return deck.playCards.find((s) => pred(printsBySerial.get(s)))
}

export function newGame(playerCount = 4, seed = 1) {
  return engine.newGame({ deck, playerCount, seed })
}

/** 카드가 어디에 있든 떼어 낸다 */
function detach(s, serial) {
  const lists = [s.deck, s.discard, ...s.players.flatMap((p) => [p.hand, p.inPlay])]
  for (const list of lists) {
    const idx = list.indexOf(serial)
    if (idx >= 0) {
      list.splice(idx, 1)
      return
    }
  }
}

/**
 * 장면 만들기. 상태를 복사한 뒤
 *   hands:   { 0: ['act-shot', ...] }       해당 카드 id 의 시리얼을 손패로 (기존 손패는 덱으로)
 *   inPlay:  { 1: ['eq-shield'] }           앞에 놓인 카드
 *   top:     [serial, ...]                  덱 맨 위에 올릴 카드 (첫 번째가 가장 먼저 뽑힘)
 *   hp:      { 1: 1 }
 *   turn:    플레이어 번호 (사용 단계로 시작)
 *   roles:   { 0: 'leader', ... }
 */
export function scene(state, { hands = {}, inPlay = {}, top = [], hp = {}, turn = 0, roles = {}, alive = {} } = {}) {
  const s = structuredClone(state)
  const used = new Set()
  const take = (cardId) => {
    const serial = serialsOf(cardId).find((sr) => !used.has(sr))
    if (!serial) throw new Error(`시리얼 부족: ${cardId}`)
    used.add(serial)
    detach(s, serial)
    return serial
  }
  for (const [i, ids] of Object.entries(hands)) {
    const p = s.players[i]
    s.deck.unshift(...p.hand)
    p.hand = []
    for (const id of ids) p.hand.push(take(id))
  }
  for (const [i, ids] of Object.entries(inPlay)) {
    const p = s.players[i]
    s.deck.unshift(...p.inPlay)
    p.inPlay = []
    for (const id of ids) p.inPlay.push(take(id))
  }
  for (const serial of [...top].reverse()) {
    detach(s, serial)
    s.deck.push(serial)
  }
  for (const [i, v] of Object.entries(hp)) s.players[i].hp = v
  for (const [i, r] of Object.entries(roles)) {
    s.players[i].role = r
    s.players[i].roleRevealed = r === 'leader'
  }
  for (const [i, a] of Object.entries(alive)) s.players[i].alive = a
  s.pending = []
  s.turn = { player: turn, phase: 'play', shotsUsed: 0, number: 1 }
  return s
}

export const handIds = (s, i) => s.players[i].hand.map((sr) => cardsById.get(printsBySerial.get(sr).card).id)
export const inPlayIds = (s, i) => s.players[i].inPlay.map((sr) => cardsById.get(printsBySerial.get(sr).card).id)
export const serialIn = (s, i, cardId) => s.players[i].hand.find((sr) => printsBySerial.get(sr).card === cardId)

/** 덱·버림·손패·앞·매점에 있는 모든 카드 */
export function allCards(s) {
  return [
    ...(s.deck ?? []),
    ...s.discard,
    ...s.players.flatMap((p) => [...p.hand, ...p.inPlay]),
    ...s.pending.flatMap((x) => x.revealed ?? []),
  ]
}
