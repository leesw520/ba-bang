import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('out5', () => {
  const cells = []
  for (const k of PROFILE_KEYS) cells.push(runCell(`5인 무법자=${k}`, 5, { leader: 'balanced', guard: 'balanced', renegade: 'balanced', outlaw: k }, seedsFor(40)))
  save('out5', cells)
}, 3_600_000)
