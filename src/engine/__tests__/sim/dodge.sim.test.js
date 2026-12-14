/**
 * 닷지 시티 확장을 넣고 오토마끼리 끝까지 둔다 (AI_SIM=1 일 때만).
 * - 예외 없이 끝나는지, 멈추지 않는지, 카드 수가 그대로인지
 * - 확장 카드를 실제로 쓰는지 (카드별 사용 횟수)
 */
import { it, expect } from 'vitest'
import { chooseAction, aiPickCharacter, LEVEL_KEYS } from '../../ai.js'
import { testKit } from '../helpers.js'

const { engine, db, deck, allCards, allPileCards } = testKit('base-deck', ['dodge-city'])
const baseIds = new Set(testKit('base-deck').deck.playCards.map((c) => db.copiesById.get(c)?.card))

function playGame(seed, n) {
  const c = engine.characterCandidates({ deck, playerCount: n, seed })
  const lv = (i) => LEVEL_KEYS[(seed + i) % LEVEL_KEYS.length]
  const picks = Object.fromEntries(c.candidates.map((l, i) => [i, aiPickCharacter(db, c.roles[i], l, seed, i, lv(i))]))
  let s = engine.newGame({ deck, playerCount: n, seed, picks })
  const opts = { levels: Object.fromEntries(s.players.map((p, i) => [i, lv(i)])) }
  const cards0 = allCards(s).length
  const pile0 = allPileCards(s).length
  const plays = {}
  let steps = 0
  for (; steps < 4000 && !s.winner; steps++) {
    const actor = engine.actorOf(s)
    const a = chooseAction(db, s, actor, undefined, opts)
    if (!a) throw new Error(`seed ${seed}: 행동 없음 (actor ${actor}, pending ${JSON.stringify(s.pending.at(-1))?.slice(0, 200)})`)
    if (a.type === 'PLAY' || (a.type === 'RESPOND' && a.copyId)) {
      const id = db.copiesById.get(a.copyId)?.card
      if (id) plays[id] = (plays[id] ?? 0) + 1
    }
    try {
      s = engine.apply(s, a)
    } catch (e) {
      throw new Error(`seed ${seed} step ${steps}: ${e.message} — ${JSON.stringify(a)}`)
    }
    if (allCards(s).length !== cards0) throw new Error(`seed ${seed} step ${steps}: 플레이 카드 ${allCards(s).length}장 (처음 ${cards0}) — ${JSON.stringify(a)}`)
    if (allPileCards(s).length !== pile0) throw new Error(`seed ${seed} step ${steps}: 결속·상태 카드 수 변함 — ${JSON.stringify(a)}`)
  }
  return { s, plays, cards0 }
}

it.skipIf(!process.env.AI_SIM)('dodge city smoke', () => {
  const games = Number(process.env.AI_SIM_GAMES ?? 200)
  const plays = {}
  const winners = {}
  let stalled = 0
  let cards = 0
  for (let k = 0; k < games; k++) {
    const r = playGame(9000 + k * 7919, 4 + (k % 4))
    cards = r.cards0
    if (!r.s.winner) stalled++
    winners[r.s.winner?.team ?? 'none'] = (winners[r.s.winner?.team ?? 'none'] ?? 0) + 1
    for (const [id, n] of Object.entries(r.plays)) plays[id] = (plays[id] ?? 0) + n
  }
  const exp = [...new Set(deck.playCards.map((c) => db.copiesById.get(c)?.card))].filter((id) => !baseIds.has(id))
  console.log(JSON.stringify({ games, cards, stalled, winners }))
  console.log('확장 카드 사용', exp.map((id) => `${db.cardsById.get(id)?.name} ${plays[id] ?? 0}`).join(', '))
  expect(stalled).toBeLessThan(games * 0.02)
}, 3_600_000)
