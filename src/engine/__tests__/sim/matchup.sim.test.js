/**
 * 캐릭터 강도표 만들기 (AI_SIM=1 MATCHUP_WRITE=1 일 때 src/engine/ai-matchups.json 을 다시 쓴다).
 * 중급 오토마끼리 여러 판을 두고, 캐릭터마다 "그 역할의 평균 승률보다 얼마나 더 이겼나"를 잰다.
 * 판 수가 적은 캐릭터는 0 쪽으로 당긴다 (k 판만큼 평균을 섞음). 값은 승률 차이(0.1 = 10%p).
 *   MATCHUP_GAMES=판 수(자리 수마다), MATCHUP_OFF=시드 묶음 (여러 프로세스로 나눠 돌린 뒤 MATCHUP_MERGE 로 합침)
 */
import fs from 'node:fs'
import { it } from 'vitest'
import { kitOf, playLv, seedsOf } from './lvlib.js'
import { teamOf } from '../../ai-principles.js'

const OUT = 'src/engine/ai-matchups.json'

it.skipIf(!process.env.AI_SIM)('matchups', () => {
  const dir = process.env.AI_SIM_OUT ?? '../.simlog'
  if (process.env.MATCHUP_MERGE) {
    const parts = fs.readdirSync(dir).filter((f) => f.startsWith('matchup_part_')).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')))
    const tally = {}
    const roleTally = {}
    for (const p of parts) {
      for (const [id, r] of Object.entries(p.tally)) for (const [role, [w, g]] of Object.entries(r)) {
        tally[id] ??= {}
        const t = (tally[id][role] ??= [0, 0])
        t[0] += w
        t[1] += g
      }
      for (const [role, [w, g]] of Object.entries(p.roleTally)) {
        const t = (roleTally[role] ??= [0, 0])
        t[0] += w
        t[1] += g
      }
    }
    const k = 40
    const base = Object.fromEntries(Object.entries(roleTally).map(([r, [w, g]]) => [r, w / g]))
    const chars = {}
    for (const [id, r] of Object.entries(tally)) {
      let sw = 0
      let sg = 0
      const out = {}
      for (const [role, [w, g]] of Object.entries(r)) {
        out[role] = +((w - g * base[role]) / (g + k)).toFixed(3)
        sw += w - g * base[role]
        sg += g
      }
      chars[id] = { all: +(sw / (sg + k)).toFixed(3), ...out, games: sg }
    }
    const games = Object.values(roleTally).reduce((a, [, g]) => a + g, 0)
    const data = { note: '시뮬레이션(matchup.sim.test.js)으로 만든 캐릭터 강도: 그 역할 평균 승률과의 차이', seats: games, base, chars }
    if (process.env.MATCHUP_WRITE) fs.writeFileSync(OUT, JSON.stringify(data, null, 1) + '\n')
    const top = Object.entries(chars).sort((a, b) => b[1].all - a[1].all)
    console.log('MATCHUP', games, 'seats; top', top.slice(0, 6).map(([id, v]) => `${id} ${v.all}`).join(', '), '| bottom', top.slice(-6).map(([id, v]) => `${id} ${v.all}`).join(', '))
    return
  }
  const kit = kitOf(process.env.LV_EXP ? process.env.LV_EXP.split(',') : [])
  const games = Number(process.env.MATCHUP_GAMES ?? 50)
  const off = Number(process.env.MATCHUP_OFF ?? 0)
  const tally = {}
  const roleTally = {}
  for (const n of [4, 5, 6, 7])
    for (const seed of seedsOf(games, 5_000_000 + off * 1_000_003 + n * 10_007)) {
      const { s, winner } = playLv(kit, n, seed, () => 'intermediate', { persona: 'mixed', pickFirst: true })
      for (const p of s.players) {
        const id = kit.db.copiesById.get(p.character)?.card
        const won = teamOf(p.role) === winner && (p.role !== 'renegade' || p.alive) ? 1 : 0
        tally[id] ??= {}
        const t = (tally[id][p.role] ??= [0, 0])
        t[0] += won
        t[1] += 1
        const rt = (roleTally[p.role] ??= [0, 0])
        rt[0] += won
        rt[1] += 1
      }
    }
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(`${dir}/matchup_part_${off}.json`, JSON.stringify({ tally, roleTally }))
}, 7_200_000)
