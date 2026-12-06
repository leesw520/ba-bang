import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
const LV = ['beginner', 'intermediate', 'advanced']
const KO = { beginner: '초급', intermediate: '중급', advanced: '고급' }
it.skipIf(!process.env.AI_SIM)('lvbase7', () => {
  const cells = []
  for (const lv of LV) cells.push(runCell(`전원 ${KO[lv]} 7인`, 7, {}, seedsFor(50), { default: lv }))
  save('lvbase7', cells)
}, 3_600_000)
