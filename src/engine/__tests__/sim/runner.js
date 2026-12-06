/**
 * 오토마 전략 시뮬레이션 도구 (평소 테스트에서는 돌지 않음 — AI_SIM=1 일 때만).
 * 역할별로 성향(PROFILES)을 정해 AI끼리 여러 판을 두고, 진영별 승률을 잰다.
 * 같은 칸끼리는 같은 시드 목록을 써서(공통 난수) 성향 차이만 비교되게 한다.
 */
import fs from 'node:fs'
import { chooseAction, aiPickCharacter, PROFILE_KEYS } from '../../ai.js'
import { engine, db, deck } from '../helpers.js'

/**
 * 한 판: roleProfiles = { leader: 'balanced', outlaw: 'aggressive', ... } (없는 역할은 시드로 정해진 성향)
 *        roleLevels   = { default: 'intermediate', outlaw: 'advanced', ... } (전략 레벨)
 */
export function playOne(playerCount, seed, roleProfiles = {}, roleLevels = {}, maxSteps = 2500) {
  const c = engine.characterCandidates({ deck, playerCount, seed })
  const lvOf = (role) => roleLevels[role] ?? roleLevels.default ?? 'intermediate'
  const picks = Object.fromEntries(c.candidates.map((list, i) => [i, aiPickCharacter(db, c.roles[i], list, seed, i, lvOf(c.roles[i]))]))
  let s = engine.newGame({ deck, playerCount, seed, picks })
  const profiles = s.players.map((p) => roleProfiles[p.role])
  const opts = {
    profiles: Object.fromEntries(profiles.map((v, i) => [i, v]).filter(([, v]) => v)),
    levels: Object.fromEntries(s.players.map((p, i) => [i, lvOf(p.role)])),
  }
  let steps = 0
  for (; steps < maxSteps && !s.winner; steps++) {
    const actor = engine.actorOf(s)
    s = engine.apply(s, chooseAction(db, s, actor, undefined, opts))
  }
  const firstLeaderHit = s.log.find((e) => (e.t === 'play' || e.t === 'ex') && s.players[e.target]?.role === 'leader')
  return {
    winner: s.winner?.team ?? s.winner ?? 'none',
    rounds: s.round,
    firstLeaderHitRound: firstLeaderHit?.round ?? null,
    renegadeAliveAtEnd: s.players.some((p) => p.role === 'renegade' && p.alive),
    penalty: s.log.some((e) => e.t === 'penalty'),
    lifesavers: s.log.filter((e) => e.t === 'lifesaver').length,
  }
}

/** 칸 하나 (같은 설정으로 n판) */
export function runCell(name, playerCount, roleProfiles, seeds, roleLevels = {}) {
  const res = seeds.map((seed) => playOne(playerCount, seed, roleProfiles, roleLevels))
  const wins = {}
  for (const r of res) wins[r.winner] = (wins[r.winner] ?? 0) + 1
  const avg = (f) => {
    const xs = res.map(f).filter((x) => x != null)
    return xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : null
  }
  return {
    name,
    playerCount,
    roleProfiles,
    roleLevels,
    games: res.length,
    wins,
    avgRounds: avg((r) => r.rounds),
    avgFirstLeaderHit: avg((r) => r.firstLeaderHitRound),
    penaltyRate: avg((r) => (r.penalty ? 1 : 0)),
    avgLifesavers: avg((r) => r.lifesavers),
  }
}

export const seedsFor = (n, offset = 0) => Array.from({ length: n }, (_, k) => 1000 + offset + k * 7919)

/** 결과를 파일로 (보고서 작성용) */
export function save(file, cells) {
  const dir = process.env.AI_SIM_OUT ?? 'sim-out'
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(`${dir}/${file}.json`, JSON.stringify(cells, null, 1))
}

export { PROFILE_KEYS }
