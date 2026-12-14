/**
 * 오토마의 머리: 정체 추론 · 성향 · 플레이 평점.
 *
 * 정체 추론 — 공개된 행동만 본다.
 *   사람마다 단서 7가지(보안관 공격, 보안관을 친 사람 공격, 그 밖의 공격, 보안관 돕기, 장착 수, 조용히 보낸 차례, 무법자 막타)를 모으고,
 *   역할(부관·무법자·배신자)마다 단서 가중치를 곱해 점수 → 확률로 바꾼 뒤, 남은 역할 수에 맞게 맞춘다.
 *   가중치는 오토마 대전 기록으로 통계를 내어 정한다 (ai-weights.json, 시뮬레이션 calib.sim.test.js 로 다시 만들 수 있음).
 *   로그는 처음부터 다시 읽지 않고 새로 생긴 줄만 더한다 (게임마다 캐시).
 *
 * 성향 — 이름 없이 0~1 값 7개. 시드·자리로 정해지고(가운데 값이 많고 끝 값은 드묾), opts.traits 로 직접 줄 수 있다.
 *   initiative 선제   : 정체 모를 사람을 먼저 치는 정도
 *   reactivity 반응   : 단서 하나에 의심이 움직이는 크기, 나를 친 사람에게 갚는 정도
 *   dump       처분   : 차례 끝에 버려질 카드를 쓰는 정도 (높으면 남는 뱅!을 아무에게나, 낮으면 그냥 버리고 끝냄)
 *   buildup    빌드업 : 장착 카드를 먼저 까는 정도
 *   ex         EX     : EX 스킬을 쓰는 적극성
 *   bluff      위장   : 다른 역할인 척 (무법자가 부관인 척 다른 사람을 먼저 침)
 *   seat       자리   : 내 다음 차례 사람(곧 나를 칠 수 있는 사람)을 더 경계하는 정도
 *
 * 플레이 평점 — 게임이 끝난 뒤 진짜 역할로 각자의 기여를 센다 (이겼는지와 따로).
 */
import { cardOf, isShotCard } from './helpers.js'
import WEIGHTS from './ai-weights.json'

// ── 성향 ──
export const TRAIT_KEYS = ['initiative', 'reactivity', 'dump', 'buildup', 'ex', 'bluff', 'seat']
export const TRAIT_LABEL = { initiative: '선제', reactivity: '반응', dump: '처분', buildup: '빌드업', ex: 'EX', bluff: '위장', seat: '자리' }

function hash(...xs) {
  let h = 2166136261
  for (const x of xs) h = Math.imul(h ^ (x | 0), 16777619) >>> 0
  h ^= h >>> 13
  h = Math.imul(h, 0x5bd1e995) >>> 0
  return (h ^ (h >>> 15)) >>> 0
}
const unit = (...xs) => (hash(...xs) % 10007) / 10006

// ── 성향 패턴 ── 성향 값 7개의 묶음. 자리마다 ±0.1 흔들어 같은 패턴이라도 조금씩 다르게 둔다
export const PERSONAS = {
  balanced: { label: '균형형', initiative: 0.5, reactivity: 0.5, dump: 0.5, buildup: 0.5, ex: 0.5, bluff: 0.5, seat: 0.5 },
  aggressive: { label: '돌격형', initiative: 0.85, reactivity: 0.6, dump: 0.85, buildup: 0.3, ex: 0.8, bluff: 0.2, seat: 0.4 },
  cautious: { label: '신중형', initiative: 0.2, reactivity: 0.4, dump: 0.3, buildup: 0.85, ex: 0.4, bluff: 0.3, seat: 0.85 },
  schemer: { label: '책략형', initiative: 0.4, reactivity: 0.45, dump: 0.5, buildup: 0.55, ex: 0.6, bluff: 0.9, seat: 0.6 },
  avenger: { label: '복수형', initiative: 0.45, reactivity: 0.95, dump: 0.6, buildup: 0.4, ex: 0.65, bluff: 0.2, seat: 0.5 },
}
export const PERSONA_KEYS = Object.keys(PERSONAS)

/**
 * 그 자리의 성향 패턴 이름 (opts.personas[자리] → opts.persona).
 *   'mixed' : 자리마다 패턴 하나 · 'blend' : 자리마다 여러 패턴을 섞은 복합 성향 (그대로 'blend') · 없으면 null
 */
export function personaOf(s, i, opts = {}) {
  const key = opts.personas?.[i] ?? opts.persona
  if (key === 'mixed') return PERSONA_KEYS[hash(s.seed ?? 1, i, 41) % PERSONA_KEYS.length]
  if (key === 'blend') return 'blend'
  return PERSONAS[key] ? key : null
}

/**
 * 복합 성향: 패턴마다 섞는 비율 (합 1). 게임 시드·자리로 정해져 판마다·자리마다 다르다.
 * 비율을 제곱해 한두 패턴이 두드러지게 한다 (예: 돌격형 55% · 책략형 30% · 나머지 조금).
 */
export function blendOf(s, i) {
  const raw = PERSONA_KEYS.map((k, n) => unit(s.seed ?? 1, i, n, 71) ** 2 + 0.02)
  const sum = raw.reduce((x, y) => x + y, 0)
  return Object.fromEntries(PERSONA_KEYS.map((k, n) => [k, +(raw[n] / sum).toFixed(3)]))
}

/** 그 자리의 성향 (패턴이 없으면 두 값의 평균이라 가운데가 많다) */
export function traitsOf(s, i, opts = {}) {
  const given = opts.traits?.[i]
  const key = personaOf(s, i, opts)
  let persona = PERSONAS[key]
  if (key === 'blend') {
    const w = blendOf(s, i)
    persona = Object.fromEntries(TRAIT_KEYS.map((k) => [k, PERSONA_KEYS.reduce((x, p) => x + w[p] * PERSONAS[p][k], 0)]))
  }
  const out = {}
  TRAIT_KEYS.forEach((k, n) => {
    const r = persona
      ? Math.max(0, Math.min(1, persona[k] + (unit(s.seed ?? 1, i, n, 53) - 0.5) * 0.2))
      : (unit(s.seed ?? 1, i, n, 11) + unit(s.seed ?? 1, i, n, 29)) / 2
    out[k] = given?.[k] ?? +r.toFixed(2)
  })
  return out
}

// ── 단서 모으기 ──
const OFFENSIVE = new Set(['attack', 'attack_all', 'duel', 'steal', 'force_discard'])
const isHarmfulPlace = (card) => card?.equip?.placeOn === 'other_player' || card?.id === 'bond-mark'

/** 로그 한 줄 → [하는 사람, 받는 사람, 공격인지(1)·도움인지(-1)] 또는 null */
function deedOf(e, s, db) {
  const a = e.player
  const b = e.target
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) return null
  if (e.t === 'play') {
    const card = cardOf(db, e.copyId)
    const kinds = (card?.effects ?? []).map((x) => x.kind)
    if (card?.id === 'bond-drone-attack' || kinds.some((k) => OFFENSIVE.has(k)) || isShotCard(card)) return [a, b, 1]
    if (kinds.includes('heal')) return [a, b, -1]
    return null
  }
  if (e.t === 'ex') {
    // 대상이 있는 EX 는 대부분 공격. 나츠·하나코처럼 돕는 EX 는 회복 로그로 가린다
    return [a, b, 1]
  }
  if (e.t === 'place' && isHarmfulPlace(cardOf(db, e.copyId))) return [a, b, 1]
  return null
}

function freshEvidence(n) {
  return {
    cur: null,
    curOff: false,
    lastDeed: null,
    p: Array.from({ length: n }, () => ({ atkL: 0, atkAnti: 0, atkOther: 0, helpL: 0, turns: 0, offTurns: 0, lastHitO: 0, hitBy: {} })),
  }
}

function feed(ev, e, s, db) {
  const leader = s.players.find((p) => p.role === 'leader')?.index
  if (e.t === 'turn_start') {
    ev.cur = e.player
    ev.curOff = false
    ev.p[e.player].turns++
    return
  }
  if (e.t === 'heal' && ev.lastDeed && ev.lastDeed[2] === 1 && ev.lastDeed[1] === e.player) {
    // 방금 "공격"으로 센 EX 가 사실은 회복이었다 (나츠 등) → 되돌리고 도움으로
    const [a, b] = ev.lastDeed
    undoDeed(ev, a, b, leader)
    applyDeed(ev, a, b, -1, leader, s)
    ev.lastDeed = null
    return
  }
  if (e.t === 'eliminated' && Number.isInteger(e.killer) && e.killer !== e.player && s.players[e.player]?.role === 'outlaw') {
    ev.p[e.killer].lastHitO++
    return
  }
  const d = deedOf(e, s, db)
  if (!d) return
  applyDeed(ev, d[0], d[1], d[2], leader, s)
  ev.lastDeed = d
}

function applyDeed(ev, a, b, kind, leader) {
  const q = ev.p[a]
  if (kind < 0) {
    if (b === leader) q.helpL++
    return
  }
  ev.p[b].hitBy[a] = (ev.p[b].hitBy[a] ?? 0) + 1
  if (b === leader) q.atkL++
  else if (ev.p[b].atkL > 0) q.atkAnti++
  else q.atkOther++
  if (ev.cur === a && !ev.curOff) {
    ev.curOff = true
    q.offTurns++
  }
  q._last = b === leader ? 'atkL' : ev.p[b].atkL > 0 ? 'atkAnti' : 'atkOther'
}

function undoDeed(ev, a, b) {
  const q = ev.p[a]
  if (q._last) q[q._last] = Math.max(0, q[q._last] - 1)
  ev.p[b].hitBy[a] = Math.max(0, (ev.p[b].hitBy[a] ?? 1) - 1)
}

const SNAP = new WeakMap()
/** 공개 단서 (게임마다 캐시해서 새 로그 줄만 더한다) */
export function evidence(s, db) {
  // 로그 줄은 갈래(되돌려 보기·몇 수 앞 굴려 보기)끼리 같은 객체를 쓴다 → 줄마다 그때까지의 단서를 기억해 두고 이어서 더한다
  const log = s.log
  const n = log.length
  if (!n) return freshEvidence(s.players.length)
  const hit = SNAP.get(log[n - 1])
  if (hit?.n === n) return hit.ev
  let k = n - 1
  let base = null
  for (; k >= 0; k--) {
    const c = SNAP.get(log[k])
    if (c?.n === k + 1) {
      base = c
      break
    }
  }
  const ev = base ? structuredClone(base.ev) : freshEvidence(s.players.length)
  for (let i = k + 1; i < n; i++) feed(ev, log[i], s, db)
  SNAP.set(log[n - 1], { n, ev })
  return ev
}

const cap = (x, m) => Math.min(m, x)
const equipCount = (s, db, j) => s.players[j].inPlay.filter((c) => {
  const card = cardOf(db, c)
  return card?.type === 'equipment' && card.equip?.slot !== 'status' && card.equip?.placeOn !== 'other_player'
}).length

/** 단서 → 특징 값 (가중치를 곱할 7개) */
export const FEATURES = ['atkL', 'atkAnti', 'atkOther', 'helpL', 'equip', 'quiet', 'lastHitO']
export function featuresOf(s, db, ev, j) {
  const q = ev.p[j]
  const quiet = q.turns ? ((q.turns - q.offTurns) / q.turns) * Math.min(1, q.turns / 3) : 0
  return [cap(q.atkL, 3), cap(q.atkAnti, 3), cap(q.atkOther, 3), cap(q.helpL, 2), cap(equipCount(s, db, j), 4), quiet, cap(q.lastHitO, 2)]
}

export const HIDDEN = ['guard', 'outlaw', 'renegade']

/**
 * me 가 보는 정체 확률: { [j]: { guard, outlaw, renegade } } (공개된 사람은 그 역할 1)
 *   temp: 단서에 얼마나 민감한지 (성향 반응), infer: 0이면 단서를 보지 않음
 */
export function beliefs(s, db, me, { temp = 1, infer = 1, seen = true } = {}) {
  const ev = evidence(s, db)
  const total = { guard: 0, outlaw: 0, renegade: 0 }
  const revealed = { guard: 0, outlaw: 0, renegade: 0 }
  for (const p of s.players) {
    if (p.role in total) total[p.role]++
    if (p.role in total && p.roleRevealed) revealed[p.role]++
  }
  const myRole = s.players[me]?.role
  const unknown = s.players.filter((p) => p.alive && !p.roleRevealed && p.index !== me).map((p) => p.index)
  const left = Object.fromEntries(HIDDEN.map((h) => [h, Math.max(0, total[h] - revealed[h] - (myRole === h && !s.players[me].roleRevealed ? 1 : 0))]))
  // 죽은 사람은 공개되므로, 남은 수 = 정체 모를 산 사람 몫
  const P = {}
  for (const j of unknown) {
    const x = featuresOf(s, db, ev, j)
    const sc = {}
    for (const h of HIDDEN) {
      const w = WEIGHTS[h]
      let v = w.bias
      if (infer > 0) FEATURES.forEach((f, k) => (v += (w[f] ?? 0) * x[k] * temp))
      sc[h] = v
    }
    // 내가 강탈해서 본 뱅! — 공격을 준비하고 있었다
    if (seen && infer > 0)
      for (const e of s.log) if (e.t === 'steal' && e.player === me && e.target === j && e.seen != null && isShotCard(cardOf(db, e.seen))) sc.outlaw += 0.4
    const m = Math.max(...HIDDEN.map((h) => sc[h]))
    P[j] = Object.fromEntries(HIDDEN.map((h) => [h, left[h] > 0 ? Math.exp(sc[h] - m) : 0]))
  }
  // 남은 역할 수에 맞추기 (열 맞춤 → 행 맞춤, 3번)
  for (let it = 0; it < 3; it++) {
    for (const h of HIDDEN) {
      const sum = unknown.reduce((a, j) => a + P[j][h], 0)
      if (sum > 0) for (const j of unknown) P[j][h] *= left[h] / sum
    }
    for (const j of unknown) {
      const sum = HIDDEN.reduce((a, h) => a + P[j][h], 0) || 1
      for (const h of HIDDEN) P[j][h] /= sum
    }
  }
  for (const p of s.players) if (p.roleRevealed || p.index === me) P[p.index] = { guard: 0, outlaw: 0, renegade: 0, leader: 0, [p.role]: 1 }
  return { P, ev }
}

// ── 플레이 평점 ──
const SIDE = { leader: 'pro', guard: 'pro', outlaw: 'anti', renegade: 'ren' }

/** a 가 b 를 해치는 것이 a 진영에 얼마나 좋은지 (+1 적, -1 아군) */
function hostility(s, a, b, aliveCount) {
  const ra = s.players[a].role
  const rb = s.players[b].role
  if (SIDE[ra] === 'ren') {
    if (rb === 'leader') return aliveCount <= 2 ? 1 : 0
    return 1
  }
  if (SIDE[ra] === SIDE[rb]) return -1
  if (SIDE[ra] === 'anti' && rb === 'renegade') return 0.3
  if (SIDE[ra] === 'pro' && rb === 'renegade') return 0.7
  return 1
}

/**
 * 게임이 끝난 뒤 각자의 플레이 평점.
 *   점수 = 적에게 준 피해 + 적을 쓰러뜨림 + 아군 회복 + 생존 − 아군에게 준 피해 − 아군을 쓰러뜨림 − 버린 카드
 *   등급은 역할별 기준(오토마 대전 분포의 백분위)으로 S·A·B·C·D
 */
export function rateGame(db, s) {
  const n = s.players.length
  const pts = s.players.map(() => ({ dmg: 0, friendly: 0, kills: 0, teamKills: 0, heal: 0, wasted: 0, rounds: 0 }))
  const alive = new Set(s.players.map((p) => p.index))
  let turnPlayer = null
  let lastActor = null
  const deathRound = {}
  for (const e of s.log) {
    if (e.t === 'turn_start') turnPlayer = e.player
    if ((e.t === 'play' || e.t === 'ex') && Number.isInteger(e.player)) lastActor = e
    if (e.t === 'damage' && Number.isInteger(e.source) && e.source !== e.player) {
      const h = hostility(s, e.source, e.player, alive.size)
      if (h > 0) pts[e.source].dmg += e.amount * h
      else if (h < 0) pts[e.source].friendly += e.amount
    }
    if (e.t === 'heal' && lastActor && lastActor.target === e.player && lastActor.player !== e.player && turnPlayer === lastActor.player) {
      if (hostility(s, lastActor.player, e.player, alive.size) < 0) pts[lastActor.player].heal += 1
    }
    if (e.t === 'eliminated') {
      alive.delete(e.player)
      deathRound[e.player] = e.round
      if (Number.isInteger(e.killer) && e.killer !== e.player) {
        const h = hostility(s, e.killer, e.player, alive.size + 1)
        if (h > 0) pts[e.killer].kills += 1
        else if (h < 0) pts[e.killer].teamKills += 1
      }
    }
    if (e.t === 'discard' && e.player === turnPlayer && /손패 \d+장을 버립니다/.test(e.msg)) pts[e.player].wasted += e.copyIds?.length ?? 0
  }
  const R = Math.max(1, s.round ?? 1)
  const winners = new Set(s.winner?.players ?? [])
  return s.players.map((p, i) => {
    const q = pts[i]
    q.rounds = deathRound[i] ?? R
    const survive = (q.rounds / R) * (p.role === 'renegade' ? 6 : p.role === 'leader' ? 5 : 3)
    const score = q.dmg * 1.5 + q.kills * 3 + q.heal * 1.5 + survive - q.friendly * 2 - q.teamKills * 4 - q.wasted * 0.3
    const per = score / Math.sqrt(R) // 긴 판일수록 점수가 쌓이므로 조금 누른다
    return { player: i, role: p.role, won: winners.has(i), score: +per.toFixed(2), grade: gradeOf(p.role, per, n), parts: q }
  })
}

/** 역할별 등급 기준 (오토마 대전 분포의 90·70·40·15 백분위) */
export function gradeOf(role, per) {
  const t = WEIGHTS.grade?.[role] ?? [6, 4.5, 3, 2]
  return per >= t[0] ? 'S' : per >= t[1] ? 'A' : per >= t[2] ? 'B' : per >= t[3] ? 'C' : 'D'
}
