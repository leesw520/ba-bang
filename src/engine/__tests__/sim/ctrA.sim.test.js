import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('ctrA', () => {
  const cells = []
  for (const o of PROFILE_KEYS.slice(0, 2)) for (const l of PROFILE_KEYS) cells.push(runCell(`5인 무법자=${o} × 보안관=${l}`, 5, { guard: 'balanced', renegade: 'balanced', outlaw: o, leader: l }, seedsFor(25, 3)))
  save('ctrA', cells)
}, 3_600_000)
