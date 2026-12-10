/**
 * 밸런스 점검 (AI_SIM=1 일 때만): 모두 같은 레벨(새 고급)로 두고, 역할·캐릭터·성향 값별 승률과 평점을 본다.
 * 비슷한 조건인데 한쪽이 대부분 이긴다면 밸런스가 이상하다는 뜻.
 */
import { it } from 'vitest'
import { chooseAction, aiPickCharacter } from '../../ai.js'
import { traitsOf, TRAIT_KEYS, rateGame } from '../../ai-mind.js'
import { engine, db, deck } from '../helpers.js'
import { save } from './runner.js'

const CHARS = [...db.cardsById.values()].filter((c) => c.type === 'character').map((c) => c.id)
const charCopy = (id) => [...db.copiesById.values()].find((c) => c.card === id).copyId

it.skipIf(!process.env.AI_SIM)('balance', () => {
  const games = Number(process.env.AI_SIM_GAMES ?? 400)
  const level = process.env.AI_SIM_LEVEL ?? 'advanced'
  const roleWins = {}
  const byChar = {}
  const byTrait = Object.fromEntries(TRAIT_KEYS.map((k) => [k, { lo: [0, 0], hi: [0, 0] }]))
  const grades = {}
  let rounds = 0
  for (let k = 0; k < games; k++) {
    const seed = 31000 + k * 6151
    const n = 4 + (k % 4)
    const c = engine.characterCandidates({ deck, playerCount: n, seed })
    const picks = Object.fromEntries(c.candidates.map((l, i) => [i, aiPickCharacter(db, c.roles[i], l, seed, i, level)]))
    let s = engine.newGame({ deck, playerCount: n, seed, picks })
    // 캐릭터가 고르게 나오도록 절반은 돌려 가며 정한다
    if (k % 2) s.players.forEach((p, i) => (p.character = charCopy(CHARS[(k * 5 + i * 7) % CHARS.length])))
    const opts = { level }
    for (let st = 0; st < 3000 && !s.winner; st++) s = engine.apply(s, chooseAction(db, s, engine.actorOf(s), undefined, opts))
    if (!s.winner) continue
    rounds += s.round
    const team = s.winner.team
    roleWins[`${n}인 ${team}`] = (roleWins[`${n}인 ${team}`] ?? 0) + 1
    const won = new Set(s.winner.players)
    for (const r of rateGame(db, s)) grades[`${r.role} ${r.grade}`] = (grades[`${r.role} ${r.grade}`] ?? 0) + 1
    s.players.forEach((p, i) => {
      const id = db.copiesById.get(p.character).card.replace('char-', '')
      byChar[id] ??= [0, 0]
      byChar[id][1]++
      if (won.has(i)) byChar[id][0]++
      const tr = traitsOf(s, i, opts)
      for (const t of TRAIT_KEYS) {
        const b = tr[t] >= 0.5 ? byTrait[t].hi : byTrait[t].lo
        b[1]++
        if (won.has(i)) b[0]++
      }
    })
  }
  const rate = ([w, n]) => (n ? +(w / n).toFixed(3) : null)
  const chars = Object.entries(byChar).map(([k, v]) => [k, rate(v), v[1]]).sort((a, b) => b[1] - a[1])
  const traits = Object.fromEntries(TRAIT_KEYS.map((t) => [t, { low: rate(byTrait[t].lo), high: rate(byTrait[t].hi) }]))
  console.log(JSON.stringify({ games, avgRounds: +(rounds / games).toFixed(1), roleWins }))
  console.log('캐릭터 승률', chars.map(([k, r, n]) => `${k} ${r}(${n})`).join(', '))
  console.log('성향 승률', JSON.stringify(traits))
  console.log('평점 분포', JSON.stringify(grades))
  save(`balance-${level}`, { roleWins, chars, traits, grades })
}, 7_200_000)
