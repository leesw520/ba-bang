import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
it.skipIf(!process.env.AI_SIM)('base67', () => {
  const cells = []
  for (const n of [6, 7]) cells.push(runCell(`기본 ${n}인 (성향 섞임)`, n, {}, seedsFor(60)))
  save('base67', cells)
}, 3_600_000)
