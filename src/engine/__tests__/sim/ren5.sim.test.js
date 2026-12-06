import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('ren5', () => {
  const cells = []
  for (const k of PROFILE_KEYS) cells.push(runCell(`5인 배신자=${k}`, 5, { leader: 'balanced', guard: 'balanced', outlaw: 'balanced', renegade: k }, seedsFor(40)))
  save('ren5', cells)
}, 3_600_000)
