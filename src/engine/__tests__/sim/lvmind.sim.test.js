/**
 * 새 머리(정체 3갈래 추론 + 성향 값) vs 예전 머리 승률 비교 (AI_SIM=1 일 때만).
 * 한 진영만 레벨을 바꾸고 나머지는 예전 중급으로 둔다 (같은 시드 목록).
 */
import { it } from 'vitest'
import { runCell, seedsFor, save } from './runner.js'

const KO = { old_mid: '예전 중급', intermediate: '새 중급', role: '새 역할 전문', old_adv: '예전 고급', advanced: '새 고급', tactician: '새 캐릭터 전술' }
const TEAMS = { pro: ['leader', 'guard'], outlaw: ['outlaw'], renegade: ['renegade'] }
const TK = { pro: '보안관 진영', outlaw: '무법자', renegade: '배신자' }

it.skipIf(!process.env.AI_SIM)('lvmind', () => {
  const n = Number(process.env.AI_SIM_GAMES ?? 40)
  const sizes = (process.env.AI_SIM_SIZES ?? '5,7').split(',').map(Number)
  const cells = []
  for (const size of sizes)
    for (const [team, roles] of Object.entries(TEAMS))
      for (const lv of Object.keys(KO)) {
        const cell = runCell(`${size}인 ${TK[team]} ${KO[lv]}`, size, {}, seedsFor(n, 77), { default: 'old_mid', ...Object.fromEntries(roles.map((r) => [r, lv])) })
        cells.push(cell)
        console.log(cell.name, JSON.stringify(cell.wins), cell.avgRounds)
      }
  save('lvmind', cells)
}, 7_200_000)
