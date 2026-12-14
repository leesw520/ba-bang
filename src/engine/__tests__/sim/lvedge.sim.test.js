/**
 * 레벨 비교: LV_A 를 LV_B 에 대해 역할별로 잰다 (AI_SIM=1).
 *   LV_A=advanced LV_B=intermediate LV_GAMES=40 LV_EXP=dodge-city LV_N=4,5,6,7
 */
import { it } from 'vitest'
import { kitOf, roleEdge } from './lvlib.js'

it.skipIf(!process.env.AI_SIM)('level edge', () => {
  const A = process.env.LV_A ?? 'advanced'
  const B = process.env.LV_B ?? 'intermediate'
  const exp = process.env.LV_EXP ? process.env.LV_EXP.split(',') : []
  const ns = (process.env.LV_N ?? '4,5,6,7').split(',').map(Number)
  const games = Number(process.env.LV_GAMES ?? 40)
  const t0 = Date.now()
  const r = roleEdge(kitOf(exp), A, B, ns, games, process.env.LV_DEFS ? { levelDefs: JSON.parse(process.env.LV_DEFS) } : {}, Number(process.env.LV_OFF ?? 0) * 7919 * 1000)
  console.log('JSON' + JSON.stringify(r))
  console.log(`EDGE ${A} vs ${B} ${exp.join('+') || 'base'} (${games}x${ns.length}판/칸, ${((Date.now() - t0) / 1000).toFixed(0)}s)`)
  for (const [role, v] of Object.entries(r)) console.log(`  ${role.padEnd(9)} ${String(v.base).padStart(5)} → ${String(v.with).padStart(5)}  (${v.diff >= 0 ? '+' : ''}${v.diff})`)
  const avg = Object.values(r).reduce((x, v) => x + v.diff, 0) / 4
  console.log(`  평균 ${avg.toFixed(1)}`)
}, 7_200_000)
