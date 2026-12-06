import { it } from 'vitest'
import { runCell, seedsFor, save, PROFILE_KEYS } from './runner.js'
const LV = ['beginner', 'intermediate', 'advanced']
const KO = { beginner: '초급', intermediate: '중급', advanced: '고급' }
it.skipIf(!process.env.AI_SIM)('lvteam5', () => {
  const cells = []
  const TEAMS = { pro: ['leader', 'guard'], outlaw: ['outlaw'], renegade: ['renegade'] }
  const TK = { pro: '보안관 진영', outlaw: '무법자', renegade: '배신자' }
  for (const [team, roles] of Object.entries(TEAMS))
    for (const lv of ['beginner', 'advanced']) cells.push(runCell(`${TK[team]}만 ${KO[lv]} 5인`, 5, {}, seedsFor(50), Object.fromEntries(roles.map((r) => [r, lv]))))
  save('lvteam5', cells)
}, 3_600_000)
