import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
const LV = ['beginner', 'intermediate', 'advanced']
const KO = { beginner: '초급', intermediate: '중급', advanced: '고급' }
it.skipIf(!process.env.AI_SIM)('lvbase45', () => {
  const cells = []
  for (const n of [4, 5]) for (const lv of LV) cells.push(runCell(`전원 ${KO[lv]} ${n}인`, n, {}, seedsFor(50), { default: lv }))
  save('lvbase45', cells)
}, 3_600_000)
