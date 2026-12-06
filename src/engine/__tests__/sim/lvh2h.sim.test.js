import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
const LV = ['beginner', 'intermediate', 'advanced']
const KO = { beginner: '초급', intermediate: '중급', advanced: '고급' }
it.skipIf(!process.env.AI_SIM)('lvh2h', () => {
  const cells = []
  for (const n of [5, 7]) {
    cells.push(runCell(`보안관 진영 고급 vs 나머지 초급 ${n}인`, n, {}, seedsFor(50), { default: 'beginner', leader: 'advanced', guard: 'advanced' }))
    cells.push(runCell(`보안관 진영 초급 vs 나머지 고급 ${n}인`, n, {}, seedsFor(50), { default: 'advanced', leader: 'beginner', guard: 'beginner' }))
  }
  save('lvh2h', cells)
}, 3_600_000)
