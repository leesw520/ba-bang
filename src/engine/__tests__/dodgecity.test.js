import { describe, it, expect } from 'vitest'
import { RuleError } from '../index.js'
import { nextRandom } from '../rng.js'
import { distance } from '../helpers.js'
import { testKit } from './helpers.js'
import { chooseAction } from '../ai.js'

const { engine, deck, db, newGame, scene, handIds, inPlayIds, copyIn, allCards, allPileCards } = testKit('base-deck', ['dodge-city'])
const { apply } = engine
const play = (s, player, cardId, extra = {}) => apply(s, { type: 'PLAY', player, copyId: copyIn(s, player, cardId), ...extra })
const respond = (s, player, cardId) => apply(s, { type: 'RESPOND', player, copyId: cardId ? copyIn(s, player, cardId) : null })
const inPlayCopy = (s, i, cardId) => s.players[i].inPlay.find((c) => db.copiesById.get(c).card === cardId)
const useInPlay = (s, i, cardId, extra = {}) => apply(s, { type: 'PLAY', player: i, copyId: inPlayCopy(s, i, cardId), ...extra })
const expectRule = (fn, msg) => expect(fn).toThrow(msg ? new RegExp(msg) : RuleError)
/** 다음 차례로 넘어간 것처럼 (놓은 차례 제한 풀기) */
const laterTurn = (s) => ({ ...s, turn: { ...s.turn, number: s.turn.number + 1 } })

describe('닷지 시티 덱', () => {
  it('플레이 카드 120장 = 기본 80 + 닷지 시티 40', () => {
    expect(deck.playCards).toHaveLength(120)
    const count = (id) => deck.playCards.filter((c) => db.copiesById.get(c).card === id).length
    expect(count('act-shot')).toBe(29)
    expect(count('act-heal')).toBe(8)
    expect(count('tmp-iron-plate')).toBe(2)
    expect(count('act-sidestep')).toBe(2)
    expect(count('eq-binoculars')).toBe(1)
  })
})

describe('닷지 시티 갈색 카드', () => {
  it('주먹질: 거리 1 안만, 뱅! 제한에 들어가지 않는다', () => {
    let s = scene(newGame(5, 1), { hands: { 0: ['act-shot', 'act-punch'], 1: [], 4: [] } })
    expectRule(() => play(s, 0, 'act-punch', { target: 2 }), '거리 1 이내')
    s = play(s, 0, 'act-shot', { target: 1 })
    const hp = s.players[4].hp
    s = play(s, 0, 'act-punch', { target: 4 })
    expect(s.players[4].hp).toBe(hp - 1)
  })

  it('회피: 빗나감! + 카드 1장 뽑기', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-sidestep'] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    const hp = s.players[1].hp
    s = respond(s, 1, 'act-sidestep')
    expect(s.players[1].hp).toBe(hp)
    expect(s.players[1].hand).toHaveLength(1)
  })

  it('대가: 손패 1장을 더 버려야 쓴다 (스프링필드: 거리 무관 뱅!)', () => {
    const s0 = scene(newGame(7, 1), { hands: { 0: ['act-springfield', 'act-store'], 3: [] }, inPlay: { 3: [] } })
    expectRule(() => play(s0, 0, 'act-springfield', { target: 3 }), '대가')
    expectRule(() => play(s0, 0, 'act-springfield', { target: 3, cost: copyIn(s0, 0, 'act-springfield') }), '대가')
    const cost = copyIn(s0, 0, 'act-store')
    let s = play(s0, 0, 'act-springfield', { target: 3, cost })
    expect(s.players[0].hand).toEqual([])
    expect(s.discard).toContain(cost)
    expect(s.turn.shotsUsed).toBe(0)
    expect(s.players[3].hp).toBe(s.players[3].maxHp - 1)
  })

  it('대가 카드는 버릴 손패가 없으면 목록에 나오지 않는다', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['act-fruit-milk'] }, hp: { 0: 1 } })
    expect(engine.listActions(s).some((a) => a.type === 'PLAY')).toBe(false)
  })

  it('특제 디저트: 나를 포함한 1명 회복 / 과일 우유: 생명력 2 회복', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-dessert', 'act-fruit-milk', 'act-store', 'act-store'] }, hp: { 0: 1, 2: 1 } })
    const targets = engine.listActions(s).filter((a) => a.copyId === copyIn(s, 0, 'act-dessert')).map((a) => a.target)
    expect(targets).toEqual(expect.arrayContaining([0, 2]))
    s = play(s, 0, 'act-dessert', { target: 2, cost: s.players[0].hand[2] })
    expect(s.players[2].hp).toBe(2)
    s = play(s, 0, 'act-fruit-milk', { cost: s.players[0].hand.find((c) => db.copiesById.get(c).card === 'act-store') })
    expect(s.players[0].hp).toBe(3)
  })

  it('재즈 피아노: 거리 무관하게 빼앗는다', () => {
    const s0 = scene(newGame(7, 1), { hands: { 0: ['act-ragtime', 'act-store'] }, inPlay: { 3: ['eq-bike'] } })
    const s = play(s0, 0, 'act-ragtime', { target: 3, targetCard: s0.players[3].inPlay[0], cost: copyIn(s0, 0, 'act-store') })
    expect(handIds(s, 0)).toEqual(['eq-bike'])
  })

  it('난투극: 나를 제외한 모두 카드 1장씩 버림 (고를 것이 여럿이면 고르기)', () => {
    let s = scene(newGame(4, 1), {
      hands: { 0: ['act-brawl', 'act-store'], 1: ['act-shot'], 2: ['act-shot'], 3: [] },
      inPlay: { 1: [], 2: ['eq-bike'], 3: [] },
    })
    s = play(s, 0, 'act-brawl', { cost: copyIn(s, 0, 'act-store') })
    // 1 은 손패뿐이라 바로 버림, 2 는 손패·라이딩 중 고르기, 3 은 카드가 없음
    expect(s.players[1].hand).toEqual([])
    const top = s.pending.at(-1)
    expect(top).toMatchObject({ kind: 'brawl', target: 2 })
    s = apply(s, { type: 'CHOOSE', player: 0, option: s.players[2].inPlay[0] })
    expect(inPlayIds(s, 2)).toEqual([])
    expect(handIds(s, 2)).toEqual(['act-shot'])
  })
})

describe('닷지 시티 녹색(일시적) 카드', () => {
  it('놓은 차례에는 못 쓰고, 다음 차례부터 버려서 쓴다 (버팔로 라이플: 거리 무관 뱅!)', () => {
    let s = scene(newGame(7, 1), { hands: { 0: ['tmp-buffalo-rifle'], 3: [] }, inPlay: { 3: [] } })
    expect(engine.listActions(s).some((a) => a.type === 'PLAY' && a.target != null)).toBe(false)
    s = play(s, 0, 'tmp-buffalo-rifle')
    expect(inPlayIds(s, 0)).toEqual(['tmp-buffalo-rifle'])
    expectRule(() => useInPlay(s, 0, 'tmp-buffalo-rifle', { target: 3 }), '놓은 차례')
    s = laterTurn(s)
    s = useInPlay(s, 0, 'tmp-buffalo-rifle', { target: 3 })
    expect(s.players[0].inPlay).toEqual([])
    expect(s.turn.shotsUsed).toBe(0)
    expect(s.players[3].hp).toBe(s.players[3].maxHp - 1)
  })

  it('같은 이름의 녹색 카드는 2장 놓을 수 없다', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['tmp-iron-plate', 'tmp-iron-plate'] } })
    expectRule(() => play(play(s, 0, 'tmp-iron-plate'), 0, 'tmp-iron-plate'), '이미')
  })

  it('철모: 앞에 놓인 것을 빗나감!으로 쓴다. 손패에서는 빗나감!이 아니다', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-shot'], 1: ['tmp-iron-plate'] }, inPlay: { 1: ['tmp-sombrero'] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expectRule(() => respond(s, 1, 'tmp-iron-plate'), '빗나감!')
    const hp = s.players[1].hp
    s = apply(s, { type: 'RESPOND', player: 1, copyId: inPlayCopy(s, 1, 'tmp-sombrero') })
    expect(s.players[1].hp).toBe(hp)
    expect(s.players[1].inPlay).toEqual([])
  })

  it('성서: 빗나감! + 카드 1장 뽑기', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: [] }, inPlay: { 1: ['tmp-bible'] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    s = apply(s, { type: 'RESPOND', player: 1, copyId: inPlayCopy(s, 1, 'tmp-bible') })
    expect(s.players[1].hand).toHaveLength(1)
  })

  it('초무적철갑 토라마루: 나를 제외한 모두에게 뱅! / 로열 블렌드: 거리 1 뱅! + 1장 뽑기', () => {
    let s = laterTurn(scene(newGame(4, 1), { hands: { 0: [], 1: [], 2: [], 3: [] }, inPlay: { 0: ['tmp-toramaru', 'tmp-derringer'] } }))
    s = useInPlay(s, 0, 'tmp-toramaru')
    expect([1, 2, 3].map((t) => s.players[t].hp < s.players[t].maxHp)).toEqual([true, true, true])
    s = useInPlay(s, 0, 'tmp-derringer', { target: 1 })
    expect(s.players[0].hand).toHaveLength(1)
  })

  it('백도어: 거리 무관하게 버리게 함 / 카페: 거리 무관하게 빼앗음', () => {
    let s = laterTurn(scene(newGame(7, 1), { hands: { 0: [] }, inPlay: { 0: ['tmp-backdoor', 'tmp-conestoga'], 3: ['eq-bike', 'wpn-hg'] } }))
    s = useInPlay(s, 0, 'tmp-backdoor', { target: 3, targetCard: s.players[3].inPlay[0] })
    expect(inPlayIds(s, 3)).toEqual(['wpn-hg'])
    s = useInPlay(s, 0, 'tmp-conestoga', { target: 3, targetCard: s.players[3].inPlay[0] })
    expect(handIds(s, 0)).toEqual(['wpn-hg'])
  })
})

describe('쌍안경·은폐', () => {
  it('이름이 달라 조준경·라이딩과 함께 놓을 수 있다', () => {
    let s = scene(newGame(7, 1), { hands: { 0: ['eq-scope', 'eq-binoculars'] }, inPlay: { 3: ['eq-bike', 'eq-hideout'] } })
    const before = distance({ s, db }, 0, 3)
    s = play(play(s, 0, 'eq-scope'), 0, 'eq-binoculars')
    expect(distance({ s, db }, 0, 3)).toBe(before - 2 + 0)
    expect(distance({ s, db }, 1, 0)).toBe(1)
  })
})

describe('닷지 시티 덱 무작위 시뮬레이션', () => {
  function simulate(playerCount, seed, maxSteps = 4000) {
    let s = newGame(playerCount, seed)
    let r = seed
    for (let step = 0; step < maxSteps && !s.winner; step++) {
      const actions = engine.listActions(s)
      if (actions.length === 0) throw new Error(`행동이 없음 (step ${step})`)
      const weighted = actions.flatMap((a) => (a.type === 'END_TURN' ? [a] : [a, a, a]))
      let x
      ;[x, r] = nextRandom(r)
      s = engine.apply(s, weighted[Math.floor(x * weighted.length)])
      const cards = allCards(s)
      if (cards.length !== 120 || new Set(cards).size !== 120) throw new Error(`카드 수 이상: ${cards.length} (step ${step})`)
      const pile = allPileCards(s)
      if (pile.length !== deck.bonds.length || new Set(pile).size !== pile.length) throw new Error(`결속 카드 수 이상: ${pile.length} (step ${step})`)
    }
    return s
  }

  it('4~7인 각 3판: 오류 없이 승패가 난다', () => {
    for (let n = 4; n <= 7; n++)
      for (let seed = 1; seed <= 3; seed++) expect(simulate(n, seed * 97 + n).winner, `${n}인 시드 ${seed}`).not.toBeNull()
  }, 60_000)
})

describe('닷지 시티 덱 AI', () => {
  it('4~7인 AI끼리 각 3판: 오류 없이 승패가 나고, 새 카드를 쓴다', () => {
    const used = new Set()
    for (let n = 4; n <= 7; n++)
      for (let seed = 1; seed <= 3; seed++) {
        let s = newGame(n, seed * 31 + n)
        for (let step = 0; step < 6000 && !s.winner; step++) {
          const a = chooseAction(db, s, engine.actorOf(s))
          if (a.type === 'PLAY' || a.type === 'RESPOND') if (a.copyId) used.add(db.copiesById.get(a.copyId).card)
          s = engine.apply(s, a)
          const cards = allCards(s)
          if (cards.length !== 120) throw new Error(`카드 수 이상: ${cards.length} (step ${step})`)
        }
        expect(s.winner, `${n}인 시드 ${seed}`).not.toBeNull()
      }
    for (const id of ['act-punch', 'act-springfield', 'act-brawl', 'tmp-buffalo-rifle']) expect(used.has(id), id).toBe(true)
  }, 120_000)
})
