import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('r7', () => {
  const cells = []
  for (const k of PROFILE_KEYS) cells.push(runCell(`7인 무법자=${k}`, 7, { leader: 'balanced', guard: 'balanced', renegade: 'balanced', outlaw: k }, seedsFor(25)))
  for (const k of PROFILE_KEYS) cells.push(runCell(`7인 배신자=${k}`, 7, { leader: 'balanced', guard: 'balanced', outlaw: 'balanced', renegade: k }, seedsFor(25)))
  save('r7', cells)
}, 3_600_000)
