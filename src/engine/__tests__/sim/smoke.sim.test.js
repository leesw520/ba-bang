/**
 * 오토마끼리 끝까지 두어 오류를 찾는다 (AI_SIM=1 일 때만).
 * - 예외 없이 끝나는지, 멈추지 않는지 (걸음 수 제한)
 * - 플레이 카드 80장, 결속·상태 카드 수가 늘 그대로인지
 * - 캐릭터 35명이 고르게 나오도록 절반은 자리마다 캐릭터를 돌려 가며 정한다
 */
import { it, expect } from 'vitest'
import { chooseAction, aiPickCharacter, LEVEL_KEYS } from '../../ai.js'
import { engine, db, deck, allCards, allPileCards } from '../helpers.js'

const CHARS = [...db.cardsById.values()].filter((c) => c.type === 'character').map((c) => c.id)
const charCopy = (id) => [...db.copiesById.values()].find((c) => c.card === id).copyId

function playGame(seed, n, forced) {
  const c = engine.characterCandidates({ deck, playerCount: n, seed })
  const lv = (i) => LEVEL_KEYS[(seed + i) % LEVEL_KEYS.length]
  let picks
  if (forced) {
    // 캐릭터 고르기 대신, 후보에 없으면 바꿔 끼운다 (시작 결속 카드 등은 setup 이 처리한 뒤라 빠질 수 있음)
    picks = Object.fromEntries(c.candidates.map((l, i) => [i, l[0]]))
  } else picks = Object.fromEntries(c.candidates.map((l, i) => [i, aiPickCharacter(db, c.roles[i], l, seed, i, lv(i))]))
  let s = engine.newGame({ deck, playerCount: n, seed, picks })
  if (forced)
    s.players.forEach((p, i) => {
      p.character = charCopy(CHARS[(seed * 7 + i * 5) % CHARS.length])
    })
  const opts = { levels: Object.fromEntries(s.players.map((p, i) => [i, lv(i)])) }
  const pile0 = allPileCards(s).length
  let steps = 0
  for (; steps < 4000 && !s.winner; steps++) {
    const actor = engine.actorOf(s)
    const a = chooseAction(db, s, actor, undefined, opts)
    if (!a) throw new Error(`seed ${seed}: 행동 없음 (actor ${actor}, pending ${JSON.stringify(s.pending.at(-1))?.slice(0, 200)})`)
    try {
      s = engine.apply(s, a)
    } catch (e) {
      throw new Error(`seed ${seed} step ${steps}: ${e.message} — ${JSON.stringify(a)}`)
    }
    const cards = allCards(s).length
    if (cards !== 80) throw new Error(`seed ${seed} step ${steps}: 플레이 카드 ${cards}장 — ${JSON.stringify(a)} / ${s.log.slice(-4).map((x) => x.msg).join(' | ')}`)
    const piles = allPileCards(s).length
    if (piles !== pile0) throw new Error(`seed ${seed} step ${steps}: 결속·상태 카드 ${piles}장 (처음 ${pile0}) — ${s.log.slice(-4).map((x) => x.msg).join(' | ')}`)
  }
  return { s, steps }
}

it.skipIf(!process.env.AI_SIM)('smoke', () => {
  const games = Number(process.env.AI_SIM_GAMES ?? 200)
  const used = {}
  const exUse = {}
  const winners = {}
  let stalled = 0
  for (let k = 0; k < games; k++) {
    const n = 4 + (k % 4)
    const { s } = playGame(5000 + k * 7919, n, k % 2 === 1)
    if (!s.winner) {
      stalled++
      console.log('STALL', 5000 + k * 7919, n, k % 2 === 1, s.round, s.players.map((p) => `${db.copiesById.get(p.character).card}:${p.role}:${p.hp}:${p.alive}`).join(' '))
      console.log(s.log.slice(-25).map((x) => x.msg).join('\n'))
    }
    winners[s.winner?.team ?? 'none'] = (winners[s.winner?.team ?? 'none'] ?? 0) + 1
    for (const p of s.players) {
      const id = db.copiesById.get(p.character).card
      used[id] = (used[id] ?? 0) + 1
    }
    for (const e of s.log) if (e.t === 'ex') {
      const id = db.copiesById.get(s.players[e.player].character).card.replace('char-', '')
      exUse[id] = (exUse[id] ?? 0) + 1
    }
  }
  console.log(JSON.stringify({ games, stalled, winners, chars: Object.keys(used).length }))
  console.log('EX/등장', Object.keys(used).sort().map((k) => `${k.replace('char-', '')} ${exUse[k.replace('char-', '')] ?? 0}/${used[k]}`).join(', '))
  expect(stalled).toBeLessThan(games * 0.02)
}, 3_600_000)
