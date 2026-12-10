/**
 * 정체 추론 가중치·평점 등급 기준을 오토마 대전 통계로 다시 잡는다 (AI_SIM=1 일 때만).
 *   1) 새 머리 오토마끼리 여러 판을 두며, 차례가 시작할 때마다 정체 모를 사람의 단서 특징과 진짜 역할을 모은다
 *   2) 다항 로지스틱 회귀(부관·무법자·배신자)로 단서 가중치를 맞춘다
 *   3) 끝난 판마다 플레이 평점을 내어, 역할별 90·70·40·15 백분위를 등급 기준으로 삼는다
 *   결과는 src/engine/ai-weights.json 에 쓴다 (AI_SIM_WRITE=1 일 때)
 */
import fs from 'node:fs'
import { it } from 'vitest'
import { chooseAction, aiPickCharacter } from '../../ai.js'
import { evidence, featuresOf, FEATURES, HIDDEN, rateGame } from '../../ai-mind.js'
import { engine, db, deck } from '../helpers.js'

const LV = ['intermediate', 'role', 'advanced', 'tactician']

function play(seed, n, samples, ratings) {
  const c = engine.characterCandidates({ deck, playerCount: n, seed })
  const lv = (i) => LV[(seed + i) % LV.length]
  const picks = Object.fromEntries(c.candidates.map((l, i) => [i, aiPickCharacter(db, c.roles[i], l, seed, i, lv(i))]))
  let s = engine.newGame({ deck, playerCount: n, seed, picks })
  const opts = { levels: Object.fromEntries(s.players.map((p, i) => [i, lv(i)])) }
  let seen = s.log.length
  for (let k = 0; k < 3000 && !s.winner; k++) {
    s = engine.apply(s, chooseAction(db, s, engine.actorOf(s), undefined, opts))
    const fresh = s.log.slice(seen).some((e) => e.t === 'turn_start')
    seen = s.log.length
    if (!fresh) continue
    const ev = evidence(s, db)
    for (const p of s.players) if (p.alive && !p.roleRevealed) samples.push([featuresOf(s, db, ev, p.index), HIDDEN.indexOf(p.role)])
  }
  if (s.winner) ratings.push(...rateGame(db, s))
}

function fit(samples, iters = 400, lr = 0.3, l2 = 0.01) {
  const F = FEATURES.length
  const W = HIDDEN.map(() => new Array(F + 1).fill(0))
  for (let it = 0; it < iters; it++) {
    const G = HIDDEN.map(() => new Array(F + 1).fill(0))
    for (const [x, y] of samples) {
      const z = W.map((w) => w[F] + x.reduce((a, xi, k) => a + w[k] * xi, 0))
      const m = Math.max(...z)
      const e = z.map((v) => Math.exp(v - m))
      const sum = e.reduce((a, b) => a + b, 0)
      for (let h = 0; h < HIDDEN.length; h++) {
        const g = e[h] / sum - (y === h ? 1 : 0)
        for (let k = 0; k < F; k++) G[h][k] += g * x[k]
        G[h][F] += g
      }
    }
    for (let h = 0; h < HIDDEN.length; h++) for (let k = 0; k <= F; k++) W[h][k] -= lr * (G[h][k] / samples.length + (k < F ? l2 * W[h][k] : 0))
  }
  return W
}

const pct = (xs, q) => {
  const a = [...xs].sort((x, y) => x - y)
  return +a[Math.min(a.length - 1, Math.floor(q * a.length))].toFixed(2)
}

it.skipIf(!process.env.AI_SIM)('calib', () => {
  const games = Number(process.env.AI_SIM_GAMES ?? 200)
  const samples = []
  const ratings = []
  const t0 = Date.now()
  for (let k = 0; k < games; k++) play(9000 + k * 104729, 4 + (k % 4), samples, ratings)
  const ms = Date.now() - t0
  // 표본 수를 역할별로 맞춘다 (배신자 표본이 적어 묻히지 않게)
  const W = fit(samples)
  const out = {}
  HIDDEN.forEach((h, i) => {
    out[h] = { bias: +W[i][FEATURES.length].toFixed(2) }
    FEATURES.forEach((f, k) => (out[h][f] = +W[i][k].toFixed(2)))
  })
  // 정확도: 가장 높은 확률의 역할이 맞은 비율 (역할 수 맞추기 전)
  let hit = 0
  for (const [x, y] of samples) {
    const z = W.map((w) => w[FEATURES.length] + x.reduce((a, xi, k) => a + w[k] * xi, 0))
    if (z.indexOf(Math.max(...z)) === y) hit++
  }
  const base = Math.max(...HIDDEN.map((_, h) => samples.filter(([, y]) => y === h).length)) / samples.length
  out.grade = {}
  for (const role of ['leader', 'guard', 'outlaw', 'renegade']) {
    const xs = ratings.filter((r) => r.role === role).map((r) => r.score)
    if (xs.length > 10) out.grade[role] = [pct(xs, 0.9), pct(xs, 0.7), pct(xs, 0.4), pct(xs, 0.15)]
  }
  console.log(JSON.stringify({ games, msPerGame: Math.round(ms / games), samples: samples.length, accuracy: +(hit / samples.length).toFixed(3), baseline: +base.toFixed(3) }))
  console.log(JSON.stringify(out))
  if (process.env.AI_SIM_WRITE) fs.writeFileSync('src/engine/ai-weights.json', JSON.stringify(out, null, 1) + '\n')
}, 3_600_000)
