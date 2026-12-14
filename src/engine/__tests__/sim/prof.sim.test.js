import { it } from 'vitest'
import { chooseAction } from '../../ai.js'
import { listActions } from '../../index.js'
import { kitOf, seedsOf } from './lvlib.js'
it.skipIf(!process.env.AI_SIM)('prof', () => {
  const { engine, db, deck } = kitOf([])
  let tA = 0, tL = 0, tC = 0, steps = 0
  const games = Number(process.env.PROF_GAMES ?? 20)
  const opts = { level: process.env.LV_A ?? 'advanced', levelDefs: process.env.LV_DEFS ? JSON.parse(process.env.LV_DEFS) : undefined }
  for (const seed of seedsOf(games)) {
    const c = engine.characterCandidates({ deck, playerCount: 6, seed })
    let s = engine.newGame({ deck, playerCount: 6, seed, picks: Object.fromEntries(c.candidates.map((l, i) => [i, l[0]])) })
    for (let k = 0; k < 3000 && !s.winner; k++) {
      let t = performance.now(); const acts = listActions(db, s); tL += performance.now() - t
      t = performance.now(); const a = chooseAction(db, s, engine.actorOf(s), acts, opts); tC += performance.now() - t
      t = performance.now(); s = engine.apply(s, a); tA += performance.now() - t
      steps++
    }
  }
  console.log('PROF games', games, 'steps', steps, 'list', tL.toFixed(0), 'choose', tC.toFixed(0), 'apply', tA.toFixed(0))
}, 3600000)
