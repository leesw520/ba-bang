import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('base45', () => {
  const cells = []
  for (const n of [4, 5]) cells.push(runCell(`기본 ${n}인 (성향 섞임)`, n, {}, seedsFor(60)))
  save('base45', cells)
}, 3_600_000)
