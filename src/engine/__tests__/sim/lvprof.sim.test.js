import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
const LV = ['beginner', 'intermediate', 'advanced']
const KO = { beginner: '초급', intermediate: '중급', advanced: '고급' }
it.skipIf(!process.env.AI_SIM)('lvprof', () => {
  const cells = []
  for (const pk of PROFILE_KEYS) cells.push(runCell(`고급 무법자 ${pk} 5인`, 5, { outlaw: pk }, seedsFor(40), { outlaw: 'advanced' }))
  for (const pk of PROFILE_KEYS) cells.push(runCell(`고급 배신자 ${pk} 7인`, 7, { renegade: pk }, seedsFor(40), { renegade: 'advanced' }))
  save('lvprof', cells)
}, 3_600_000)
