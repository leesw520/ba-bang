/**
 * 컴퓨터 플레이어 (오토마).
 * 지금 가능한 행동(listActions)마다 점수를 매겨 가장 좋은 것을 고른다. 점수가 0 이하면 차례를 끝낸다.
 * 다른 사람의 손패·숨은 역할은 보지 않는다 — 공개된 정보(공개 역할, 역할 구성, 고른 캐릭터, 로그)와
 * 자기만 아는 정보(내 역할, 내가 강탈해서 본 카드)만 쓴다.
 *
 * - 역할 추측(leanings): 누가 누구를 공격·도왔는지, 고른 캐릭터, 강탈로 본 카드로 "보안관 편 / 반대편"을 조금씩 추측
 * - 역할별 전략(relations): 무법자는 눈치를 보다가 보안관을, 부관은 보안관 말고 의심스러운 사람을,
 *   보안관은 단서를 모으며(떠보기), 배신자는 줄타기(불리한 쪽을 돕고, 보안관과 1:1까지 버티기)
 * - 성향(PROFILES): 공격성·인내심·반격·변덕(점수 흔들림)·EX 적극성·비축
 * - 살림: 버려질 카드는 쓰는 쪽으로, 넘칠 AP는 EX 스킬로 (카드에는 AP 비용이 없음 — AP는 EX 전용, 차례마다 +1·생명력 1 잃을 때마다 +1)
 *
 * 난수를 쓰지 않는다 — 성향과 변덕은 시드·자리·상황으로 정해지는 값이라 같은 상태면 늘 같은 행동 (돌려보기·재현에 안전).
 */
import { listActions } from './index.js'
import { cardOf, distance, rangeOf, isShotCard, isDodgeCard, apGainOf, AP_MAX, inRange, isStealthed, hasCardInPlay } from './helpers.js'
import { asPlayed } from './effects/index.js'
import { traitsOf, beliefs } from './ai-mind.js'
export { PERSONAS, PERSONA_KEYS } from './ai-mind.js'
export { PRINCIPLES } from './ai-principles.js'
import { scrollCount } from './skills2.js'
import { isChar, SCROLL_MAX } from './helpers.js'
import { exInfoOf, abilityOf, momoiCopyOptions } from './skills.js'
import { endDiscardCount } from './turn.js'
import { TUNE as BASE_TUNE, pNoDodge, expectedShots, threatTo, charStrength, lookahead, teamOf } from './ai-principles.js'

// ── 성향 ──
//   aggro    : 정체 모를 사람을 공격하는 경향 (+면 공격적)
//   patience : 무법자가 보안관 공격을 미루는 라운드 / 배신자가 중립으로 지내는 라운드
//   retaliate: 나를 공격한 사람에게 갚는 정도
//   noise    : 변덕 (점수에 더하는 흔들림의 크기)
//   exEager  : EX 스킬을 쓰는 적극성
//   hoard    : 공격을 아끼고 카드를 비축하는 정도
//   probe    : 강탈 등으로 떠보는 정도
export const PROFILES = {
  balanced: { label: '균형형', aggro: 0, patience: 1, retaliate: 1.5, noise: 1, exEager: 1, hoard: 0.4, probe: 1 },
  aggressive: { label: '공격형', aggro: 0.6, patience: 0, retaliate: 2.2, noise: 1.3, exEager: 1.4, hoard: 0, probe: 0.5 },
  cautious: { label: '신중형', aggro: -0.4, patience: 2, retaliate: 1, noise: 0.6, exEager: 0.8, hoard: 0.9, probe: 1.6 },
  sneaky: { label: '잠복형', aggro: -0.2, patience: 3, retaliate: 0.6, noise: 0.8, exEager: 1.1, hoard: 1.3, probe: 0.8 },
}
export const PROFILE_KEYS = Object.keys(PROFILES)

// ── 전략 레벨 (난이도) ── 성향과 따로 정한다: 같은 공격형이라도 초급은 서툴고 고급은 노련하다.
//   infer  : 역할 추측 — 0 공개된 역할·반격만 / 1 행동·캐릭터 단서 / 2 + 카드 세기
//   tactics: 전술 — 0 눈앞의 좋은 카드부터 / 1 살림(버려질 카드·넘칠 AP)·떠보기 / 2 + 마무리·방어 비축·결투 계산
//   roleplay: 역할 운영 — 0 단순 공격 / 1 역할별 눈치 / 2 + 부관 엄호·보안관 오사 회피·배신자 위장
//   noise  : 실수 (성향의 변덕에 곱함)
//   rolebook : 역할 전문 — 역할마다 따로 짠 운영 (보안관 생존, 부관 엄호, 무법자 집중 공격, 배신자 줄타기)
//   charSense: 캐릭터 전술 — 내 능력·EX와 상대 캐릭터의 능력·EX까지 따져 표적·타이밍을 고른다
//   mind     : 새 머리 (ai-mind.js) — 부관·무법자·배신자 3갈래 정체 추론과 성향 값 7개로 판단
//   hidden   : 화면에 내지 않는 비교용 레벨 (예전 머리)
//   think    : 사고 수준 — 0 지금 행동만 / 1 다음 상대 차례까지의 위협 / 2 + 행동 결과를 굴려 본다 (ai-principles.js)
//   count    : 카드 세기 — 0 없음 / 1 남은 카드 비율 + 공개 정보로 손패 유추 / 2 + 알려진 카드 추적
//   deceive  : 기만 — 다른 역할인 척하다가 결정적일 때 드러낸다
//   matchup  : 상성 — 시뮬레이션으로 낸 캐릭터 강도로 위협·고르기를 고친다
export const LEVELS = {
  // 초급: 역할과 카드 쓰임은 알고, 눈앞의 효율로 둔다
  beginner: { label: '초급', infer: 1, tactics: 1, roleplay: 1, mind: true, noise: 1.2, think: 0, count: 0, temp: 1.5 },
  // 중급: 역할·캐릭터를 따지고, 카드를 세어 확률로 우선순위를 정하고, 다음 상대 차례의 위협까지 본다
  intermediate: { label: '중급', infer: 2, tactics: 2, roleplay: 2, rolebook: true, charSense: true, mind: true, bold: true, noise: 0.5, think: 1, count: 1, temp: 0.7, look: true, tune: { lookDepth: 'action', lookK: 3, lookS: 2, lookW: 2 } },
  // 고급: + 알려진 카드 추적, 기만, 상성, 행동 결과를 굴려 보는 몇 수 앞 읽기
  advanced: { label: '고급', infer: 2, tactics: 2, roleplay: 2, rolebook: true, charSense: true, mind: true, bold: true, noise: 0.2, think: 2, count: 2, temp: 0.35, deceive: 1, matchup: true, look: true, tune: { lookDepth: 'round', lookK: 3, lookS: 2, lookW: 1.5, rollLevel: 'beginner' } },
  // 비교용 (예전 레벨)
  old_beginner: { label: '초급 (예전)', infer: 0, tactics: 0, roleplay: 0, noise: 2.5, hidden: true },
  old_intermediate: { label: '중급 (예전)', infer: 1, tactics: 1, roleplay: 1, mind: true, noise: 1, hidden: true },
  old_role: { label: '중급 · 역할 전문 (예전)', infer: 1, tactics: 1, roleplay: 2, rolebook: true, mind: true, noise: 0.8, hidden: true },
  old_advanced: { label: '고급 (예전)', infer: 2, tactics: 2, roleplay: 2, mind: true, noise: 0.4, hidden: true },
  tactician: { label: '고급 · 캐릭터 전술 (예전)', infer: 2, tactics: 2, roleplay: 2, rolebook: true, charSense: true, mind: true, noise: 0.3, hidden: true },
}
export const LEVEL_KEYS = Object.keys(LEVELS).filter((k) => !LEVELS[k].hidden)
// 예전 설정 이름 (저장된 설정 호환)
const LEVEL_ALIAS = { role: 'intermediate' }

/** 그 자리의 전략 레벨 (지정이 없으면 중급) */
export function levelOf(i, opts = {}) {
  const raw = opts.levels?.[i] ?? opts.level ?? 'intermediate'
  const key = LEVEL_ALIAS[raw] ?? raw
  // opts.levelDefs: 시뮬레이션에서 레벨 값을 바꿔 보는 용도 ({ 이름: { ...LEVELS 값 } })
  const def = opts.levelDefs?.[key] ?? LEVELS[key] ?? LEVELS.intermediate
  return { key, think: 0, count: 0, ...def }
}

/** 정수 해시 (난수 대신) */
function hash(...xs) {
  let h = 2166136261
  for (const x of xs) {
    h ^= Math.imul((x | 0) + 0x9e3779b9, 16777619)
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995)
  }
  return (h ^ (h >>> 15)) >>> 0
}
const strHash = (str) => [...String(str)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)

/** 그 자리의 성향 (지정이 없으면 시드·자리로 정해짐) */
export function profileOf(s, i, opts = {}) {
  const key = opts.profiles?.[i] ?? opts.profile ?? PROFILE_KEYS[hash(s.seed ?? 1, i, 7) % PROFILE_KEYS.length]
  return { key, ...(PROFILES[key] ?? PROFILES.balanced) }
}

// ── 캐릭터와 역할의 궁합 (고르기·추측에 같이 씀): 0~2 ──
//   보안관·배신자: 오래 버티는 캐릭터 / 부관: 남을 지키는 캐릭터 / 무법자: 공격적인 캐릭터
const AFFINITY = {
  shiroko: { outlaw: 1.5, guard: 1 },
  nonomi: { outlaw: 2 },
  serika: { guard: 2, leader: 0.5 },
  hoshino: { leader: 2, renegade: 1.5, guard: 1 },
  aru: { outlaw: 1.5 },
  kayoko: { leader: 1, renegade: 1.5, outlaw: 0.5 },
  hina: { outlaw: 1.5, renegade: 1 },
  iori: { outlaw: 2 },
  haruna: { renegade: 1.5, leader: 1 },
  yuuka: { leader: 2, renegade: 1.5 },
  neru: { outlaw: 2, renegade: 0.5 },
  asuna: { renegade: 1, leader: 1 },
  maki: { outlaw: 1.5, guard: 0.5 },
  arisu: { outlaw: 1.5, renegade: 1 },
  mika: { outlaw: 1.5, renegade: 1.5, leader: 1 },
  hifumi: { guard: 2, leader: 1 },
  azusa: { guard: 1, renegade: 1 },
  kazusa: { outlaw: 1, guard: 0.5 },
  natsu: { guard: 2, leader: 1 },
  wakamo: { outlaw: 2 },
  mutsuki: { outlaw: 1.5, renegade: 0.5 },
  haruka: { leader: 1.5, renegade: 1.5, guard: 0.5 },
  junko: { outlaw: 1.5 },
  akane: { outlaw: 1, guard: 1 },
  midori: { guard: 1.5, outlaw: 0.5 },
  momoi: { outlaw: 1.5, guard: 0.5 },
  noa: { guard: 1.5, leader: 1 },
  koyuki: { renegade: 1.5, leader: 1 },
  hasumi: { outlaw: 2 },
  suzumi: { leader: 1.5, guard: 1, renegade: 1 },
  ui: { leader: 1.5, renegade: 2 },
  izuna: { renegade: 1.5, leader: 1 },
  shun: { outlaw: 1.5, guard: 0.5 },
  cherino: { outlaw: 1, renegade: 1 },
  miyu: { renegade: 1.5, outlaw: 1 },
}
const shortOf = (db, copyId) => cardOf(db, copyId)?.id?.replace(/^char-/, '') ?? ''
const affinityOf = (db, copyId, role) => AFFINITY[shortOf(db, copyId)]?.[role] ?? 0

/** 컴퓨터의 캐릭터 고르기: 역할과 궁합이 좋은 후보 (성향에 따라 가끔 다른 것) */
export function aiPickCharacter(db, role, candidates, seed = 1, seat = 0, level = 'intermediate') {
  let best = candidates[0]
  let bestScore = -Infinity
  // 초급은 역할 궁합을 모른다 (마음에 드는 캐릭터)
  const fit = level === 'beginner' ? 0 : LEVELS[level]?.rolebook ? 1.5 : 1
  for (const c of candidates) {
    const sc = affinityOf(db, c, role) * fit + (hash(seed, seat, strHash(c)) % 100) / 100 // 변덕 0~1
    if (sc > bestScore) {
      best = c
      bestScore = sc
    }
  }
  return best
}

// ── 역할 추측: 양수 = 보안관 반대편(무법자 쪽), 음수 = 보안관 편 ──
const OFFENSIVE = new Set(['attack', 'attack_all', 'duel', 'steal', 'force_discard'])
const isHarmfulPlace = (card) => card?.equip?.placeOn === 'other_player' || card?.id === 'bond-mark'

/** 공개된 행동을 (하는 사람, 받는 사람, 무게, 도움인지) 목록으로 */
function deeds(s, db) {
  const out = []
  for (const e of s.log) {
    const a = e.player
    const b = e.target
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) continue
    if (e.t === 'play') {
      const card = cardOf(db, e.copyId)
      const kinds = (card?.effects ?? []).map((x) => x.kind)
      if (card?.id === 'bond-drone-attack' || kinds.includes('attack') || kinds.includes('duel')) out.push([a, b, 1, false])
      else if (kinds.some((k) => OFFENSIVE.has(k))) out.push([a, b, 0.5, false])
    } else if (e.t === 'ex') {
      const helper = shortOf(db, s.players[a]?.character) === 'natsu'
      out.push([a, b, helper ? 0.8 : 1, helper])
    } else if (e.t === 'place' && isHarmfulPlace(cardOf(db, e.copyId))) out.push([a, b, 1, false])
  }
  return out
}

/**
 * me 가 보는 각 플레이어의 성향 추측. 공개된 역할은 ±10, 나머지는 0 근처에서 단서마다 조금씩 움직인다.
 *   - 고른 캐릭터: 공격적인 캐릭터면 반대편 쪽으로 약간, 지키는 캐릭터면 보안관 편 쪽으로 약간
 *   - 보안관(공개된 부관 포함)을 공격 → 반대편 / 반대편으로 보이는 사람을 공격 → 보안관 편 (도우면 반대로)
 *   - 정체 모를 사람을 공격 → 반대편 쪽으로 아주 약간 (먼저 판을 흔드는 쪽)
 *   - 내가 강탈해서 본 손패가 뱅!이면 → 반대편 쪽으로 약간 (공격을 준비하고 있었다)
 */
export function leanings(s, db, me = null, infer = 1) {
  const lean = {}
  const fixed = {}
  for (const p of s.players) {
    if (p.roleRevealed || p.index === me) {
      const pro = p.role === 'leader' || p.role === 'guard'
      fixed[p.index] = p.index === me && !p.roleRevealed ? (pro ? -10 : p.role === 'outlaw' ? 10 : 0) : pro ? -10 : 10
      lean[p.index] = fixed[p.index]
    } else {
      const c = p.character
      const prior = db ? (affinityOf(db, c, 'outlaw') - Math.max(affinityOf(db, c, 'guard'), affinityOf(db, c, 'leader') * 0.5)) * 0.1 : 0
      lean[p.index] = prior
    }
  }
  if (!db || infer <= 0) return infer <= 0 ? Object.fromEntries(Object.keys(lean).map((k) => [k, fixed[k] ?? 0])) : lean
  const leaderIdx = s.players.find((p) => p.role === 'leader')?.index
  const hitLeader = {}
  for (const [a, b, w, help] of deeds(s, db)) {
    if (b === leaderIdx && !help) hitLeader[a] = true
    if (fixed[a] != null) continue
    const lb = lean[b]
    let d
    if (lb <= -5) d = 3
    else if (lb > 0.5) d = -1.5
    else if (lb < -0.5) d = 1.5
    else d = 0.3
    lean[a] += (help ? -d : d) * w
  }
  if (me != null)
    for (const e of s.log)
      if (e.t === 'steal' && e.player === me && e.seen != null && fixed[e.target] == null && isShotCard(cardOf(db, e.seen))) lean[e.target] += infer >= 2 ? 0.8 : 0.4
  // 고급: 오래도록 보안관을 한 번도 치지 않은 사람은 보안관 편일 가능성이 조금 더 높다 (무법자는 언젠가 친다)
  if (infer >= 2 && (s.round ?? 1) >= 3)
    for (const p of s.players)
      if (p.alive && fixed[p.index] == null && !hitLeader[p.index]) lean[p.index] -= Math.min(1, ((s.round ?? 1) - 2) * 0.25)
  return lean
}

/** 진영 세력: 살아 있는 사람 수와 생명력 (역할 구성은 모두 알고, 쓰러진 사람 역할은 공개되므로 수는 계산 가능) */
function sides(s) {
  const alive = s.players.filter((p) => p.alive)
  const hpOf = (r) => alive.filter((p) => r.includes(p.role)).reduce((n, p) => n + p.hp + 1, 0)
  return {
    pro: hpOf(['leader', 'guard']),
    anti: hpOf(['outlaw']),
    outlaws: alive.filter((p) => p.role === 'outlaw').length,
    guards: alive.filter((p) => p.role === 'guard').length,
    renegades: alive.filter((p) => p.role === 'renegade').length,
  }
}

/** me 가 본 관계: 양수 = 공격할 적, 음수 = 아군(공격하지 않음) */
export function relations(s, me, db = null, profile = PROFILES.balanced, level = LEVELS.old_intermediate) {
  const lean = leanings(s, db, me, level.infer)
  const myRole = s.players[me].role
  const alive = s.players.filter((p) => p.alive && p.index !== me)
  const leader = s.players.find((p) => p.role === 'leader')
  const round = s.round ?? 1
  const hits = {}
  const leaderHitBy = {}
  const leaderHit = { n: 0 }
  for (const e of s.log)
    if ((e.t === 'play' || e.t === 'ex') && Number.isInteger(e.target) && e.player !== e.target) {
      if (e.target === me) hits[e.player] = (hits[e.player] ?? 0) + 1
      if (e.target === leader?.index) {
        leaderHit.n++
        leaderHitBy[e.player] = (leaderHitBy[e.player] ?? 0) + 1
      }
    }
  const hitMe = (j) => hits[j] ?? 0
  const sd = sides(s)
  const unknown = alive.filter((p) => !p.roleRevealed)
  // 정체 모를 사람 중 적의 비율 (내 역할 기준)
  const enemyShare = (enemies) => (unknown.length ? Math.min(1, enemies / unknown.length) : 0)
  const out = {}
  for (const p of alive) {
    const j = p.index
    const role = p.roleRevealed ? p.role : null
    const L = lean[j]
    const ret = hitMe(j) * profile.retaliate
    let v
    if (level.roleplay <= 0) {
      // 초급: 눈치 없이 공개된 적과 나를 친 사람, 그 밖엔 손 닿는 아무나
      const plain = ret + 0.3 + profile.aggro * 0.5
      if (myRole === 'leader') v = role === 'guard' ? -10 : role ? 6 : plain
      else if (myRole === 'guard') v = role === 'leader' || role === 'guard' ? -10 : role ? 6 : plain
      else if (myRole === 'outlaw') v = role === 'leader' ? 10 : role === 'outlaw' ? -8 : role ? 6 : plain - 0.1
      else v = role === 'leader' || j === leader?.index ? (alive.length === 1 ? 10 : -3) : plain
      out[j] = v
      continue
    }
    if (myRole === 'leader') {
      // 처음엔 눈치, 단서가 쌓이면 의심스러운 사람부터. 시간이 지나면 조금씩 떠본다
      const share = enemyShare(sd.outlaws + sd.renegades)
      const bias = (round >= 3 ? 0.3 : -0.5) + profile.aggro * 0.5 + (share >= 0.8 ? 0.4 : 0)
      v = role === 'guard' ? -10 : role ? 6 : L * 2 + ret + bias
      // 고급: 부관으로 보이는 사람은 치지 않는다 (부관을 쓰러뜨리면 모든 카드를 잃는다)
      if (level.roleplay >= 2 && !role && L < -0.5) v = Math.min(v, -1.5)
    } else if (myRole === 'guard') {
      // 적이 분명하다 — 보안관 말고는 대부분 적. 다른 부관이 숨어 있을 수 있으니 의심이 쌓인 사람부터
      const share = enemyShare(sd.outlaws + sd.renegades)
      const bias = (share >= 0.75 ? 0.4 : -0.2) + profile.aggro * 0.5 + (round >= 2 ? 0.2 : 0)
      v = role === 'leader' || role === 'guard' ? -10 : role ? 6 : L * 2 + ret + bias
      // 고급: 보안관을 친 사람에게 갚아 준다 (보안관 대신 반격)
      if (level.roleplay >= 2 && !role) v += (leaderHitBy[j] ?? 0) * 1.2
    } else if (myRole === 'outlaw') {
      if (role === 'leader') {
        // 눈치를 보다가 공격: 인내심 라운드가 지났거나, 누가 먼저 보안관을 쳤거나, 보안관이 약해졌으면
        // 고급은 오래 기다리지 않는다 (시뮬레이션: 눈치를 오래 볼수록 보안관 편이 단서를 모아 무법자가 불리)
        const wait = level.roleplay >= 2 ? Math.floor(profile.patience / 2) : profile.patience
        const go = round > wait || leaderHit.n > 0 || p.hp <= 2
        v = go ? 10 : -0.5
        // 고급: 무법자끼리 몰아치기 — 보안관이 약해지면 다른 표적은 미룬다
        if (level.roleplay >= 2 && go && p.hp <= 2) v = 14
      } else if (role === 'guard') v = 6
      else if (role === 'outlaw') v = -8
      else v = -L * 2 + ret + profile.aggro * 0.5 - 0.5
    } else {
      // 배신자: 줄타기. 보안관은 1:1이 될 때까지 지키고, 불리한 쪽을 도와 양쪽이 깎이게 한다
      if (role === 'leader' || j === leader?.index) v = alive.length === 1 ? 10 : -3
      else if (sd.outlaws === 0) v = 1.5 + ret * 0.5 // 무법자가 없으면 보안관 편을 정리
      else {
        const neutral = round <= 1 + profile.patience
        const gap = sd.pro - sd.anti
        const hoard = profile.hoard
        if (neutral && Math.abs(gap) <= 6) v = -1 + ret * 0.4
        else if (gap < -2) v = L * 2 - hoard + ret * 0.4 // 무법자가 우세 → 반대편을 친다
        else if (gap > 4) v = (role === 'guard' ? 6 : -L * 2) - hoard + ret * 0.4 // 보안관 편이 우세 → 부관 쪽을 친다
        else v = -1 - hoard + ret * 0.4 // 팽팽하면 아낀다
        // 고급: 보안관이 위태로우면 보안관을 치는 사람을 막는다 (보안관이 먼저 쓰러지면 배신자는 진다)
        if (level.roleplay >= 2 && leader?.alive && leader.hp <= 2 && role !== 'guard') v = Math.max(v, (leaderHitBy[j] ?? 0) * 2 + ret * 0.4)
      }
    }
    out[j] = v
  }
  return out
}

// ── 새 머리: 확률로 본 정체 × 내 역할의 이해관계 ──
//   E[내 역할][그 사람의 역할]: +면 해치고 싶은 정도, −면 지키고 싶은 정도
const STAKE = {
  leader: { guard: -1.6, outlaw: 1, renegade: 0.7 },
  guard: { guard: -1.6, outlaw: 1, renegade: 0.6 },
  outlaw: { guard: 0.8, outlaw: -1.4, renegade: 0.3 },
  renegade: { guard: 0.5, outlaw: 0.5, renegade: 0 },
}

/** 새 머리의 관계: 양수 = 공격할 적, 음수 = 아군. 돌려주는 값에 확률(P)도 붙인다 */
export function relationsMind(s, me, db, tr, level = LEVELS.intermediate) {
  const temp = 0.6 + tr.reactivity * 0.8
  const { P, ev } = beliefs(s, db, me, { temp, infer: level.infer })
  const myRole = s.players[me].role
  const alive = s.players.filter((p) => p.alive && p.index !== me)
  const leader = s.players.find((p) => p.role === 'leader')
  const round = s.round ?? 1
  const sd = sides(s)
  const leaderHit = alive.reduce((n, p) => n + (ev.p[leader?.index]?.hitBy[p.index] ?? 0), 0)
  // 내 다음 차례 사람
  const order = s.players.filter((p) => p.alive).map((p) => p.index)
  const next = order[(order.indexOf(me) + 1) % order.length]
  const out = {}
  for (const p of alive) {
    const j = p.index
    const pj = P[j] ?? {}
    const known = p.roleRevealed
    const hitMe = ev.p[me]?.hitBy[j] ?? 0
    const ret = hitMe * (0.5 + tr.reactivity * 2)
    let v
    if (known && p.role === 'leader') {
      if (myRole === 'guard') v = -10
      else if (myRole === 'outlaw') {
        // 편이 드러났거나(누가 보안관을 쳤다) 보안관이 약해지면 바로 몰아친다. 선제가 낮으면 조금 기다린다
        const wait = Math.round((1 - tr.initiative) * 2)
        const go = round > wait || leaderHit > 0 || p.hp <= 2
        v = go ? (p.hp <= 2 && level.roleplay >= 2 ? 14 : 10) : -0.5
      } else {
        // 배신자: 보안관이 쓰러지면 진다 — 다른 사람이 남아 있으면 지키되, 생명력은 줄여 둔다
        if (alive.length === 1) v = 10
        else v = p.hp >= 4 ? 1 + ret * 0.3 : p.hp === 3 ? -0.5 : -4
      }
    } else if (known) {
      // 공개된 부관·무법자·배신자 (산 사람이 공개되는 경우는 드묾)
      const e = STAKE[myRole]?.[p.role] ?? 0
      v = e > 0 ? 6 : e < 0 ? -10 : 0
    } else {
      let e = 0
      for (const h of ['guard', 'outlaw', 'renegade']) {
        let w = STAKE[myRole]?.[h] ?? 0
        if (myRole === 'renegade') {
          // 불리한 쪽을 돕는다: 보안관 편이 우세하면 부관을, 무법자가 우세하면 무법자를
          const gap = sd.pro - sd.anti
          if (h === 'guard') w = gap > 2 ? 0.9 : 0.3
          if (h === 'outlaw') w = gap < -2 ? 0.9 : 0.4
          if (sd.outlaws === 0 && h === 'guard') w = 1
        }
        e += (pj[h] ?? 0) * w
      }
      v = e * 6
      // 선제: 역할마다 기본 자세가 다르다 (보안관은 먼저 나서지 않고, 부관은 먼저 쏜다)
      const stance = { leader: -1.2, guard: 0.6, outlaw: 0, renegade: -1.5 }[myRole] ?? 0
      v += (tr.initiative - 0.5) * 2.4 + stance
      // 위장: 무법자가 아직 보안관을 치기 전이면 부관인 척 다른 사람을 친다
      if (myRole === 'outlaw' && leaderHit === 0 && round <= 3) v += tr.bluff * 3 * (pj.outlaw < 0.6 ? 1 : 0)
      // 배신자: 정보를 주지 않는다 — 생명력 1인 무법자 막타(3장)만 노린다
      if (myRole === 'renegade' && p.hp <= 1 && pj.outlaw > 0.5) v += 3
      v += ret
    }
    // 고급 부관: 보안관을 친 사람에게 갚는다 / 고급 배신자: 위태로운 보안관을 치는 사람을 막는다
    const hitL = ev.p[leader?.index]?.hitBy[j] ?? 0
    if (!known && level.roleplay >= 2 && myRole === 'guard') v += hitL * 1.2
    if (!known && level.roleplay >= 2 && myRole === 'renegade' && leader?.alive && leader.hp <= 2) v = Math.max(v, hitL * 2)
    // 자리: 내 다음 차례 사람은 곧 나를 칠 수 있다 / 장착이 많이 깔린 적은 위협
    if (v > 0) {
      if (j === next) v += tr.seat * 1.5
      v += Math.min(4, p.inPlay.filter((c) => cardOf(db, c)?.type === 'equipment').length) * 0.3
    }
    out[j] = v
  }
  return { rel: out, P }
}

// ── 카드 가치 (버릴 카드·고를 카드) ──
/**
 * 홍화를 쓸지: 안 써도 되면 들고 있는다 (쓰면 피해 1, 들고 있으면 손패 한 칸만 내줌). 다만
 *   - 생명력이 가득이라 회복 카드가 놀고 있으면 먼저 써 두고 회복한다
 *   - 손패가 넘쳐 아까운 카드를 버려야 하고 생명력이 넉넉하면 써서 칸을 비운다
 *   - 홍화가 쌓였고 생명력이 넉넉하면 미리 털어 후환(해킹·손패 제한으로 버려지는 피해)을 없앤다
 */
function hongwhaPlayScore(db, s, me) {
  const p = s.players[me]
  if (p.hp <= 1) return -10
  const rest = p.hand.filter((c) => cardOf(db, c)?.id !== 'status-hongwha')
  const held = p.hand.length - rest.length
  const canHeal = rest.some((c) => (cardOf(db, c)?.effects ?? []).some((e) => e.kind === 'heal'))
  if (canHeal && p.hp >= p.maxHp) return 4
  if (p.hand.length > p.hp && p.hp >= 3 && rest.length && Math.min(...rest.map((c) => cardValue(db, s, me, c))) >= 5) return 1.5
  if (held >= 2 && p.hp >= 3 && p.hp >= p.maxHp - 1) return 1
  return -10
}

export function cardValue(db, s, me, copyId) {
  const card = cardOf(db, copyId)
  if (!card) return 0
  const p = s.players[me]
  // 홍화: 버리면 피해 1이라 손패 제한으로 버리지 않는다 (생명력 1이면 절대)
  if (card.id === 'status-hongwha') return p.hp <= 1 ? 50 : 7
  if (isDodgeCard(card)) return 6
  if (isShotCard(card)) return 5
  const kinds = (card.effects ?? []).map((e) => e.kind)
  if (kinds.includes('heal')) return p.hp < p.maxHp ? 8 : 5
  if (kinds.includes('draw')) return 6
  if (kinds.includes('attack_all')) return 5
  if (kinds.includes('steal')) return 5
  if (kinds.includes('force_discard') || kinds.includes('duel')) return 4
  if (card.equip?.slot === 'weapon') return 2 + card.equip.range
  if (card.id === 'eq-bomb') return 1
  if (card.equip) return 5
  return 3
}

const enemyOf = (rel, t) => rel[t] ?? 0

/** 그 캐릭터의 전용 무기 카드 id (결속 카드 중 owner 가 내 캐릭터인 무기) — 없으면 null */
function signatureWeaponOf(db, s, me) {
  const charId = cardOf(db, s.players[me].character)?.id
  for (const c of db.cardsById.values()) if (c.type === 'bond' && c.owner === charId && c.equip?.slot === 'weapon') return c.id
  return null
}

/**
 * 고급 카드 세기: 내가 볼 수 있는 카드(내 손패·버린 더미·앞에 놓인 카드)를 빼고 남은 카드 중 회피 비율로
 * t 가 뱅!을 막지 못할 확률을 어림한다. 덱 구성은 모두가 아는 정보.
 */
function hitChance(db, s, me, t) {
  const q = s.players[t]
  const visible = [...s.players[me].hand, ...(s.discard ?? []), ...s.players.flatMap((p) => p.inPlay)]
  const all = [...(s.deck ?? []), ...s.players.flatMap((p) => p.hand), ...visible.filter((c) => !s.players[me].hand.includes(c))]
  const dodge = (cs) => cs.filter((c) => isDodgeCard(cardOf(db, c))).length
  const unseenN = all.length - visible.length
  const unseenD = dodge(all) - dodge(visible)
  const r = unseenN > 0 ? Math.max(0, Math.min(1, unseenD / unseenN)) : 0.2
  if (q.inPlay.some((c) => cardOf(db, c)?.id === 'status-mark')) return 1
  let ph = (1 - r) ** q.hand.length
  const sh = shortOf(db, q.character)
  if (q.shield || sh === 'hoshino' || q.inPlay.some((c) => cardOf(db, c)?.id === 'eq-shield')) ph *= 0.5
  if (sh === 'suzumi' && q.hand.length >= 2) ph *= 0.5
  return ph
}

/** 행동 하나의 점수 */
function scoreAction(db, s, me, a, rel, lv = LEVELS.intermediate) {
  const ctx = { s, db }
  const p = s.players[me]
  const card = a.copyId ? (a.type === 'PLAY' && p.hand.includes(a.copyId) ? asPlayed(ctx, me, cardOf(db, a.copyId)) : cardOf(db, a.copyId)) : null
  const hpBonus = (t) => (s.players[t].hp <= 1 ? 4 : s.players[t].hp <= 2 ? 2 : 0)

  switch (a.type) {
    case 'ADVANCE':
      return 1
    case 'DRAW':
      if (a.from != null) return s.players[a.from].hand.length >= 2 && enemyOf(rel, a.from) > 0 ? 3 : 0.5
      return 1
    case 'END_TURN':
      return 0
    case 'RESPOND': {
      const top = s.pending.at(-1)
      if (top?.type === 'store') return cardValue(db, s, me, a.copyId)
      if (a.copyId == null) return 0
      if (top?.type === 'duel') {
        const other = top.challenger === me ? top.target : top.challenger
        return enemyOf(rel, other) >= 0 ? 10 : 1
      }
      return 10
    }
    case 'CHOOSE':
      return scoreChoice(db, s, me, a, rel, lv)
    case 'ABILITY':
      return scoreAbility(db, s, me, a, rel)
    case 'EX':
      return scoreEx(db, s, me, a, rel, lv)
    case 'PLAY':
      break
    default:
      return 0
  }

  if (!card) return 0
  if (card.id === 'status-hongwha') return hongwhaPlayScore(db, s, me)
  if (card.id === 'bond-drone-attack') return a.target != null ? enemyOf(rel, a.target) * 9 + hpBonus(a.target) : -1
  // 녹색(일시적) 장비: 놓는 것은 장비처럼, 앞에 놓인 것을 쓰는 것은 효과대로
  const usingInPlay = card.type === 'equipment' && card.equip?.slot === 'temporary' && p.inPlay.includes(a.copyId)
  if (card.type === 'equipment' && card.equip?.slot === 'temporary' && !usingInPlay) return 15
  if (card.type === 'equipment' && !usingInPlay) {
    const eq = card.equip
    if (eq.slot === 'weapon') {
      // 전용 무기(히나 디스트로이어·아리스 슈퍼노바)가 있거나 EX로 꺼낼 수 있으면 다른 무기는 들지 않는다 (어차피 바꿔 끼우면 버려짐)
      const sig = lv.tactics >= 1 ? signatureWeaponOf(db, s, me) : null
      if (sig && sig !== card.id && (p.inPlay.some((c) => cardOf(db, c)?.id === sig) || (s.bondPile ?? []).some((c) => cardOf(db, c)?.id === sig))) return -1
    }
    if (eq.slot === 'weapon') return eq.range > rangeOf(ctx, me) || (eq.unlimitedAttacks && p.hand.filter((c) => isShotCard(cardOf(db, c))).length >= 2) ? 20 + eq.range : -1
    if (eq.slot === 'status' && eq.placeOn === 'other_player') return a.target != null ? enemyOf(rel, a.target) * 8 : -1
    if (card.id === 'eq-bomb') return a.target == null ? -1 : a.target === me ? 1 : enemyOf(rel, a.target) * 6
    return card.id === 'eq-shield' ? 22 : 17
  }
  // 대가로 버리는 카드만큼 손해
  let score = a.cost != null ? -cardValue(db, s, me, a.cost) * 1.5 : 0
  for (const e of card.effects ?? []) {
    switch (e.kind) {
      case 'attack': {
        if (a.target == null) {
          // 디스트로이어: 사정거리 안 모두
          const ts = s.players.filter((q) => q.alive && q.index !== me && distance(ctx, me, q.index) <= rangeOf(ctx, me))
          score += ts.reduce((sum, q) => sum + enemyOf(rel, q.index), 0) * 9
        } else if (lv.tactics >= 2 && enemyOf(rel, a.target) > 0) {
          // 중급부터: 남은 카드 비율·공개 정보로 막을 확률을 어림 (예전 고급은 남은 비율만)
          // 고급: 막힐 확률을 따져 표적을 고르고, 쓰러뜨릴 수 있으면 마무리
          const ph = lv.count >= 1 ? pNoDodge(db, s, me, a.target, lv) : hitChance(db, s, me, a.target)
          const kill = s.players[a.target].hp <= 1
          score += enemyOf(rel, a.target) * 10 * (0.6 + 0.4 * ph) + hpBonus(a.target) * ph + (kill ? 6 * ph : 0)
        } else score += enemyOf(rel, a.target) * 10 + hpBonus(a.target)
        if (lv.charSense && enemyOf(rel, a.target) > 0) score += targetSense(db, s, me, a.target, { bang: true, card: true })
        break
      }
      case 'attack_all': {
        if (lv.tactics >= 2) {
          // 고급: 아군이 얼마나 확실한지까지 따진다
          const sum = s.players.filter((q) => q.alive && q.index !== me).reduce((acc, q) => acc + Math.max(-2, Math.min(2, enemyOf(rel, q.index))), 0)
          score += sum > 1 ? sum * 3.5 : -5
          break
        }
        const sum = s.players.filter((q) => q.alive && q.index !== me).reduce((acc, q) => acc + Math.sign(enemyOf(rel, q.index)), 0)
        score += sum > 0 ? sum * 7 : -5
        break
      }
      case 'heal':
        if (e.target === 'chosen_player' && a.target !== me) {
          const q = s.players[a.target]
          score += q.hp < q.maxHp && enemyOf(rel, a.target) < 0 ? 18 + (q.hp <= 1 ? 8 : 0) : -5
          break
        }
        if (e.target === 'all') {
          const net = s.players.filter((q) => q.alive && q.hp < q.maxHp).reduce((acc, q) => acc + (q.index === me ? 2 : -Math.sign(enemyOf(rel, q.index))), 0)
          score += net > 0 ? 10 + net * 4 : -5
        } else if (lv.tactics >= 2 && p.hp >= 2 && p.hand.length <= p.hp && s.players.filter((q) => q.alive).length > 2) {
          // 고급: 급하지 않으면 회복은 손에 쥐고 있다가 쓰러질 때 버티는 데 쓴다
          score += p.hp < p.maxHp ? 2 : -5
        } else score += p.hp < p.maxHp ? 30 + (p.maxHp - p.hp) * 5 : -5
        break
      case 'draw':
        score += 25
        break
      case 'steal':
      case 'force_discard': {
        if (a.target == null) return -1
        if (a.targetCard === 'hand') {
          score += enemyOf(rel, a.target) * 6 + 3
          break
        }
        // 상태 카드·감옥·표식처럼 그 플레이어에게 해로운 카드는 적에게서 치우면 손해, 아군에게서 치우면 이득
        const tc = cardOf(db, a.targetCard)
        const harmful = tc?.equip?.slot === 'status' || tc?.id === 'bond-mark' || tc?.id?.startsWith('status-')
        score += harmful ? -enemyOf(rel, a.target) * 6 + 2 : enemyOf(rel, a.target) * 6 + 6
        break
      }
      case 'duel': {
        if (a.target == null) return -1
        const bangs = p.hand.filter((c) => isShotCard(cardOf(db, c))).length
        // 초급은 뱅!이 없어도 결투를 건다 / 고급은 2장 이상이거나 상대 손패가 거의 없을 때만
        const ok = lv.tactics <= 0 ? true : lv.tactics >= 2 ? bangs >= 2 || (bangs >= 1 && s.players[a.target].hand.length <= 1) : bangs >= 1
        score += ok ? enemyOf(rel, a.target) * 7 + (lv.tactics >= 2 && s.players[a.target].hp <= 1 ? 4 : 0) : -2
        break
      }
      case 'general_store':
        score += 12
        break
      case 'force_discard_all': {
        const sum = s.players.filter((q) => q.alive && q.index !== me).reduce((acc, q) => acc + Math.sign(enemyOf(rel, q.index)), 0)
        score += sum > 0 ? sum * 6 : -5
        break
      }
      default:
        break
    }
  }
  return score
}

/** 적·아군 합계 (사정거리 안만 보려면 reach) */
function sideSum(s, me, rel, pred = () => true) {
  return s.players.filter((q) => q.alive && q.index !== me && pred(q.index)).reduce((acc, q) => acc + Math.sign(enemyOf(rel, q.index)), 0)
}

/**
 * 캐릭터 전술: 상대 캐릭터의 능력을 따져 그 표적을 공격하는 값을 고친다 (+면 더 좋은 표적)
 *   bang: 뱅! 공격인지 / card: 뱅! 카드인지
 */
function targetSense(db, s, me, t, { bang = true, card = false, amount = 1 } = {}) {
  const q = s.players[t]
  const sh = shortOf(db, q.character)
  const kill = q.hp <= amount
  let v = 0
  if (bang && q.inPlay.some((c) => cardOf(db, c)?.id === 'status-mark')) v += 3 // 표식: 반드시 명중
  if (sh === 'mika' && (q.invincible === s.turn?.number || q.exInvincible)) return -30 // 무적: 헛방
  if (bang && sh === 'kayoko' && !kill) v -= card ? 4 : 2 // 무서운 얼굴: 공포
  if (sh === 'neru' && !kill) v -= 1.5 // 분노를 키워 준다
  if (sh === 'junko' && kill) v -= 3 // 배고플 땐 말 걸지 마!: 75% 버팀
  if (sh === 'natsu' && kill && q.hand.length >= 2) v -= 3 // 디저트 타임
  if (sh === 'haruka' && !kill) v += 0.5 // 맞으면 숨는다 — 먼저 치는 편이 낫다
  if (sh === 'suzumi' && q.hand.length >= 2) v -= 1.5
  if (sh === 'hoshino' && bang) v -= 1 // 엄폐
  if (bang && q.hand.length === 0) v += 2 // 막을 카드가 없다
  if (kill) v += 2
  return v
}

/** 미도리 스케치로 따라 그릴 만한 능력 (값이 클수록) */
const SKETCH_VALUE = {
  nonomi: 6, yuuka: 5, serika: 4, koyuki: 4, mutsuki: 4, iori: 4, hasumi: 4, kayoko: 4, junko: 4, hina: 3, natsu: 3, mika: 3,
  hoshino: 3, haruka: 3, momoi: 3, akane: 2, azusa: 2, wakamo: 2, asuna: 2, aru: 2, ui: 2, miyu: 2, shiroko: 2, haruna: 2, kazusa: 1,
}

function scoreEx(db, s, me, a, rel, lv = LEVELS.intermediate) {
  const ctx = { s, db }
  const info = exInfoOf(ctx, me)
  if (!info) return -1
  const p = s.players[me]
  const name = info.block.name
  const t = a.target
  const top = s.pending.at(-1)
  const sense = !!lv.charSense
  const bangs = s_bangs(db, p)
  if (top) {
    // 대응 중 자유 타이밍: 유우카 Q.E.D (막을 카드가 없을 때)
    if (name === 'Q.E.D') return p.hand.some((c) => isDodgeCard(cardOf(db, c))) ? -1 : 9
    if (a.targetCard == null && t === me && p.hp <= 1) return 12
    return -1
  }
  if (info.target === 'anyOrSelf') {
    const friendly = t === me || enemyOf(rel, t) < 0
    if (!friendly) return -1
    if (a.targetCard != null) return 18
    // 고급 부관·배신자: 다친 보안관부터 살린다
    const leaderT = s.players[t].role === 'leader' && t !== me
    if (lv.roleplay >= 2 && leaderT && s.players[t].hp < s.players[t].maxHp) return 20
    return s.players[t].maxHp - s.players[t].hp >= 1 ? 14 : -1
  }
  const reach = (j) => inRange(ctx, me, j)
  if (info.target === 'none') {
    switch (name) {
      case 'Q.E.D':
        return info.cost >= 3 ? 6 + info.cost : sense ? -1 : 3
      case '재장전':
        return p.hand.length <= 2 ? 15 : -1
      case '직감':
        return p.hand.length <= 2 ? 8 : 3
      case '벌을 줄 시간이에요~♣':
      case '일망타진':
      case '페인트볼 마킹':
      case '스위트・파이어': {
        const sum = sideSum(s, me, rel)
        return sum > 0 ? 14 + sum * 5 : -1
      }
      case '펌프 패닝': {
        const foes = s.players.filter((q) => q.alive && q.index !== me && reach(q.index) && !isStealthed(ctx, q.index) && enemyOf(rel, q.index) > 0).length
        if (!foes || !bangs) return -1
        return sense ? (bangs >= 2 ? 10 + bangs * 6 : -1) : 8 + bangs * 5
      }
      case '드로잉 아트':
        return 12
      case '나쁜 아이는 어디 있나요?': {
        // 모두의 뱅! 1장을 걷어 낸다: 적이 많을수록, 내 생명력이 낮을수록
        const foes = s.players.filter((q) => q.alive && q.index !== me && enemyOf(rel, q.index) > 0 && q.hand.length).length
        return foes ? 8 + foes * 3 + (p.hp <= 2 ? 4 : 0) : -1
      }
      case '모방은 창작의 어머니': {
        // 비싼(=강한) EX를 베낄 수 있을수록. 공격 EX는 적이 있어야
        const opts = momoiCopyOptions(ctx, me)
        const best = Math.max(-1, ...opts.map((o) => o.info.cost * 3 + (o.info.block.kind === 'attack' ? (sideSum(s, me, rel) > 0 ? 3 : -4) : 1)))
        return best > 0 ? best : -1
      }
      case '뜻 밖의 변수':
        return sense ? (info.cost >= 3 ? 6 + info.cost * 3 : -1) : 4 + info.cost * 2
      case '사제 섬광탄': {
        const sum = sideSum(s, me, rel, (j) => reach(j) && !hasCardInPlay(ctx, j, 'status-confusion'))
        return sum > 0 ? 10 + sum * 6 : -1
      }
      case '고서 전문가':
        return 13
      case '홍화점복': {
        // 모두에게 홍화: 적이 많고 손패가 꽉 찬 상대가 많을수록
        const others = s.players.filter((q) => q.alive && q.index !== me)
        const full = others.filter((q) => enemyOf(rel, q.index) > 0 && q.hand.length >= q.hp).length
        return sideSum(s, me, rel) * 5 + full * 2 + 2
      }
      case '이즈나 인법첩!': {
        // 두루마리 장수: 0 은신 / 1 3장 뽑기 / 2 따끔따끔 / 3 회복 2 / 4 다른 모두 피해 1. 4장을 목표로 모으되 위급하면 쓴다
        const k = scrollCount(ctx, me)
        if (k === 0) return p.hp <= 2 ? 12 : -1
        if (k === 1) return p.hand.length <= 1 ? 11 : -1
        if (k === 2) return p.hp <= 1 ? 9 : -1
        if (k === 3) return p.hp <= p.maxHp - 2 ? 15 : p.hp <= 2 ? 12 : -1
        const sum = sideSum(s, me, rel)
        return sum > 0 ? 16 + sum * 6 : -1
      }
      case '저격 포인트 확보': {
        const hasWeapon = p.inPlay.some((c) => cardOf(db, c)?.equip?.slot === 'weapon')
        return (hasWeapon ? 9 : 15) + (p.hp <= 2 ? 4 : 0)
      }
      default:
        return 16 // 드론·페로로 인형·전용 무기 장착
    }
  }
  if (t == null) return -1
  const e = enemyOf(rel, t)
  const q = s.players[t]
  switch (name) {
    case '폭탄 선물': {
      const bombFree = [...s.discard, ...s.deck].some((c) => cardOf(db, c)?.id === 'eq-bomb')
      return bombFree && e > 0 ? e * 8 + q.hp : -1
    }
    case '우아하게, 제거합니다.': {
      // 적의 좋은 장비를 치우거나, 아군의 감옥·다이너마이트를 치운다
      const harm = q.inPlay.filter((c) => cardOf(db, c)?.equip?.slot === 'status' || cardOf(db, c)?.type === 'status').length
      const good = q.inPlay.length - harm
      if (e > 0) return good ? e * 9 + good : -1
      return harm ? 12 : -1
    }
    case '혁명!': {
      const gain = q.hand.length + q.inPlay.length - (p.hand.length + p.inPlay.length)
      if (sense && gain < 2) return -1
      return gain > 0 ? gain * 4 + (e > 0 ? e * 4 : -4) : -1
    }
    case '공복의 분노': {
      if (p.hp <= 1 && !sense) return -1
      if (sense && p.hp <= 1 && q.hp > 2) return -1
      return e * 12 + (q.hp <= 2 ? 6 : 0) + (sense ? targetSense(db, s, me, t, { amount: 2 }) : 0)
    }
    case '이즈나 인법첩!':
      return e * 12 + (q.hp <= 2 ? 3 : 0) + (q.hand.length ? 1 : 0)
    case '나쁜 아이는 어디 있나요?':
      return e * 10 + Math.min(q.hand.length, 4) + (sense ? (q.hand.length <= 1 ? -6 : 0) : 0)
    case '기록의 생명은 속도랍니다':
      return e * 10 + (q.hand.length ? 2 : 0)
    default:
      return e * 12 + (q.hp <= 2 ? 3 : 0) + (sense && e > 0 && info.block.kind === 'attack' ? targetSense(db, s, me, t, { amount: name === '아머 피어싱 샷' ? 2 : 1 }) : 0)
  }
}

function scoreAbility(db, s, me, a, rel) {
  const ctx = { s, db }
  const ab = abilityOf(ctx, me)
  if (!ab) return -1
  const p = s.players[me]
  if (ab.name === '디저트 타임') return p.hp < p.maxHp && p.hand.length >= 4 ? 12 : -1
  if (ab.name === '리틀 머신건') {
    const sum = s.players.filter((q) => q.alive && q.index !== me).reduce((acc, q) => acc + Math.sign(enemyOf(rel, q.index)), 0)
    return sum > 0 && p.hand.length >= 4 ? sum * 6 - 4 : -1
  }
  if (ab.name === '완전기억능력') {
    const card = p.lastAction ? db.cardsById.get(p.lastAction) : null
    const kinds = (card?.effects ?? []).map((e) => e.kind)
    let v = 0
    if (kinds.includes('draw')) v = 18
    else if (kinds.includes('heal')) v = p.hp < p.maxHp ? 16 : -2
    else if (kinds.includes('attack') || kinds.includes('duel')) v = s.players.some((q) => q.alive && q.index !== me && enemyOf(rel, q.index) > 0) ? 12 : -2
    else if (kinds.includes('attack_all') || kinds.includes('force_discard_all')) v = sideSum(s, me, rel) > 0 ? 12 : -2
    else if (kinds.length) v = 7
    const worst = Math.min(...p.hand.map((c) => cardValue(db, s, me, c)))
    return v - worst - (card?.cost ? 4 : 0)
  }

  if (ab.name === '숙청!') {
    const c = cardOf(db, a.targetCard)
    if (!c) return -1
    const weapons = p.inPlay.filter((x) => cardOf(db, x)?.equip?.slot === 'weapon')
    let keep = c.id === 'eq-shield' ? 10 : c.equip?.slot === 'weapon' ? (weapons.length === 1 ? 4 + c.equip.range : 1) : 6
    return 12 - keep - Math.max(0, p.hand.length - p.hp) * 2
  }
  return -1
}

/** 빛이여!: 빔!에 붙일 효과 고르기 (AP 1씩). 'fire' 보다 점수가 높은 효과만 붙인다 */
function beamPickScore(db, s, me, item, o, rel) {
  const t = item.target
  const q = s.players[t]
  const e = enemyOf(rel, t)
  const has = (k) => item.picked.includes(k)
  if (o === 'fire') return 0.5
  if (e <= 0) return -1
  switch (o) {
    case 'damage':
      return 8
    case 'nododge':
      return has('damage') && q.hand.length ? 4 : -1
    case 'nocover':
      return has('damage') && q.inPlay.some((c) => cardOf(db, c)?.equip?.check && cardOf(db, c)?.equip?.slot === 'gear') ? 3 : -1
    case 'discard':
      return q.hand.length ? 2 : -1
    case 'drain':
      return (q.ap ?? 0) > 0 ? 2.5 : -1
    default:
      return -1
  }
}

function scoreChoice(db, s, me, a, rel, lv = LEVELS.intermediate) {
  const item = s.pending.at(-1)
  const o = a.option
  switch (item.kind) {
    case 'taunt': {
      const atk = s.pending.find((x) => x.id === item.attackId)
      if (lv.roleplay <= 0) return o === 'yes' ? -1 : 0
      return o === 'yes' ? (atk && enemyOf(rel, atk.target) < 0 ? (lv.roleplay >= 2 && s.players[atk.target].role === 'leader' ? 8 : 5) : -1) : 0
    }
    case 'snipe':
    case 'aim': {
      // 적에게 쓴 뱅!이면 값이 낮은 카드로 쓴다
      if (o === 'no') return 0
      const atk = s.pending.find((x) => item.attackIds?.includes(x.id))
      if (!atk || enemyOf(rel, atk.target) <= 0) return -1
      return (item.kind === 'snipe' ? 7 : 6) - cardValue(db, s, me, o)
    }
    case 'yuuka_draw':
      return -cardValue(db, s, me, o)
    case 'yuuka_qed':
      // 가져오기: 가치가 보호막(약 4)보다 높은 카드만. 순서: 좋은 카드를 위로
      if (o === 'done') return 0
      return item.phase === 'take' ? cardValue(db, s, me, o) - 4 : cardValue(db, s, me, o)
    case 'aru_side':
      return enemyOf(rel, Number(o))
    case 'brawl': {
      // 해로운 카드(감옥·상태 카드)는 아군에게서 치우고, 적에게서는 좋은 장비를 치운다
      const tc = o === 'hand' ? null : cardOf(db, o)
      const harmful = tc?.equip?.slot === 'status' || tc?.type === 'status'
      const e = enemyOf(rel, item.target)
      if (o === 'hand') return e > 0 ? 3 : 0
      return harmful ? -e * 6 : e * cardValue(db, s, item.target, o)
    }
    case 'hoshino_discard':
      if (enemyOf(rel, item.target) <= 0) return o === 'hand' ? 0 : -cardValue(db, s, item.target, o)
      return o === 'hand' ? 3 : cardValue(db, s, item.target, o)
    case 'iori_target':
    case 'hoshino_second':
      if (o === 'no') return 0
      return enemyOf(rel, Number(o))
    case 'haruna_discard':
    case 'maki_flip':
      if (o === 'no') return 0
      return enemyOf(rel, item.target) > 0 ? cardValue(db, s, item.target, o) : -1
    case 'haruka_bang':
      if (o === 'done') return 0
      return enemyOf(rel, Number(o)) * 10 + (lv.charSense ? targetSense(db, s, me, Number(o), { card: true }) : 0)
    case 'akane_clean': {
      const tc = cardOf(db, o)
      const harmful = tc?.equip?.slot === 'status' || tc?.type === 'status'
      const e = enemyOf(rel, item.target)
      return harmful ? -e * 6 : e * cardValue(db, s, item.target, o)
    }
    case 'akane_bomb': {
      const t = Number(o)
      return t === me ? 1 : enemyOf(rel, t) * 4
    }
    case 'midori_give': {
      const to = item.order[0]
      const v = cardValue(db, s, me, o)
      return enemyOf(rel, to) < 0 ? v : -v
    }
    case 'momoi_copy': {
      const opt = item.options.find((x) => x.id === o)
      const cost = Number(/AP (\d+)/.exec(opt?.label ?? '')?.[1] ?? 0)
      return cost * 3 + (opt?.kind === 'attack' ? 2 : 0)
    }
    case 'momoi_copy_target': {
      const t = Number(o.split(':')[0])
      const friendly = item.copyKind === 'defense' || item.copyKind === 'utility'
      if (t === me) return friendly ? 4 : -9
      return friendly ? -enemyOf(rel, t) : enemyOf(rel, t)
    }
    case 'midori_sketch': {
      const sh = shortOf(db, s.players[Number(o)]?.character)
      return SKETCH_VALUE[sh] ?? 1
    }
    case 'noa_discard':
      return enemyOf(rel, item.target) > 0 ? cardValue(db, s, item.target, o) : -cardValue(db, s, item.target, o)
    case 'noa_recall_discard':
    case 'noa_recall_cost':
      return -cardValue(db, s, me, o)
    case 'noa_recall_target': {
      if (o === 'none') return 1
      const t = Number(o.split(':')[0])
      const card = s.players[me].lastAction ? db.cardsById.get(s.players[me].lastAction) : null
      const friendly = card?.effects?.some((e) => e.kind === 'heal')
      return friendly ? -enemyOf(rel, t) : enemyOf(rel, t)
    }
    case 'ui_search': {
      const copy = [...db.copiesById.values()].find((c) => c.card === o)
      const p = s.players[me]
      let v = copy ? cardValue(db, s, me, copy.copyId) : 0
      if (o === 'act-heal' && p.hp <= 2) v += 4
      if (db.cardsById.get(o)?.equip?.slot === 'weapon' && !p.inPlay.some((c) => cardOf(db, c)?.equip?.slot === 'weapon')) v += 3
      return v
    }
    case 'miyu_weapon':
      return db.cardsById.get(o)?.equip?.range ?? 0
    case 'arisu_beam':
      return beamPickScore(db, s, me, item, o, rel)
    case 'suzumi_evade': {
      const p = s.players[me]
      const hasDodge = p.hand.some((c) => isDodgeCard(cardOf(db, c)))
      if (o === 'no') return hasDodge ? 3 : -3
      return 5 - cardValue(db, s, me, o)
    }
    default:
      return 0
  }
}

/**
 * 역할 전문: 역할마다 따로 짠 운영을 점수에 더한다 (내 메인 페이즈의 카드·EX·능력)
 *   보안관: 살아남기 — 회복·방어 장비를 먼저, 초반에 정체 모를 사람을 치지 않는다
 *   부관  : 보안관 엄호 — 보안관 회복·정화, 정체를 숨기며 보안관을 친 사람에게 갚는다
 *   무법자: 보안관 집중 — 보안관에게 닿는 무기·조준경, 보안관에게 결투·감옥
 *   배신자: 줄타기 — 위태로우면 회복, 끝판(3명 이하)에는 보안관 말고 남은 사람부터 정리
 */
function roleBook(db, s, me, a, rel, lv = {}) {
  const ctx = { s, db }
  const p = s.players[me]
  const role = p.role
  const card = a.copyId ? cardOf(db, a.copyId) : null
  const kinds = (card?.effects ?? []).map((e) => e.kind)
  const t = Number.isInteger(a.target) ? a.target : null
  const leader = s.players.find((q) => q.role === 'leader')
  const L = leader?.alive ? leader.index : null
  const round = s.round ?? 1
  const info = a.type === 'EX' ? exInfoOf(ctx, me) : null
  const attack = kinds.includes('attack') || kinds.includes('duel') || (info && info.block.kind === 'attack' && t != null && t !== me)
  const selfHeal = card?.effects?.some((e) => e.kind === 'heal' && e.target === 'self')
  let v = 0
  if (role === 'leader') {
    if (selfHeal && p.hp <= p.maxHp - 1) v += 6
    if (card?.equip && (card.id === 'eq-shield' || (card.equip.distanceFromOthers ?? 0) > 0)) v += 6
    if (!lv.bold && attack && t != null && !s.players[t].roleRevealed && (rel[t] ?? 0) < 2 && round <= 2) v -= 3
  } else if (role === 'guard') {
    if (t != null && t === L && card?.effects?.some((e) => e.kind === 'heal')) v += 8
    if (info?.target === 'anyOrSelf' && t === L) v += 6
    if (!lv.bold && attack && t != null && !s.players[t].roleRevealed && (rel[t] ?? 0) < 1 && round <= 2) v -= 2
  } else if (role === 'outlaw' && L != null) {
    const far = distance(ctx, me, L) > rangeOf(ctx, me)
    if (attack && t === L) v += 4
    if (kinds.includes('duel') && t === L) v += 3
    if (card?.equip?.slot === 'weapon' && far && distance(ctx, me, L) <= card.equip.range) v += 10
    if ((card?.equip?.distanceToOthers ?? 0) < 0 && far) v += 8
    if (card?.equip?.placeOn === 'other_player' && t === L) v += 4
    if ((kinds.includes('steal') || kinds.includes('force_discard')) && t === L && a.targetCard !== 'hand') v += 3
  } else if (role === 'renegade') {
    if (selfHeal && p.hp <= 2) v += 5
    if (s.players.filter((q) => q.alive).length <= 3 && attack && t != null && t !== L) v += 3
  }
  return v
}

/**
 * 새 머리의 성향 보정 (내 메인 페이즈)
 *   처분: 버려질 뱅!을 적이 아닌 듯한 사람에게라도 쏜다 (높을수록) / 빌드업: 장착 먼저 / 견제: 적의 엄폐물·라이딩 치우기
 */
function mindExtra(db, s, me, a, rel, tr, excess, card, kinds) {
  if (!card) return 0
  const p = s.players[me]
  const t = Number.isInteger(a.target) ? a.target : null
  let v = 0
  if (a.type === 'PLAY' && isShotCard(card) && t != null && excess > 0 && p.hand.includes(a.copyId)) {
    const r = rel[t] ?? 0
    // 확실한 아군(-2 이하)만 피한다. 처분이 높으면 남는 뱅!을 대충 쏜다
    if (r > -2 && r <= 0.5) v += tr.dump * 9 - 3
  }
  if (a.type === 'PLAY' && card.type === 'equipment' && card.equip?.slot !== 'temporary' && card.equip?.placeOn !== 'other_player' && card.id !== 'eq-bomb') {
    v += (tr.buildup - 0.4) * 10 + (p.role === 'renegade' ? 4 : 0) + (p.role === 'leader' && card.id === 'eq-shield' ? 3 : 0)
  }
  if ((kinds.includes('steal') || kinds.includes('force_discard')) && t != null && a.targetCard && a.targetCard !== 'hand' && (rel[t] ?? 0) > 0) {
    const tc = cardOf(db, a.targetCard)
    if (tc?.id === 'eq-shield' || (tc?.equip?.distanceFromOthers ?? 0) > 0) v += 4
  }
  return v
}

/** 차례 끝 행동: 이즈나는 가장 쓸모없는 손패 1장을 두루마리로 놓고, 남은 손패에서 가치가 낮은 카드부터 버린다 */
function endWithDiscard(db, s, me, end) {
  const p = s.players[me]
  const canScroll = isChar({ s, db }, me, 'izuna') && p.hand.length > 0 && (p.stash ?? []).length < SCROLL_MAX
  if (!canScroll) return { ...end, discard: bestDiscard(db, s, me) }
  const scroll = [...p.hand].sort((x, y) => cardValue(db, s, me, x) - cardValue(db, s, me, y))[0]
  const rest = { ...s, players: s.players.map((q) => (q.index === me ? { ...q, hand: q.hand.filter((c) => c !== scroll) } : q)) }
  return { ...end, scroll, discard: bestDiscard(db, rest, me) }
}

/** 차례 끝: 가치가 낮은 카드부터 버린다 */
function bestDiscard(db, s, me) {
  const p = s.players[me]
  const excess = endDiscardCount({ s, db }, me).total
  return [...p.hand].sort((x, y) => cardValue(db, s, me, x) - cardValue(db, s, me, y)).slice(0, excess)
}

/** 노노미·나츠 능력: 가치가 낮은 카드 2장 */
function cheapPair(db, s, me) {
  return [...s.players[me].hand].sort((x, y) => cardValue(db, s, me, x) - cardValue(db, s, me, y)).slice(0, 2)
}

/** 약탈의 시간에 버리고 다시 뽑을 카드: 회피·뱅!·필요한 회복을 뺀 가치 낮은 카드 */
function mulliganCards(db, s, me) {
  return s.players[me].hand.filter((c) => cardValue(db, s, me, c) < 5)
}

/** 손패의 뱅! 수 */
const s_bangs = (db, p) => p.hand.filter((c) => isShotCard(cardOf(db, c))).length

/** 쓰는 행동의 AP 비용 (카드에는 비용이 없고 EX 스킬만 AP를 씀) */
function costOf(db, s, me, a) {
  if (a.type === 'EX') return exInfoOf({ s, db }, me)?.cost ?? 0
  return 0
}

const OFFENSE = new Set(['attack', 'duel', 'steal', 'force_discard'])

/**
 * 상황 원리(중급~)와 특수 원리(고급) — ai-principles.js 의 PRINCIPLES 표 참고. 내 메인 페이즈 행동에만 더한다.
 */
function principleBonus(db, s, me, a, sc, rel, lv, card, apSpare) {
  if (!lv.think) return 0
  const TUNE = lv.tune ? { ...BASE_TUNE, ...lv.tune } : BASE_TUNE
  const p = s.players[me]
  const t = Number.isInteger(a.target) ? a.target : null
  const kinds = (card?.effects ?? []).map((e) => e.kind)
  const offensive = t != null && t !== me && (a.type === 'EX' || kinds.some((k) => OFFENSE.has(k)) || card?.id === 'bond-drone-attack')
  const enemy = t != null ? enemyOf(rel, t) : 0
  const q = t != null ? s.players[t] : null
  const myTeam = teamOf(p.role)
  let v = 0
  // 상황 · 집중: 다친 적, (고급) 강한 캐릭터
  if (offensive && enemy > 0) {
    v += TUNE.focusW * ((q.maxHp - q.hp) / Math.max(1, q.maxHp)) * Math.min(2, enemy)
    if (lv.matchup) v += TUNE.matchW * charStrength(db, q.character) * Math.min(2, enemy)
  }
  // 상황 · 방어 비축: 다음 차례까지 맞을 위협이 크면 막는 장비·회복을 먼저
  const threat = threatTo(db, s, me, me, rel, lv)
  if (a.type === 'PLAY' && card) {
    const defensive = card.id === 'eq-shield' || (card.equip?.distanceFromOthers ?? 0) > 0 || (isTemporaryEquipCard(card) && kinds.includes('dodge'))
    if (defensive) v += threat * TUNE.guardW
    if (kinds.includes('heal') && (!t || t === me) && p.hp < p.maxHp && threat >= p.hp - 0.5) v += TUNE.guardW * 2
  }
  // 상황 · EX 타이밍: AP가 넘치지 않고 값이 작으면 아낀다, 쓰러뜨릴 수 있으면 쓴다
  if (a.type === 'EX') {
    if (apSpare <= 0 && sc < TUNE.exHold) v -= TUNE.exHoldPenalty
    if (offensive && enemy > 0 && q.hp <= 2) v += TUNE.exFinish * (q.hp <= 1 ? 1.5 : 1)
  }
  // 상황 · 결투: 내 뱅! 수와 상대가 가졌을 뱅! 수를 견준다
  if (kinds.includes('duel') && t != null && lv.count >= 1) {
    const mine = p.hand.filter((c) => isShotCard(cardOf(db, c))).length
    v += (mine - expectedShots(db, s, me, t, lv) - 0.5) * TUNE.duelW
  }
  if (lv.think < 2) return v
  // 특수 · 마무리: 이번 공격으로 쓰러질 가능성이 크면 몰아친다 (무법자의 보안관, 보안관 진영의 마지막 무법자)
  if (offensive && enemy > 0 && q.hp <= 1) {
    const ph = kinds.includes('attack') ? pNoDodge(db, s, me, t, lv) : 0.6
    const decisive = (myTeam === 'outlaw' && q.role === 'leader') || (myTeam === 'leader' && s.players.filter((x) => x.alive && x.role === 'outlaw').length === 1 && q.role === 'outlaw')
    v += TUNE.lethalW * ph * (decisive ? 2 : 1)
  }
  // 특수 · 위기 관리: 보안관 진영인데 보안관이 위험하면 보안관 회복·보안관을 노리는 적 공격
  const leader = s.players.find((x) => x.role === 'leader')
  if (myTeam === 'leader' && leader?.alive && leader.hp <= 2) {
    if (kinds.includes('heal') && (t === leader.index || (leader.index === me && (!t || t === me)))) v += TUNE.crisisW
    if (offensive && enemy > 0) v += TUNE.crisisW * 0.4
  }
  // 특수 · 기만: 무법자는 초반에 보안관을 드러내 놓고 치지 않다가, 쓰러뜨릴 수 있을 때 드러낸다
  //               배신자는 무법자가 남아 있는 동안 보안관을 치지 않는다
  if (lv.deceive && offensive && q?.role === 'leader') {
    const outlaws = s.players.filter((x) => x.alive && x.role === 'outlaw').length
    if (p.role === 'outlaw') {
      if (q.hp <= 2) v += TUNE.revealW
      else if ((s.round ?? 1) <= TUNE.hideRounds && sc < 25) v -= TUNE.hideW
    }
    if (p.role === 'renegade' && outlaws > 0) v -= TUNE.hideW
  }
  return v
}

/**
 * 후보 [행동, 점수] 들의 고를 확률. 가장 좋은 수보다 4×온도 넘게 낮은 수는 고르지 않는다.
 * 돌려주는 값: [[행동, 점수, 확률], ...] (확률 합 1)
 */
export function choiceOdds(scored, temp) {
  if (!scored.length) return []
  const top = Math.max(...scored.map(([, sc]) => sc))
  const near = scored.filter(([, sc]) => sc >= top - 4 * temp)
  const w = near.map(([, sc]) => Math.exp((sc - top) / temp))
  const sum = w.reduce((x, y) => x + y, 0)
  return near.map(([a, sc], k) => [a, sc, w[k] / sum])
}

/** u(0~1)로 choiceOdds 에서 하나 고른다 */
function pickByChance(scored, temp, u) {
  const odds = choiceOdds(scored, temp)
  let acc = 0
  for (const [a, sc, p] of odds) {
    acc += p
    if (u < acc) return [a, sc]
  }
  return odds.length ? [odds.at(-1)[0], odds.at(-1)[1]] : null
}

const isTemporaryEquipCard = (card) => card?.type === 'equipment' && card.equip?.slot === 'temporary'

/**
 * player 가 할 행동을 고른다. actions 를 주지 않으면 listActions 로 구한다.
 *   opts.profile / opts.profiles[자리] : 성향 이름 (시뮬레이션용). 없으면 시드·자리로 정해진 성향
 *   opts.level / opts.levels[자리]     : 전략 레벨 (beginner·intermediate·advanced). 없으면 중급
 */
export function chooseAction(db, state, player, actions = listActions(db, state), opts = {}) {
  const mine = actions.filter((a) => a.player === player)
  if (!mine.length) return null
  const level = levelOf(player, opts)
  const tr = level.mind ? traitsOf(state, player, opts) : null
  // 새 머리는 성향 값으로 예전 성향 묶음을 대신한다
  const profile = tr
    ? { ...PROFILES.balanced, noise: 1, exEager: 0.6 + tr.ex, probe: 0.4 + tr.reactivity * 1.2 }
    : profileOf(state, player, opts)
  let rel
  let lean
  if (tr) {
    const m = relationsMind(state, player, db, tr, level)
    rel = m.rel
    // 떠보기 판단용: 정체가 확실하지 않으면 0
    lean = Object.fromEntries(Object.entries(m.P).map(([j, pj]) => [j, Math.max(pj.guard ?? 0, pj.outlaw ?? 0, pj.renegade ?? 0) >= 0.7 ? 5 : 0]))
  } else {
    rel = relations(state, player, db, profile, level)
    lean = leanings(state, db, player, level.infer)
  }
  const p = state.players[player]
  const myRole = p.role
  const myMain = !state.pending.length && state.turn?.player === player && state.turn.phase === 'play'
  // 살림: 차례 끝에 버려질 카드 수, 다음 차례에 넘칠 AP
  const excess = Math.max(0, p.hand.length - p.hp)
  const apSpare = Math.max(0, p.ap + apGainOf((state.round ?? 1) + 1) - AP_MAX)
  let best = null
  let bestScore = -Infinity
  const scored = []
  for (const a of mine) {
    let sc = scoreAction(db, state, player, a, rel, level)
    if (myMain && level.rolebook && (a.type === 'PLAY' || a.type === 'EX' || a.type === 'ABILITY') && sc > -3) sc += roleBook(db, state, player, a, rel, level)
    if (myMain && (a.type === 'PLAY' || a.type === 'EX' || a.type === 'ABILITY')) {
      const friendlyFire = Number.isInteger(a.target) && a.target !== player && (rel[a.target] ?? 0) <= 0
      const card = a.copyId ? cardOf(db, a.copyId) : null
      // 떠보기: 정체 모를 사람의 손패를 강탈·버리게 해서 단서를 얻는다 (보안관·부관·배신자)
      const kinds = (card?.effects ?? []).map((e) => e.kind)
      const probing = a.targetCard === 'hand' && (kinds.includes('steal') || kinds.includes('force_discard'))
      if (probing && level.tactics >= 1 && myRole !== 'outlaw' && Math.abs(lean[a.target] ?? 0) < 1 && (rel[a.target] ?? 0) > -5) sc += profile.probe * 3 + 5
      if (level.tactics >= 1 && sc > -3 && (!friendlyFire || probing)) {
        // 어차피 버려질 카드라면 쓰는 쪽으로
        if (excess > 0 && a.type === 'PLAY' && p.hand.includes(a.copyId)) sc += tr ? tr.dump * 5 - 0.5 : 2.5
        // 다음 차례에 넘칠 AP라면 쓰는 쪽으로 (EX는 성향만큼 더)
        const cost = costOf(db, state, player, a)
        if (apSpare > 0 && cost > 0) sc += Math.min(apSpare, cost) * (a.type === 'EX' ? 1.2 * profile.exEager : 0.8)
        if (a.type === 'EX' && sc > 0) sc += (profile.exEager - 1) * 5
        // 고급: 마지막 뱅!은 확실한 적이 아니면 아껴 둔다 (결투·무장 강도를 막으려면 뱅!이 필요)
        if (level.tactics >= 2 && a.type === 'PLAY' && isShotCard(card) && Number.isInteger(a.target) && (rel[a.target] ?? 0) < 1.5 && s_bangs(db, p) === 1 && excess === 0) sc -= 5
      }
      if (tr) sc += mindExtra(db, state, player, a, rel, tr, excess, card, kinds)
      if (sc > -3) sc += principleBonus(db, state, player, a, sc, rel, level, card, apSpare)
      // 변덕: 성향만큼 점수를 흔든다 (시드·상황으로 정해지는 값)
      sc += ((hash(state.seed ?? 1, player, state.turn.number, state.log.length, strHash(JSON.stringify(a))) % 2001) / 1000 - 1) * profile.noise * level.noise
    }
    // 홍화는 따로 판단한다 (버려질 카드 가산점·변덕을 받지 않음)
    if (a.type === 'PLAY' && cardOf(db, a.copyId)?.id === 'status-hongwha') sc = hongwhaPlayScore(db, state, player)
    scored.push([a, sc])
    if (sc > bestScore) {
      best = a
      bestScore = sc
    }
  }
  // 몇 수 앞: 점수 상위 후보를 굴려 보고 고친다 (중급: 내 행동의 결과까지 / 고급: 내 다음 차례까지)
  if (myMain && level.look && !opts.noLook && !level.noLook) {
    const next = lookahead(db, state, player, scored, rel, level, chooseAction)
    best = null
    bestScore = -Infinity
    scored.length = 0
    for (const [a, sc] of next) {
      scored.push([a, sc])
      if (sc > bestScore) [best, bestScore] = [a, sc]
    }
  }
  // 확률로 고르기: 점수를 확률(%)로 바꿔 그만큼의 확률로 고른다 (가장 좋은 수가 가장 자주, 비슷한 수도 가끔).
  // 온도(temp)가 낮을수록 가장 좋은 수에 몰린다. 성향의 반응·선제가 클수록 조금 더 즉흥적
  if (myMain && level.temp && tr) {
    const temp = level.temp * (0.8 + 0.25 * tr.initiative + 0.15 * tr.reactivity)
    const u = (hash(state.seed ?? 1, player, state.turn.number, state.log.length, 97) % 10007) / 10007
    const picked = pickByChance(scored, temp, u)
    if (picked) [best, bestScore] = picked
  }
  // 내 차례에는 행동(카드·능력)과 EX 스킬 중 하나만: EX보다 이번 차례에 쓸 카드들의 값이 크면 카드를 쓴다
  if (myMain && best?.type === 'EX' && !exInfoOf({ s: state, db }, player)?.freeAction) {
    const perCard = new Map()
    let ability = 0
    for (const [a, sc] of scored) {
      if (sc <= 0) continue
      if (a.type === 'PLAY') perCard.set(a.copyId, Math.max(perCard.get(a.copyId) ?? 0, sc))
      if (a.type === 'ABILITY') ability = Math.max(ability, sc)
    }
    const playValue = [...perCard.values()].reduce((x, y) => x + y, 0) + ability
    if (playValue > bestScore) {
      const alt = scored.filter(([a]) => a.type === 'PLAY' || a.type === 'ABILITY').sort((x, y) => y[1] - x[1])[0]
      if (alt) [best, bestScore] = alt
    }
  }
  const end = mine.find((a) => a.type === 'END_TURN')
  if (end && bestScore <= 0) return endWithDiscard(db, state, player, end)
  if (best?.type === 'ABILITY' && best.cards) return { ...best, cards: cheapPair(db, state, player) }
  if (best?.type === 'EX' && exInfoOf({ s: state, db }, player)?.pickHand) return { ...best, cards: level.tactics >= 1 ? mulliganCards(db, state, player) : [] }
  // 대응에서 낼 카드가 있어도 점수가 0 이하면 내지 않음
  if (best?.type === 'RESPOND' && bestScore <= 0) return mine.find((a) => a.type === 'RESPOND' && a.copyId == null) ?? best
  return best
}
