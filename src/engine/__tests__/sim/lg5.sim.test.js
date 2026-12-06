import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('lg5', () => {
  const cells = []
  for (const k of PROFILE_KEYS) cells.push(runCell(`5인 보안관=${k}`, 5, { guard: 'balanced', outlaw: 'balanced', renegade: 'balanced', leader: k }, seedsFor(30)))
  for (const k of PROFILE_KEYS) cells.push(runCell(`5인 부관=${k}`, 5, { leader: 'balanced', outlaw: 'balanced', renegade: 'balanced', guard: k }, seedsFor(30)))
  save('lg5', cells)
}, 3_600_000)
