/**
 * 레벨 비교 도구 (AI_SIM=1 시뮬레이션에서만 씀).
 * 한 역할만 레벨 A로, 나머지는 레벨 B로 두고 그 역할 진영의 승률이 B만 있을 때보다 얼마나 오르는지 잰다.
 * 같은 칸끼리는 같은 시드를 써서(공통 난수) 레벨 차이만 비교되게 한다.
 */
import { chooseAction, aiPickCharacter } from '../../ai.js'
import { testKit } from '../helpers.js'

const kits = {}
export const kitOf = (exp = []) => (kits[exp.join(',')] ??= testKit('base-deck', exp))

const TEAM = { leader: 'leader', guard: 'leader', outlaw: 'outlaw', renegade: 'renegade' }

/** 한 판. levelOfRole(role) → 레벨 이름, extra = chooseAction 에 더 줄 opts */
export function playLv(kit, n, seed, levelOfRole, extra = {}, maxSteps = 3000) {
  const { engine, db, deck } = kit
  const c = engine.characterCandidates({ deck, playerCount: n, seed })
  // pickFirst: 후보 첫 번째 (캐릭터 강도를 고르기 버릇 없이 잴 때)
  const picks = Object.fromEntries(c.candidates.map((l, i) => [i, extra.pickFirst ? l[0] : aiPickCharacter(db, c.roles[i], l, seed, i, levelOfRole(c.roles[i]))]))
  let s = engine.newGame({ deck, playerCount: n, seed, picks })
  const opts = { ...extra, levels: Object.fromEntries(s.players.map((p, i) => [i, levelOfRole(p.role)])) }
  let steps = 0
  for (; steps < maxSteps && !s.winner; steps++) s = engine.apply(s, chooseAction(db, s, engine.actorOf(s), undefined, opts))
  return { winner: s.winner?.team ?? 'none', rounds: s.round, s }
}

export const seedsOf = (k, off = 0) => Array.from({ length: k }, (_, i) => 31337 + off + i * 7919)

/**
 * A 를 B 에 대해 역할별로 잰다: { role: { base, with, diff } } (승률 %)
 */
export function roleEdge(kit, A, B, ns = [4, 5, 6, 7], games = 40, extra = {}, off = 0, roles = ['leader', 'guard', 'outlaw', 'renegade']) {
  const out = {}
  const run = (lvOf) => {
    const w = { leader: 0, outlaw: 0, renegade: 0, none: 0 }
    let g = 0
    for (const n of ns)
      for (const seed of seedsOf(games, n * 100000 + off)) {
        const r = playLv(kit, n, seed, lvOf, extra)
        w[r.winner] = (w[r.winner] ?? 0) + 1
        g++
      }
    return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, +((v / g) * 100).toFixed(2)]))
  }
  const base = run(() => B)
  for (const role of roles) {
    const r = run((x) => (x === role ? A : B))
    out[role] = { base: base[TEAM[role]], with: r[TEAM[role]], diff: +(r[TEAM[role]] - base[TEAM[role]]).toFixed(1) }
  }
  return out
}
