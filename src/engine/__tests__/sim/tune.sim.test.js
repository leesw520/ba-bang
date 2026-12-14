/**
 * 피드백 반복: 행동 원리의 가중치를 하나씩 올려 보고 내려 보며, 상대(TUNE_VS 레벨)에게 더 많이 이기는 쪽을 남긴다.
 * 판마다 같은 시드(공통 난수)라 가중치 차이만 비교된다. 라운드마다 결과를 ../.simlog/tune-<레벨>.json 에 남긴다.
 *   AI_SIM=1 TUNE_LEVEL=intermediate TUNE_VS=beginner TUNE_GAMES=12 TUNE_ROUNDS=2 TUNE_KEYS=focusW,guardW,...
 *   TUNE_WRITE=1 이면 끝난 뒤 ai-tuning.json 에 반영 (레벨 공통 값)
 */
import fs from 'node:fs'
import { it } from 'vitest'
import { LEVELS } from '../../ai.js'
import { TUNE } from '../../ai-principles.js'
import { kitOf, playLv, seedsOf } from './lvlib.js'

const TEAM = { leader: 'leader', guard: 'leader', outlaw: 'outlaw', renegade: 'renegade' }

it.skipIf(!process.env.AI_SIM)('tune', () => {
  const L = process.env.TUNE_LEVEL ?? 'intermediate'
  const V = process.env.TUNE_VS ?? 'beginner'
  const games = Number(process.env.TUNE_GAMES ?? 12)
  const rounds = Number(process.env.TUNE_ROUNDS ?? 2)
  const keys = (process.env.TUNE_KEYS ?? 'focusW,guardW,exHoldPenalty,exFinish,duelW,lethalW,crisisW,hideW,revealW,dangerW,lookW').split(',')
  const kit = kitOf(process.env.LV_EXP ? process.env.LV_EXP.split(',') : [])
  const log = []
  let cur = { ...TUNE, ...(LEVELS[L].tune ?? {}) }
  // 점수: 역할 하나씩만 L(조정 중), 나머지는 V 일 때 그 역할 진영 승률의 평균
  const score = (tune) => {
    const defs = { tuned: { ...LEVELS[L], tune } }
    let won = 0
    let g = 0
    for (const role of ['leader', 'guard', 'outlaw', 'renegade'])
      for (const n of [5, 6, 7])
        for (const seed of seedsOf(games, n * 7777)) {
          const r = playLv(kit, n, seed, (x) => (x === role ? 'tuned' : V), { levelDefs: defs })
          won += r.winner === TEAM[role] ? 1 : 0
          g++
        }
    return (won / g) * 100
  }
  let best = score(cur)
  log.push({ step: 'start', score: best, tune: cur })
  console.log('TUNE start', best.toFixed(1))
  for (let r = 0; r < rounds; r++)
    for (const k of keys) {
      for (const f of [1.6, 0.5]) {
        const trial = { ...cur, [k]: +(cur[k] * f).toFixed(3) }
        const sc = score(trial)
        log.push({ step: `${r}:${k}x${f}`, score: sc })
        console.log('TUNE', r, k, f, sc.toFixed(1), sc > best ? '채택' : '')
        if (sc > best + 0.4) {
          best = sc
          cur = trial
          break
        }
      }
    }
  log.push({ step: 'end', score: best, tune: cur })
  fs.mkdirSync('../.simlog', { recursive: true })
  fs.writeFileSync(`../.simlog/tune-${L}.json`, JSON.stringify(log, null, 1))
  console.log('TUNE end', best.toFixed(1), JSON.stringify(cur))
  if (process.env.TUNE_WRITE) fs.writeFileSync('src/engine/ai-tuning.json', JSON.stringify(cur, null, 2) + '\n')
}, 36_000_000)
