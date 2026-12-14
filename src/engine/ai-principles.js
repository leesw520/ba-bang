/**
 * 오토마의 행동 원리 · 카드 세기 · 몇 수 앞 읽기.
 *
 * 레벨마다 쓰는 능력 (ai.js 의 LEVELS)
 *   count  카드 세기   0 없음 / 1 남은 카드 비율 + 공개 정보로 손패 유추 / 2 + 알려진 카드 추적(잡화점·강탈)
 *   think  사고 수준   0 지금 행동만 / 1 다음 상대 차례까지의 위협 / 2 + 행동 결과를 직접 굴려 본다(몇 수 앞)
 *   deceive 기만       0 없음 / 1 다른 역할인 척하다가 결정적일 때 드러낸다
 *   matchup 상성       시뮬레이션으로 낸 캐릭터 강도(ai-matchups.json)로 위협·고르기를 고친다
 *
 * 행동 원리는 세 단계로 나눈다 (PRINCIPLES 표 — 어떤 원리가 어느 레벨부터 쓰이는지)
 *   공통 원리 : 모든 레벨. 효율 좋은 카드는 바로, 녹색 카드는 내려놓기, 아군은 치지 않기, 버려질 카드는 쓰기
 *   상황 원리 : 중급부터. 명중 확률, 방어 비축, 집중 공격, EX 타이밍, 결투 계산
 *   특수 원리 : 고급. 마무리 계산, 위기 관리, 기만과 드러내기, 몇 수 앞 읽기, 상성
 *
 * 숨은 정보는 보지 않는다: 남의 손패는 남은 카드 비율과 공개된 사건(막지 못함·잡화점·강탈)으로만 어림하고,
 * 몇 수 앞을 굴려 볼 때도 남의 손패와 덱을 보이지 않는 카드로 다시 나눠 놓고(결정화) 굴린다.
 * 난수를 쓰지 않는다 — 같은 상태면 늘 같은 판단.
 */
import { listActions, apply as applyAction } from './index.js'
import { cardOf, isShotCard, isDodgeCard, isTemporaryEquip, inRange, hasUnlimitedShots, isStealthed } from './helpers.js'
import TUNING from './ai-tuning.json'
import MATCHUPS from './ai-matchups.json'

export const TUNE = { ...TUNING }

export const PRINCIPLES = [
  { tier: '공통', id: 'efficient', name: '효율 좋은 카드는 바로 쓴다', from: 'beginner' },
  { tier: '공통', id: 'green', name: '녹색 카드는 내려놓는다', from: 'beginner' },
  { tier: '공통', id: 'ally', name: '아군으로 보이는 사람은 치지 않는다', from: 'beginner' },
  { tier: '공통', id: 'dump', name: '차례 끝에 버려질 카드는 쓴다', from: 'beginner' },
  { tier: '상황', id: 'hit', name: '명중 확률이 높은 표적을 친다 (카드 세기·손패 유추)', from: 'intermediate' },
  { tier: '상황', id: 'focus', name: '다친 적·위험한 캐릭터에 집중한다', from: 'intermediate' },
  { tier: '상황', id: 'guard', name: '다음 차례까지 맞을 위협이 크면 막을 카드를 남긴다', from: 'intermediate' },
  { tier: '상황', id: 'extime', name: 'EX는 결정적일 때나 AP가 넘칠 때 쓴다', from: 'intermediate' },
  { tier: '상황', id: 'duel', name: '결투는 이길 확률을 세고 건다', from: 'intermediate' },
  { tier: '특수', id: 'lethal', name: '이번 차례에 쓰러뜨릴 수 있으면 몰아친다', from: 'advanced' },
  { tier: '특수', id: 'crisis', name: '보안관이 위험하면 지키기를 먼저 한다', from: 'advanced' },
  { tier: '특수', id: 'deceive', name: '다른 역할인 척하다가 결정적일 때 드러낸다', from: 'advanced' },
  { tier: '특수', id: 'lookahead', name: '행동 결과와 다음 상대 차례를 굴려 보고 고른다', from: 'advanced' },
  { tier: '특수', id: 'matchup', name: '캐릭터 상성으로 누가 유리한지 따진다', from: 'advanced' },
]

export const teamOf = (role) => (role === 'guard' || role === 'leader' ? 'leader' : role)

// ── 카드 세기 ──

const cache = new WeakMap()
const SNAP = new WeakMap()

/** 로그를 읽어 쌓는 값 (사람마다 막지 못한 뒤 받은 카드 수, 알려진 카드). 줄마다 기억해 두고 이어서 더한다 */
function scan(s, me, level) {
  const log = s.log
  const n = log.length
  const key = `${me}:${level}`
  // fresh: null = 막지 못한 적 없음 (손패 전부 모름) / 수 = 그 뒤로 받은 카드 수
  const fresh0 = () => ({ fresh: s.players.map(() => null), known: s.players.map(() => []) })
  if (!n) return fresh0()
  const hit = SNAP.get(log[n - 1])?.[key]
  if (hit?.n === n) return hit.acc
  let k = n - 1
  let base = null
  for (; k >= 0; k--) {
    const c = SNAP.get(log[k])?.[key]
    if (c?.n === k + 1) {
      base = c.acc
      break
    }
  }
  const acc = base ? { fresh: base.fresh.slice(), known: base.known.map((x) => x.slice()) } : fresh0()
  for (let i = k + 1; i < n; i++) {
    const e = log[i]
    const j = e.player
    if (!Number.isInteger(j)) continue
    const add = (x, c) => {
      if (acc.fresh[x] != null) acc.fresh[x] += c
    }
    if (e.t === 'nohit' && /막을 카드가 없습니다/.test(e.msg ?? '')) acc.fresh[j] = 0
    else if (e.t === 'draw') add(j, e.count ?? 1)
    else if (e.t === 'steal') add(j, 1)
    else if (e.t === 'give' && Number.isInteger(e.target)) add(e.target, 1)
    if (level >= 2) {
      if (e.t === 'store_pick' && e.copyId) acc.known[j].push(e.copyId)
      if (e.t === 'steal' && j === me && e.seen) acc.known[j].push(e.seen)
    }
  }
  const m = SNAP.get(log[n - 1]) ?? {}
  m[key] = { n, acc }
  SNAP.set(log[n - 1], m)
  return acc
}

/**
 * 내가 아는 정보: 보이지 않는 카드의 구성 비율, 사람마다 "막지 못한 뒤 새로 받은 카드 수", 알려진 손패
 *   (막지 못한 적이 없으면 손패 전부가 빗나감!일 수 있다)
 */
export function knowledgeOf(db, s, me, level = 2) {
  const key = `${me}:${level}:${s.log.length}`
  let byState = cache.get(s)
  if (byState?.[key]) return byState[key]
  const visible = new Set([...s.players[me].hand, ...(s.discard ?? []), ...s.players.flatMap((p) => p.inPlay)])
  const unseen = [...(s.deck ?? []), ...s.players.flatMap((p) => (p.index === me ? [] : p.hand))].filter((c) => !visible.has(c))
  const n = unseen.length || 1
  const cnt = (pred) => unseen.filter((c) => pred(cardOf(db, c))).length
  const ratio = { dodge: cnt(isDodgeCard) / n, shot: cnt(isShotCard) / n }
  const acc = scan(s, me, level)
  const fresh = s.players.map((p, j) => (acc.fresh[j] == null ? p.hand.length : Math.min(p.hand.length, acc.fresh[j])))
  const known = s.players.map((p, j) => new Set(j === me ? [] : acc.known[j].filter((c) => !visible.has(c))))
  const out = { ratio, fresh, known, unseenN: unseen.length }
  if (!byState) cache.set(s, (byState = {}))
  byState[key] = out
  return out
}

/** t 앞에 놓여 지금 쓸 수 있는 녹색 빗나감! 수 */
function greenDodges(db, s, t) {
  return s.players[t].inPlay.filter((c) => {
    const card = cardOf(db, c)
    return isTemporaryEquip(card) && card.effects?.some((e) => e.kind === 'dodge') && (s.placed ?? {})[c] !== s.turn?.number
  }).length
}

/** t 가 뱅! 1장을 막지 못할 확률 (공개 정보만) */
export function pNoDodge(db, s, me, t, lv) {
  const q = s.players[t]
  if (q.inPlay.some((c) => cardOf(db, c)?.id === 'status-mark')) return 1
  if (greenDodges(db, s, t) > 0) return 0.08
  const K = knowledgeOf(db, s, me, lv.count)
  if ([...K.known[t]].some((c) => isDodgeCard(cardOf(db, c)))) return 0.1
  const cards = lv.count >= 1 ? K.fresh[t] : q.hand.length
  let p = (1 - K.ratio.dodge) ** cards
  const sh = cardOf(db, q.character)?.id?.replace(/^char-/, '')
  if (q.shield || sh === 'hoshino' || q.inPlay.some((c) => cardOf(db, c)?.id === 'eq-shield')) p *= 0.5
  if (sh === 'suzumi' && q.hand.length >= 2) p *= 0.5
  return p
}

/** j 의 손패에 있을 뱅! 수의 기댓값 */
export function expectedShots(db, s, me, j, lv) {
  const K = knowledgeOf(db, s, me, lv.count)
  const known = [...K.known[j]].filter((c) => isShotCard(cardOf(db, c))).length
  return known + Math.max(0, s.players[j].hand.length - K.known[j].size) * K.ratio.shot
}

/** 캐릭터 강도 (시뮬레이션 승률 기반, 평균 0) */
export function charStrength(db, copyId, role = null) {
  const id = cardOf(db, copyId)?.id
  const m = MATCHUPS.chars?.[id]
  if (!m) return 0
  return role && m[role] != null ? m[role] : m.all ?? 0
}

/**
 * 위협: 내 다음 차례 전까지 i 가 잃을 생명력의 기댓값.
 *   차례가 오는 사람마다 (i 를 적으로 볼 가능성) × (사정거리) × (쏠 뱅! 수) × (못 막을 확률)
 */
export function threatTo(db, s, me, i, rel, lv) {
  const n = s.players.length
  const ctx = { s, db }
  let dmg = 0
  const start = s.turn?.player ?? me
  for (let k = 1; k < n; k++) {
    const j = (start + k) % n
    if (j === me) break
    const q = s.players[j]
    if (!q.alive || j === i) continue
    if (isStealthed(ctx, i)) continue
    if (!inRange(ctx, j, i)) continue
    // j 가 i 를 칠 가능성: 내가 보기에 i 와 j 가 적이면 크다 (i 가 나면 rel[j], 아니면 대충 반반)
    const hostile = i === me ? Math.max(0.15, Math.min(0.9, 0.35 + (rel[j] ?? 0) * 0.2)) : 0.3
    const shots = Math.min(hasUnlimitedShots(ctx, j) ? 3 : 1, expectedShots(db, s, me, j, lv) + 0.3)
    const miss = i === me ? myNoDodge(db, s, me, shots) : pNoDodge(db, s, me, i, lv)
    dmg += hostile * shots * miss
  }
  return dmg
}

/** 내 손패로 shots 발을 막지 못할 비율 (내 손은 안다) */
function myNoDodge(db, s, me, shots) {
  const p = s.players[me]
  const dodges = p.hand.filter((c) => isDodgeCard(cardOf(db, c))).length + greenDodges(db, s, me)
  if (p.inPlay.some((c) => cardOf(db, c)?.id === 'status-mark')) return 1
  return Math.max(0, Math.min(1, (shots - dodges) / Math.max(shots, 1)))
}

// ── 판의 가치 (내 편 기준) ──

export function evaluate(db, s, me, rel) {
  const my = s.players[me]
  const team = teamOf(my.role)
  if (s.winner) {
    const w = s.winner.team ?? s.winner
    return w === team && (team !== 'renegade' || my.alive) ? 400 : -400
  }
  let v = 0
  for (const q of s.players) {
    if (q.index === me) continue
    const e = Math.max(-3, Math.min(3, rel[q.index] ?? 0))
    const leaderW = q.role === 'leader' ? 1.6 : 1
    const body = q.alive ? q.hp * 3 + q.hand.length * 0.7 + q.inPlay.length * 0.8 : -8
    v -= e * body * leaderW
  }
  if (!my.alive) return v - 120
  v += my.hp * (my.hp <= 1 ? 7 : my.hp <= 2 ? 5 : 3.5) + my.hand.length * 0.9 + my.inPlay.length * 0.8
  return v
}

// ── 몇 수 앞 ──

/** 정수 난수 (상태로 정해짐) */
function mulberry(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 남의 손패와 덱을 보이지 않는 카드로 다시 나눈다 (알려진 카드는 그대로) */
export function determinize(db, s, me, seed, lv) {
  const K = knowledgeOf(db, s, me, lv.count)
  const d = { ...s, players: s.players.map((p) => ({ ...p, hand: p.hand.slice() })), deck: (s.deck ?? []).slice() }
  const pool = [...d.deck]
  const keep = d.players.map((p) => (p.index === me ? p.hand : p.hand.filter((c) => K.known[p.index].has(c))))
  d.players.forEach((p, j) => {
    if (j !== me) pool.push(...p.hand.filter((c) => !keep[j].includes(c)))
  })
  const rnd = mulberry(seed)
  for (let k = pool.length - 1; k > 0; k--) {
    const r = Math.floor(rnd() * (k + 1))
    ;[pool[k], pool[r]] = [pool[r], pool[k]]
  }
  d.players.forEach((p, j) => {
    if (j === me) return
    const need = p.hand.length - keep[j].length
    p.hand = [...keep[j], ...pool.splice(0, need)]
  })
  d.deck = pool
  return d
}

/**
 * 행동 a 를 한 뒤, 대응이 다 끝나 다시 내 메인 페이즈가 될 때까지 굴린다 (남은 사람은 중급 판단으로 대응).
 * 결과 판의 가치 + 다음 상대 차례까지의 위협을 돌려준다.
 */
export function rollout(db, s, me, a, rel, lv, choose, T = TUNE) {
  let t
  try {
    t = applyAction(db, s, a)
  } catch {
    return null
  }
  // depth 'action': 내 행동의 결과(대응까지) / 'round': 내 차례를 마치고 상대들 차례를 거쳐 내 다음 차례까지
  const deep = T.lookDepth === 'round'
  let left = false
  for (let k = 0; k < (deep ? 400 : 24) && !t.winner; k++) {
    if (!deep && !t.pending.length && t.turn?.player === me && t.turn.phase === 'play') break
    if (!t.pending.length && t.turn?.player !== me) {
      if (!deep) break
      left = true
    }
    if (deep && left && !t.pending.length && t.turn?.player === me && t.turn.phase === 'play') break
    const acts = listActions(db, t)
    const actor = acts[0]?.player
    if (actor == null) break
    const b = choose(db, t, actor, acts, { level: T.rollLevel ?? 'intermediate', noLook: true })
    if (!b) break
    try {
      t = applyAction(db, t, b)
    } catch {
      break
    }
  }
  const mine = t.players[me]
  const danger = mine?.alive && !t.winner ? threatTo(db, t, me, me, rel, lv) : 0
  return evaluate(db, t, me, rel) - danger * T.dangerW * (deep ? 0.3 : 1) * (mine.hp <= 1 ? 2.2 : mine.hp <= 2 ? 1.5 : 1)
}

/**
 * 점수 상위 후보들을 굴려서 점수를 고친다. scored = [[action, score], ...]
 */
export function lookahead(db, s, me, scored, rel, lv, choose) {
  const T = lv.tune ? { ...TUNE, ...lv.tune } : TUNE
  const cands = scored
    .filter(([a, sc]) => sc > -2 && (a.type === 'PLAY' || a.type === 'EX' || a.type === 'ABILITY'))
    .sort((x, y) => y[1] - x[1])
    .slice(0, T.lookK)
  if (cands.length < 1) return scored
  const base = []
  const samples = T.lookS
  const out = new Map()
  for (let k = 0; k < samples; k++) {
    const d = determinize(db, s, me, (s.seed ?? 1) * 31 + s.log.length * 7 + k, lv)
    const v0 = T.lookDepth === 'round' ? null : evaluate(db, d, me, rel) - threatTo(db, d, me, me, rel, lv) * T.dangerW
    base.push(v0)
    // 깊게 읽을 때는 차례를 그냥 끝내는 것과 견준다 (같은 결정화 세계에서)
    const ref = v0 ?? rollout(db, d, me, scored.find(([a]) => a.type === 'END_TURN')?.[0] ?? cands[0][0], rel, lv, choose, T) ?? 0
    for (const [a] of cands) {
      const v = rollout(db, d, me, a, rel, lv, choose, T)
      if (v == null) continue
      out.set(a, (out.get(a) ?? 0) + (v - ref) / samples)
    }
  }
  return scored.map(([a, sc]) => (out.has(a) ? [a, sc + out.get(a) * T.lookW] : [a, sc]))
}
