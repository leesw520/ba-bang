/** 엔진 테스트용 도우미: 실제 content/ 데이터로 엔진을 만들고, 상태를 원하는 장면으로 조작한다 */
import { decks, gameSetupOf, withExpansions } from '../../content/index.js'
import { createEngine } from '../index.js'
import { rollDie } from '../rng.js'

/** 다음 주사위들이 values 순서대로 나오게 하는 난수 상태 (판정 결과 정하기) */
function rngFor(values) {
  for (let seed = 1; seed < 1_000_000; seed++) {
    const probe = { rng: seed }
    if (values.every((v) => rollDie(probe) === v)) return seed
  }
  throw new Error(`주사위 ${values} 가 나오는 시드를 찾지 못함`)
}

/** 덱 하나(+확장)로 엔진과 장면 도우미를 만든다 (기본: base-deck, 확장 시험: testKit('base-deck', ['dodge-city'])) */
export function testKit(deckId = 'base-deck', expansionIds = []) {
  const setup = gameSetupOf(withExpansions(decks.find((d) => d.id === deckId), expansionIds))
  const db = setup.db
  const deck = setup.deck
  const engine = createEngine(db)
  const { copiesById, cardsById } = db
  const copies = [...copiesById.values()]

  /** 카드 id 의 사본 id 목록 */
  const copiesOf = (cardId) => copies.filter((p) => p.card === cardId).map((p) => p.copyId)
  const copyOf = (copyId) => copiesById.get(copyId)

  /** 조건에 맞는 플레이 카드 사본 id 하나 (판정용 카드 준비) */
  function findCopy(pred) {
    return deck.playCards.find((s) => pred(copiesById.get(s)))
  }

  function newGame(playerCount = 4, seed = 1) {
    return engine.newGame({ deck, playerCount, seed })
  }


  /** 카드가 어디에 있든 떼어 낸다 */
  function detach(s, copyId) {
    const lists = [s.deck, s.discard, ...s.players.flatMap((p) => [p.hand, p.inPlay])]
    for (const list of lists) {
      const idx = list.indexOf(copyId)
      if (idx >= 0) {
        list.splice(idx, 1)
        return
      }
    }
  }

  /**
   * 장면 만들기. 상태를 복사한 뒤
   *   hands:   { 0: ['act-shot', ...] }       해당 카드 id 의 사본 id을 손패로 (기존 손패는 덱으로)
   *   inPlay:  { 1: ['eq-shield'] }           앞에 놓인 카드
   *   top:     [copyId, ...]                  덱 맨 위에 올릴 카드 (첫 번째가 가장 먼저 뽑힘)
   *   hp:      { 1: 1 }
   *   turn:    플레이어 번호 (사용 단계로 시작)
   *   roles:   { 0: 'leader', ... }
   *   dice:    [5, 6, …]                     다음 판정 주사위 눈 (난수 상태를 맞춰 둠)
   *   chars:   { 0: 'hina' }                  캐릭터 (지정하지 않으면 기본 시험용 캐릭터 — 아래 NEUTRAL)
   *   ap:      { 0: 1 }                       남은 AP (기본 6)
   */
  /** 시험용 기본 캐릭터: 일반 규칙 시험에 끼어들지 않는 능력 위주 */
  const NEUTRAL = ['shiroko', 'arisu', 'kazusa', 'hifumi', 'nonomi', 'haruna', 'yuuka']
  const charCopy = (short) => copies.find((p) => p.card === `char-${short}`).copyId

  function scene(state, { hands = {}, inPlay = {}, top = [], hp = {}, turn = 0, roles = {}, alive = {}, dice, chars = {}, ap = {} } = {}) {
    const s = structuredClone(state)
    if (!state.scened) {
      s.players.forEach((p, k) => {
        p.character = charCopy(NEUTRAL[k])
        p.ap = 6
        p.exReady = true
      })
      s.scened = true
    }
    for (const [i, c] of Object.entries(chars)) s.players[i].character = charCopy(c)
    for (const [i, v] of Object.entries(ap)) s.players[i].ap = v
    const used = new Set()
    const take = (cardId) => {
      const copyId = copiesOf(cardId).find((sr) => !used.has(sr))
      if (!copyId) throw new Error(`사본 id 부족: ${cardId}`)
      used.add(copyId)
      detach(s, copyId)
      return copyId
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
    for (const copyId of [...top].reverse()) {
      detach(s, copyId)
      s.deck.push(copyId)
    }
    for (const [i, v] of Object.entries(hp)) s.players[i].hp = v
    for (const [i, r] of Object.entries(roles)) {
      s.players[i].role = r
      s.players[i].roleRevealed = r === 'leader'
    }
    for (const [i, a] of Object.entries(alive)) s.players[i].alive = a
    if (dice) s.rng = rngFor(dice)
    s.pending = []
    s.turn = { player: turn, phase: 'play', shotsUsed: 0, number: s.turn?.number ?? 1, drawn: true, healed: false, mustEnd: false, caps: {}, used: {} }
    return s
  }

  const handIds = (s, i) => s.players[i].hand.map((sr) => cardsById.get(copiesById.get(sr).card).id)
  const inPlayIds = (s, i) => s.players[i].inPlay.map((sr) => cardsById.get(copiesById.get(sr).card).id)
  const copyIn = (s, i, cardId) => s.players[i].hand.find((sr) => copiesById.get(sr).card === cardId)

  const isPlayCard = (copyId) => !['bond', 'status'].includes(cardsById.get(copiesById.get(copyId).card).type)

  /** 덱·버림·손패·앞·매점에 있는 모든 플레이 카드 (결속·상태 카드 제외) */
  function allCards(s) {
    return [
      ...(s.deck ?? []),
      ...s.discard,
      ...s.players.flatMap((p) => [...p.hand, ...p.inPlay, ...(p.stash ?? []).map((x) => x.copyId)]),
      ...s.pending.flatMap((x) => x.revealed ?? []),
    ].filter(isPlayCard)
  }

  /** 결속 더미 + 앞에 놓인 결속·상태 카드 */
  function allPileCards(s) {
    return [...s.bondPile, ...s.players.flatMap((p) => [...p.inPlay, ...p.hand])].filter((c) => !isPlayCard(c))
  }

  return { db, deck, engine, copiesOf, copyOf, findCopy, newGame, scene, handIds, inPlayIds, copyIn, allCards, allPileCards }
}

export const { db, deck, engine, copiesOf, copyOf, findCopy, newGame, scene, handIds, inPlayIds, copyIn, allCards, allPileCards } = testKit('base-deck')
