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
import { cardOf, distance, rangeOf, isShotCard, isDodgeCard, apGainOf, AP_MAX } from './helpers.js'
import { exInfoOf, abilityOf } from './skills.js'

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
export const LEVELS = {
  beginner: { label: '초급', infer: 0, tactics: 0, roleplay: 0, noise: 2.5 },
  intermediate: { label: '중급', infer: 1, tactics: 1, roleplay: 1, noise: 1 },
  advanced: { label: '고급', infer: 2, tactics: 2, roleplay: 2, noise: 0.4 },
}
export const LEVEL_KEYS = Object.keys(LEVELS)

/** 그 자리의 전략 레벨 (지정이 없으면 중급) */
export function levelOf(i, opts = {}) {
  const key = opts.levels?.[i] ?? opts.level ?? 'intermediate'
  return { key, ...(LEVELS[key] ?? LEVELS.intermediate) }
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
}
const shortOf = (db, copyId) => cardOf(db, copyId)?.id?.replace(/^char-/, '') ?? ''
const affinityOf = (db, copyId, role) => AFFINITY[shortOf(db, copyId)]?.[role] ?? 0

/** 컴퓨터의 캐릭터 고르기: 역할과 궁합이 좋은 후보 (성향에 따라 가끔 다른 것) */
export function aiPickCharacter(db, role, candidates, seed = 1, seat = 0, level = 'intermediate') {
  let best = candidates[0]
  let bestScore = -Infinity
  // 초급은 역할 궁합을 모른다 (마음에 드는 캐릭터)
  const fit = level === 'beginner' ? 0 : 1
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
export function relations(s, me, db = null, profile = PROFILES.balanced, level = LEVELS.intermediate) {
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

// ── 카드 가치 (버릴 카드·고를 카드) ──
export function cardValue(db, s, me, copyId) {
  const card = cardOf(db, copyId)
  if (!card) return 0
  const p = s.players[me]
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
  let ph = (1 - r) ** q.hand.length
  if (q.shield || q.inPlay.some((c) => cardOf(db, c)?.id === 'eq-shield')) ph *= 0.5
  return ph
}

/** 행동 하나의 점수 */
function scoreAction(db, s, me, a, rel, lv = LEVELS.intermediate) {
  const ctx = { s, db }
  const p = s.players[me]
  const card = a.copyId ? cardOf(db, a.copyId) : null
  const hpBonus = (t) => (s.players[t].hp <= 1 ? 4 : s.players[t].hp <= 2 ? 2 : 0)

  switch (a.type) {
    case 'ADVANCE':
      return 1
    case 'DRAW':
      if (a.from != null) return s.players[a.from].hand.length >= 2 && enemyOf(rel, a.from) > 0 ? 3 : 0.5
      if (a.intuition) return p.ap >= 5 ? 2 : 0.2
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
  if (card.id === 'bond-drone-attack') return a.target != null ? enemyOf(rel, a.target) * 9 + hpBonus(a.target) : -1
  if (card.type === 'equipment') {
    const eq = card.equip
    if (eq.slot === 'weapon') {
      // 전용 무기(히나 디스트로이어·아리스 슈퍼노바)가 있거나 EX로 꺼낼 수 있으면 다른 무기는 들지 않는다 (어차피 바꿔 끼우면 버려짐)
      const sig = lv.tactics >= 1 ? signatureWeaponOf(db, s, me) : null
      if (sig && sig !== card.id && (p.inPlay.some((c) => cardOf(db, c)?.id === sig) || (s.bondPile ?? []).some((c) => cardOf(db, c)?.id === sig))) return -1
    }
    if (eq.slot === 'weapon') return eq.range > rangeOf(ctx, me) || (eq.unlimitedAttacks && p.hand.filter((c) => isShotCard(cardOf(db, c))).length >= 2) ? 20 + eq.range : -1
    if (eq.slot === 'status' && eq.placeOn === 'other_player') return a.target != null ? enemyOf(rel, a.target) * 8 : -1
    if (card.id === 'eq-bomb') return -1
    return card.id === 'eq-shield' ? 22 : 17
  }
  let score = 0
  for (const e of card.effects ?? []) {
    switch (e.kind) {
      case 'attack': {
        if (a.target == null) {
          // 디스트로이어: 사정거리 안 모두
          const ts = s.players.filter((q) => q.alive && q.index !== me && distance(ctx, me, q.index) <= rangeOf(ctx, me))
          score += ts.reduce((sum, q) => sum + enemyOf(rel, q.index), 0) * 9
        } else if (lv.tactics >= 2 && enemyOf(rel, a.target) > 0) {
          // 고급: 막힐 확률을 따져 표적을 고르고, 쓰러뜨릴 수 있으면 마무리
          const ph = hitChance(db, s, me, a.target)
          const kill = s.players[a.target].hp <= 1
          score += enemyOf(rel, a.target) * 10 * (0.6 + 0.4 * ph) + hpBonus(a.target) * ph + (kill ? 6 * ph : 0)
        } else score += enemyOf(rel, a.target) * 10 + hpBonus(a.target)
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
      default:
        break
    }
  }
  return score
}

function scoreEx(db, s, me, a, rel, lv = LEVELS.intermediate) {
  const ctx = { s, db }
  const info = exInfoOf(ctx, me)
  if (!info) return -1
  const p = s.players[me]
  const name = info.block.name
  const t = a.target
  const top = s.pending.at(-1)
  if (top) {
    // 대응 중 자유 타이밍: 유우카 Q.E.D (막을 카드가 없을 때)
    if (name === 'Q.E.D') return p.hand.some((c) => isDodgeCard(cardOf(db, c))) ? -1 : 9
    if (a.mode === 'heal' && t === me && p.hp <= 1) return 12
    return -1
  }
  if (info.target === 'anyOrSelf') {
    const friendly = t === me || enemyOf(rel, t) < 0
    if (!friendly) return -1
    if (a.mode === 'dispel') return 18
    // 고급 부관·배신자: 다친 보안관부터 살린다
    const leaderT = s.players[t].role === 'leader' && t !== me
    if (lv.roleplay >= 2 && leaderT && s.players[t].hp < s.players[t].maxHp) return 20
    return s.players[t].maxHp - s.players[t].hp >= 1 ? 14 : -1
  }
  if (info.target === 'none') {
    if (name === 'Q.E.D') return 6
    if (name === '재장전') return p.hand.length <= 2 ? 15 : -1
    if (name === '모든 것은 헛되도다') {
      const enemyGear = s.players.filter((q) => q.alive && enemyOf(rel, q.index) > 0).reduce((n, q) => n + q.inPlay.length, 0)
      return enemyGear >= 2 ? 15 : -1
    }
    if (name === '약탈의 시간') {
      // 뱅!을 1장 더 쓸 수 있다: 쏠 적이 있고, 이번 차례 쓸 수 있는 뱅!보다 손의 뱅!이 많을 때
      const bangs = s_bangs(db, p)
      const enemyInRange = s.players.some((q) => q.alive && q.index !== me && enemyOf(rel, q.index) > 0 && distance(ctx, me, q.index) <= rangeOf(ctx, me))
      const left = Math.max(0, 1 - (s.turn?.shotsUsed ?? 0))
      if (!enemyInRange) return -1
      if (bangs > left) return 14
      // 버리고 다시 뽑을 카드가 2장 이상이면 뱅!을 찾으러 쓴다 (중급 이상)
      return lv.tactics >= 1 && mulliganCards(db, s, me).length >= 2 ? 9 : -1
    }
    if (name === '벌을 줄 시간이에요~♣' || name === '일망타진') {
      const sum = s.players.filter((q) => q.alive && q.index !== me).reduce((acc, q) => acc + Math.sign(enemyOf(rel, q.index)), 0)
      return sum > 0 ? 14 + sum * 5 : -1
    }
    return 16 // 드론·페로로 인형·전용 무기 장착
  }
  if (t == null) return -1
  return enemyOf(rel, t) * 12 + (s.players[t].hp <= 2 ? 3 : 0)
}

function scoreAbility(db, s, me, a, rel) {
  const ctx = { s, db }
  const ab = abilityOf(ctx, me)
  if (!ab) return -1
  const p = s.players[me]
  if (ab.name === '야전 정비') {
    const card = cardOf(db, a.targetCard)
    return card?.type === 'status' || card?.equip?.slot === 'status' ? 25 : card?.id === 'eq-bomb' ? 25 : -1
  }
  if (ab.name === '디저트 타임') return p.hp < p.maxHp && p.hand.length >= 4 ? 12 : -1
  if (ab.name === '리틀 머신건') {
    const sum = s.players.filter((q) => q.alive && q.index !== me).reduce((acc, q) => acc + Math.sign(enemyOf(rel, q.index)), 0)
    return sum > 0 && p.hand.length >= 4 ? sum * 6 - 4 : -1
  }
  return -1
}

function scoreChoice(db, s, me, a, rel, lv = LEVELS.intermediate) {
  const item = s.pending.at(-1)
  const o = a.option
  switch (item.kind) {
    case 'serika_cover': {
      const atk = s.pending.find((x) => x.id === item.attackId)
      const friend = atk && enemyOf(rel, atk.target) < 0
      if (lv.roleplay <= 0) return o === 'yes' ? -1 : 0
      const forLeader = lv.roleplay >= 2 && s.players[atk?.target]?.role === 'leader'
      return o === 'yes' ? (friend && s.players[me].hp >= 2 ? (forLeader ? 8 : 5) : -1) : 0
    }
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
    case 'serika_counter':
      return o === 'yes' ? (enemyOf(rel, item.target) > 0 ? 6 : -1) : 0
    case 'yuuka_draw':
      return -cardValue(db, s, me, o)
    case 'iori_target':
      return enemyOf(rel, Number(o))
    case 'haruna_discard':
    case 'maki_flip':
      if (o === 'no') return 0
      return enemyOf(rel, item.target) > 0 ? cardValue(db, s, item.target, o) : -1
    default:
      return 0
  }
}

/** 차례 끝: 가치가 낮은 카드부터 버린다 */
function bestDiscard(db, s, me) {
  const p = s.players[me]
  const excess = Math.max(0, p.hand.length - p.hp)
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

/**
 * player 가 할 행동을 고른다. actions 를 주지 않으면 listActions 로 구한다.
 *   opts.profile / opts.profiles[자리] : 성향 이름 (시뮬레이션용). 없으면 시드·자리로 정해진 성향
 *   opts.level / opts.levels[자리]     : 전략 레벨 (beginner·intermediate·advanced). 없으면 중급
 */
export function chooseAction(db, state, player, actions = listActions(db, state), opts = {}) {
  const mine = actions.filter((a) => a.player === player)
  if (!mine.length) return null
  const profile = profileOf(state, player, opts)
  const level = levelOf(player, opts)
  const rel = relations(state, player, db, profile, level)
  const lean = leanings(state, db, player, level.infer)
  const p = state.players[player]
  const myRole = p.role
  const myMain = !state.pending.length && state.turn?.player === player && state.turn.phase === 'play'
  // 살림: 차례 끝에 버려질 카드 수, 다음 차례에 넘칠 AP
  const excess = Math.max(0, p.hand.length - p.hp)
  const apSpare = Math.max(0, p.ap + apGainOf((state.round ?? 1) + 1) - AP_MAX)
  let best = null
  let bestScore = -Infinity
  for (const a of mine) {
    let sc = scoreAction(db, state, player, a, rel, level)
    if (myMain && (a.type === 'PLAY' || a.type === 'EX' || a.type === 'ABILITY')) {
      const friendlyFire = Number.isInteger(a.target) && a.target !== player && (rel[a.target] ?? 0) <= 0
      const card = a.copyId ? cardOf(db, a.copyId) : null
      // 떠보기: 정체 모를 사람의 손패를 강탈·버리게 해서 단서를 얻는다 (보안관·부관·배신자)
      const kinds = (card?.effects ?? []).map((e) => e.kind)
      const probing = a.targetCard === 'hand' && (kinds.includes('steal') || kinds.includes('force_discard'))
      if (probing && level.tactics >= 1 && myRole !== 'outlaw' && Math.abs(lean[a.target] ?? 0) < 1 && (rel[a.target] ?? 0) > -5) sc += profile.probe * 3 + 5
      if (level.tactics >= 1 && sc > -3 && (!friendlyFire || probing)) {
        // 어차피 버려질 카드라면 쓰는 쪽으로
        if (excess > 0 && a.type === 'PLAY' && p.hand.includes(a.copyId)) sc += 2.5
        // 다음 차례에 넘칠 AP라면 쓰는 쪽으로 (EX는 성향만큼 더)
        const cost = costOf(db, state, player, a)
        if (apSpare > 0 && cost > 0) sc += Math.min(apSpare, cost) * (a.type === 'EX' ? 1.2 * profile.exEager : 0.8)
        if (a.type === 'EX' && sc > 0) sc += (profile.exEager - 1) * 5
        // 고급: 마지막 뱅!은 확실한 적이 아니면 아껴 둔다 (결투·무장 습격을 막으려면 뱅!이 필요)
        if (level.tactics >= 2 && a.type === 'PLAY' && isShotCard(card) && Number.isInteger(a.target) && (rel[a.target] ?? 0) < 1.5 && s_bangs(db, p) === 1 && excess === 0) sc -= 5
      }
      // 변덕: 성향만큼 점수를 흔든다 (시드·상황으로 정해지는 값)
      sc += ((hash(state.seed ?? 1, player, state.turn.number, state.log.length, strHash(JSON.stringify(a))) % 2001) / 1000 - 1) * profile.noise * level.noise
    }
    if (sc > bestScore) {
      best = a
      bestScore = sc
    }
  }
  const end = mine.find((a) => a.type === 'END_TURN')
  if (end && bestScore <= 0) return { ...end, discard: bestDiscard(db, state, player) }
  if (best?.type === 'ABILITY' && best.cards) return { ...best, cards: cheapPair(db, state, player) }
  if (best?.type === 'EX' && exInfoOf({ s: state, db }, player)?.pickHand) return { ...best, cards: level.tactics >= 1 ? mulliganCards(db, state, player) : [] }
  // 대응에서 낼 카드가 있어도 점수가 0 이하면 내지 않음
  if (best?.type === 'RESPOND' && bestScore <= 0) return mine.find((a) => a.type === 'RESPOND' && a.copyId == null) ?? best
  return best
}
