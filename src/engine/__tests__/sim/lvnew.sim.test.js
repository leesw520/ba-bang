/**
 * 새 오토마(역할 전문·캐릭터 전술)의 승률 비교 (AI_SIM=1 일 때만).
 * 한 진영만 레벨을 바꾸고 나머지는 중급으로 두어, 그 진영의 승률이 얼마나 오르는지 본다 (같은 시드 목록).
 */
import { it } from 'vitest'
import { runCell, seedsFor, save } from './runner.js'

const KO = { intermediate: '중급', role: '중급·역할 전문', advanced: '고급', tactician: '고급·캐릭터 전술' }
const TEAMS = { pro: ['leader', 'guard'], outlaw: ['outlaw'], renegade: ['renegade'] }
const TK = { pro: '보안관 진영', outlaw: '무법자', renegade: '배신자' }

it.skipIf(!process.env.AI_SIM)('lvnew', () => {
  const n = Number(process.env.AI_SIM_GAMES ?? 40)
  const sizes = (process.env.AI_SIM_SIZES ?? '5,7').split(',').map(Number)
  const cells = []
  for (const size of sizes)
    for (const [team, roles] of Object.entries(TEAMS))
      for (const lv of Object.keys(KO)) {
        const cell = runCell(`${size}인 ${TK[team]} ${KO[lv]}`, size, {}, seedsFor(n), { default: 'intermediate', ...Object.fromEntries(roles.map((r) => [r, lv])) })
        cell.team = team
        cell.level = lv
        cells.push(cell)
        console.log(cell.name, JSON.stringify(cell.wins), cell.avgRounds)
      }
  save('lvnew', cells)
}, 7_200_000)
