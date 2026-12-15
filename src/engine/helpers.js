/**
 * 엔진 공용 도우미. 모든 함수는 ctx = { s: 작업 중인 상태(복사본), db: 카드 데이터 } 를 받는다.
 * db = { cardsById: Map, copiesById: Map }
 */
import { fixJosa } from './josa.js'
import { randomInt, rollDie, shuffleInPlace } from './rng.js'
import { diceCountOf, matchDice } from './dice.js'

export class RuleError extends Error {
  constructor(message) {
    super(message)
    this.name = 'RuleError'
  }
}

/** 규칙 위반: 행동을 거부한다 (상태는 바뀌지 않음) */
export function fail(message) {
  throw new RuleError(fixJosa(message))
}

export const copyOf = (db, copyId) => db.copiesById.get(copyId)
export const cardOf = (db, copyId) => {
  const copy = db.copiesById.get(copyId)
  return copy ? db.cardsById.get(copy.card) : undefined
}

export function cardLabel(ctx, copyId) {
  return cardOf(ctx.db, copyId)?.name ?? ''
}

/** 여러 장의 카드 이름: "뱅!, 빗나감!" */
export function cardsLabel(ctx, copyIds) {
  return copyIds.map((c) => cardLabel(ctx, c)).join(', ')
}

export function nameOf(ctx, i) {
  const p = ctx.s.players[i]
  return cardOf(ctx.db, p.character)?.name ?? ''
}

/**
 * 로그 한 줄. 화면은 t(종류)로 아이콘·애니메이션을 고르고, 돌려보기는 n(순번)으로 단계와 맞춘다.
 */
export function log(ctx, msg, data = {}) {
  ctx.s.log.push({ n: ctx.s.log.length + 1, turn: ctx.s.turn?.number ?? 0, round: ctx.s.round ?? 0, msg: fixJosa(msg), ...data })
}

/** 대기 항목·토큰 등에 붙이는 일련번호 */
export function nextId(ctx) {
  ctx.s.seq = (ctx.s.seq ?? 0) + 1
  return ctx.s.seq
}

// ── 카드 판별 ──
export const isShotCard = (card) => card?.effects?.some((e) => e.kind === 'attack' && e.countsAsShot) ?? false
/** 녹색(일시적) 장비: 내 앞에 놓았다가 다음 차례부터 버려서 효과를 쓴다. 손패에 있을 때는 빗나감!·회복 등으로 치지 않는다 */
export const isTemporaryEquip = (card) => card?.type === 'equipment' && card.equip?.slot === 'temporary'
export const isDodgeCard = (card) => !isTemporaryEquip(card) && (card?.effects?.some((e) => e.kind === 'dodge') ?? false)
export const isLifesaverCard = (card) => card?.effects?.some((e) => e.kind === 'heal' && e.lifesaver) ?? false
export const isGatlingCard = (card) => !isTemporaryEquip(card) && (card?.effects?.some((e) => e.kind === 'attack_all' && e.respondWith === 'dodge') ?? false)
export const isHealCard = (card) => !isTemporaryEquip(card) && (card?.effects?.some((e) => e.kind === 'heal') ?? false)
/** 결속·상태 카드: 플레이 영역을 벗어나면 버림 더미가 아니라 결속 더미로 돌아간다 */
export const isPileCard = (card) => card?.type === 'bond' || card?.type === 'status'

// ── 캐릭터 ──
export const charIdOf = (ctx, i) => cardOf(ctx.db, ctx.s.players[i]?.character)?.id
/**
 * i 가 그 학생의 능력을 가졌는지 (short = 'hina' → char-hina).
 * 미도리 스케치: 고른 캐릭터의 능력을 다음 차례가 시작할 때까지 쓴다 (player.sketch = 'hina')
 */
export const isChar = (ctx, i, short) =>
  i != null && (charIdOf(ctx, i) === `char-${short}` || (ctx.s.players[i]?.sketch === short && charIdOf(ctx, i) === 'char-midori'))
/** 그 학생으로 살아 있는 플레이어 번호 (없으면 -1) */
export const findChar = (ctx, short) => ctx.s.players.findIndex((p) => p.alive && isChar(ctx, p.index, short))

const skillCache = new WeakMap()
/** 캐릭터 카드 id → 스킬 카드 (능력 + EX) */
export function skillCardOf(db, charId) {
  let m = skillCache.get(db)
  if (!m) {
    m = new Map()
    for (const c of db.cardsById.values()) if (c.type === 'skill') m.set(c.character, c)
    skillCache.set(db, m)
  }
  return m.get(charId) ?? null
}

// ── AP·라운드 ──
/** AP 최대치: 누구나 6. 쓰지 않은 AP는 다음 차례로 남는다 (최대치까지) */
export const AP_MAX = 6
/** 이즈나 닌닌!: 두루마리 최대 장수 */
export const SCROLL_MAX = 4
export const apMaxOf = () => AP_MAX
export const apMax = () => AP_MAX
/**
 * AP는 EX 스킬에만 쓴다 (카드에는 비용이 없음). 게임은 AP 0으로 시작하고,
 * 내 차례가 시작할 때 +1, 생명력을 1 잃을 때마다 +1 (최대 6).
 */
export const AP_PER_TURN = 1
export const apGainOf = () => AP_PER_TURN

export function gainAp(ctx, i, n) {
  const p = ctx.s.players[i]
  p.ap = Math.min(apMax(ctx), p.ap + n)
}

// ── 플레이어 ──
export const alivePlayers = (s) => s.players.filter((p) => p.alive)

/** i 다음(시계 방향)으로 살아 있는 플레이어 */
export function nextAlive(s, i) {
  const n = s.players.length
  for (let k = 1; k <= n; k++) {
    const j = (i + k) % n
    if (s.players[j].alive) return j
  }
  return i
}

/** i 이전(반시계 방향)으로 살아 있는 플레이어 */
export function prevAlive(s, i) {
  const n = s.players.length
  for (let k = 1; k <= n; k++) {
    const j = (i - k + n * 2) % n
    if (s.players[j].alive) return j
  }
  return i
}

/** i 다음부터 한 바퀴, 살아 있는 다른 플레이어들 (좌석 순) */
export function othersInOrder(s, i) {
  const out = []
  for (let j = nextAlive(s, i); j !== i; j = nextAlive(s, j)) out.push(j)
  return out
}

export function removeFromHand(p, copyId) {
  const idx = p.hand.indexOf(copyId)
  if (idx < 0) fail('손패에 없는 카드입니다.')
  p.hand.splice(idx, 1)
}

export function removeFromPlay(p, copyId) {
  const idx = p.inPlay.indexOf(copyId)
  if (idx < 0) return false
  p.inPlay.splice(idx, 1)
  p.timed = (p.timed ?? []).filter((x) => x.copyId !== copyId)
  p.flipped = (p.flipped ?? []).filter((x) => x.copyId !== copyId)
  return true
}

/**
 * 카드를 버린다. 결속·상태 카드는 결속 더미로 돌아가고, 페로로 인형이 버려지면 히후미가 1장 뽑는다.
 * 손패·앞에서 떼어 내는 일은 부른 쪽이 먼저 한다.
 */
// ── 와카모 홍화: 손패에 넣는 방해 카드. 손패에서 사용하거나 버리면 가지고 있던 플레이어가 피해 1 ──
export const HONGWHA = 'status-hongwha'
/** 누가 어떤 홍화를 들고 있는지 (버릴 때 이미 손패에서 빠져 있으므로 미리 기록) */
export function trackHongwha(ctx) {
  const s = ctx.s
  const at = {}
  for (const p of s.players) for (const c of p.hand) if (cardOf(ctx.db, c)?.id === HONGWHA) at[c] = p.index
  s.hongwhaAt = at
}

export function discardCard(ctx, copyId) {
  const s = ctx.s
  const card = cardOf(ctx.db, copyId)
  if (card?.id === HONGWHA) {
    // 게임에서 뺀다 (홍화 더미로 돌아가 다시 쓰일 수 있음). 산 플레이어가 들고 있던 것이면 피해 1 예약
    s.bondPile.push(copyId)
    const holder = s.hongwhaAt?.[copyId]
    if (holder != null) {
      delete s.hongwhaAt[copyId]
      if (s.players[holder]?.alive) s.hongwhaHits = [...(s.hongwhaHits ?? []), holder]
    }
    return
  }
  if (!isPileCard(card)) {
    s.discard.push(copyId)
    return
  }
  s.bondPile.push(copyId)
}

/** 앞에 놓인 카드를 떼어 내 버린다 */
export function discardFromPlay(ctx, i, copyId) {
  // 빛의 검: 슈퍼노바는 버릴 수 없다 (전투 불능일 때 치우는 것은 damage.js 에서 따로)
  if (cardOf(ctx.db, copyId)?.id === 'bond-supernova' && ctx.s.players[i].alive) return
  if (removeFromPlay(ctx.s.players[i], copyId)) discardCard(ctx, copyId)
}

/** 결속 더미에서 그 카드 id 의 사본 하나를 꺼낸다 (없으면 null) */
export function takeFromPile(ctx, cardId) {
  // 모모이가 복사한 EX는 원래 캐릭터의 결속 카드를 가져오지 않는다 (능력과 연계하는 기믹은 따라오지 않음)
  if (ctx.copying && ctx.db.cardsById.get(cardId)?.type === 'bond') return null
  const pile = ctx.s.bondPile
  const idx = pile.findIndex((copyId) => cardOf(ctx.db, copyId)?.id === cardId)
  return idx < 0 ? null : pile.splice(idx, 1)[0]
}

/** 차례가 끝나도 남는 상태 카드: 표식(뱅!에 명중하면 버림), 은신(다음 자기 차례가 시작할 때 버림) */
const LASTING_STATUS = new Set(['status-mark', 'status-stealth'])

/**
 * 상태 카드(혼란·공포)를 놓는다. 다음 자기 차례가 끝나면 버린다. 이미 같은 상태면 놓지 않는다.
 * by = 그 상태를 건 능력 ("카요코 무서운 얼굴") — 로그 앞에 붙임
 */
export function placeStatus(ctx, t, cardId, by) {
  const tp = ctx.s.players[t]
  if (tp.inPlay.some((c) => cardOf(ctx.db, c)?.id === cardId)) return false
  // 상태 카드는 버리면 결속 더미로 돌아오고, 최대 인원(7)만큼 있어 사실상 장수 제한이 없다
  const copyId = takeFromPile(ctx, cardId)
  if (!copyId) return false
  tp.inPlay.push(copyId)
  if (!LASTING_STATUS.has(cardId)) tp.timed = [...(tp.timed ?? []), { copyId, turn: ctx.s.turn.number }]
  log(ctx, `${by ? `${by}: ` : ''}${nameOf(ctx, t)}이(가) ${cardLabel(ctx, copyId)} 상태에 빠졌다.`, { t: 'status', player: t, copyId })
  return true
}

/** 은신 상태인지 (대상 지정 효과의 대상이 되지 않음) */
export const isStealthed = (ctx, i) => ctx.s.players[i]?.inPlay.some((c) => cardOf(ctx.db, c)?.id === 'status-stealth') ?? false

/** 은신 상태가 된다 */
export function becomeStealthed(ctx, i, by) {
  if (!ctx.s.players[i]?.alive) return false
  return placeStatus(ctx, i, 'status-stealth', by)
}

/** 방해 카드(정화로 없앨 수 있는 카드): 은신을 뺀 상태 카드와 감옥·다이너마이트 */
export function hindranceCardsOf(ctx, t) {
  return ctx.s.players[t].inPlay.filter((c) => {
    const card = cardOf(ctx.db, c)
    return (card?.type === 'status' && card.id !== 'status-stealth') || card?.equip?.slot === 'status'
  })
}

/** 정화: 방해 카드 1장을 없앤다 (copyId 를 주지 않으면 가장 해로운 것부터). 없앴으면 그 카드 */
const HINDRANCE_ORDER = ['eq-bomb', 'eq-detention', 'status-confusion', 'status-fear', 'status-mark']
export function purify(ctx, t, copyId, by) {
  const list = hindranceCardsOf(ctx, t)
  const rank = (c) => {
    const k = HINDRANCE_ORDER.indexOf(cardOf(ctx.db, c)?.id)
    return k < 0 ? 99 : k
  }
  const pick = copyId ?? [...list].sort((a, b) => rank(a) - rank(b))[0]
  if (!pick || !list.includes(pick)) return null
  log(ctx, `${by ? `${by}: ` : ''}${nameOf(ctx, t)} 정화: ${cardLabel(ctx, pick)}을(를) 없앱니다.`, { t: 'dispel', player: t, copyId: pick })
  discardFromPlay(ctx, t, pick)
  return pick
}

export const hasCardInPlay = (ctx, i, cardId) => ctx.s.players[i].inPlay.some((c) => cardOf(ctx.db, c)?.id === cardId)

/** 소진된(뒤집힌) 카드인지. 소진된 카드는 쓸 수 없고 효과도 없다 (그 플레이어의 다음 차례가 끝나면 앞면) */
export const isExhausted = (ctx, i, copyId) => (ctx.s.players[i].flipped ?? []).some((x) => x.copyId === copyId)

/** 앞에 놓인 그 카드 중 소진되지 않은 것들 */
export const readyInPlay = (ctx, i, cardId) =>
  ctx.s.players[i].inPlay.filter((c) => cardOf(ctx.db, c)?.id === cardId && !isExhausted(ctx, i, c))

/** 플레이어 앞에 놓인 카드 중 조건에 맞는 것 */
export function findInPlay(ctx, i, pred) {
  return ctx.s.players[i].inPlay.find((copyId) => pred(cardOf(ctx.db, copyId)))
}

// ── 덱 ──
/** 덱 맨 위 1장. 덱이 비면 버림 더미를 섞어 새 덱을 만든다. 둘 다 비면 null */
export function drawCard(ctx) {
  const s = ctx.s
  if (s.deck.length === 0) {
    if (s.discard.length === 0) return null
    s.deck = shuffleInPlace(s, s.discard)
    s.discard = []
    log(ctx, '덱이 비어 버림 더미를 섞어 새 덱을 만들었습니다.', { t: 'reshuffle' })
  }
  return s.deck.pop()
}

export function drawTo(ctx, i, n) {
  let drawn = 0
  for (; drawn < n; drawn++) {
    const copyId = drawCard(ctx)
    if (!copyId) break
    ctx.s.players[i].hand.push(copyId)
  }
  return drawn
}

/** 손패에서 무작위 1장 (없으면 null) */
export function randomHandCard(ctx, i) {
  const p = ctx.s.players[i]
  if (!p.hand.length) return null
  return p.hand.splice(randomInt(ctx.s, p.hand.length), 1)[0]
}

// ── 장착 효과 ──
/**
 * 그 카드의 장착 효과가 지금 적용되는지.
 * 아즈사의 EX 스킬(모든 장착 카드를 없는 것처럼) 동안, 또는 소진된(뒤집힌) 카드는 효과가 없다.
 * 상태 카드(감옥·다이너마이트·혼란·공포)는 장착 카드가 아니라서 영향을 받지 않는다.
 */
export function equipActive(ctx, i, copyId) {
  const card = cardOf(ctx.db, copyId)
  if (card?.type === 'status' || card?.equip?.slot === 'status') return true
  if (isExhausted(ctx, i, copyId)) return false
  if (!card?.equip) return true
  // 아즈사 모든 것은 헛되도다: 아즈사의 차례에는 다른 플레이어의 장착 카드가 없는 것처럼 된다
  const tp = ctx.s.turn?.player
  if (tp != null && tp !== i && ctx.s.players[tp]?.alive && isChar(ctx, tp, 'azusa')) return false
  return true
}

/** 지금 효과가 있는 장착 카드들의 equip */
export const equipOf = (ctx, i) =>
  ctx.s.players[i].inPlay.filter((copyId) => equipActive(ctx, i, copyId)).map((copyId) => cardOf(ctx.db, copyId).equip ?? {})

// ── 거리·사거리 ──
/** a 가 b 를 볼 때의 거리 (살아 있는 플레이어 기준 좌석 거리 + 장비·능력 보정, 최소 1) */
export function distance(ctx, a, b) {
  // 은신한 자리는 탈락한 자리처럼 건너뛴다 (재는 두 사람 자신은 빼지 않음)
  const seats = alivePlayers(ctx.s).map((p) => p.index).filter((j) => j === a || j === b || !isStealthed(ctx, j))
  const ia = seats.indexOf(a)
  const ib = seats.indexOf(b)
  const d = Math.abs(ia - ib)
  const base = Math.min(d, seats.length - d)
  const fromB = equipOf(ctx, b).reduce((sum, eq) => sum + (eq.distanceFromOthers ?? 0), 0)
  const toA = equipOf(ctx, a).reduce((sum, eq) => sum + (eq.distanceToOthers ?? 0), 0)
  // 히후미: 앞에 페로로 인형이 없으면 다른 플레이어가 나를 볼 때 +1
  const peroro = isChar(ctx, b, 'hifumi') && !readyInPlay(ctx, b, 'bond-peroro').length ? 1 : 0
  return Math.max(1, base + fromB + toA + peroro)
}

/** 앞에 놓인 무기 (효과 여부와 상관없이) */
export function weaponOf(ctx, i) {
  return findInPlay(ctx, i, (c) => c.equip?.slot === 'weapon')
}

/** 효과가 있는 무기 카드 id (없으면 null) */
export function activeWeaponId(ctx, i) {
  const w = weaponOf(ctx, i)
  return w && equipActive(ctx, i, w) ? cardOf(ctx.db, w).id : null
}

/** 무기가 없으면(또는 효과가 없으면) 사거리 1 */
export function rangeOf(ctx, i) {
  const w = weaponOf(ctx, i)
  return w && equipActive(ctx, i, w) ? cardOf(ctx.db, w).equip.range : 1
}

export const inRange = (ctx, i, t) => distance(ctx, i, t) <= rangeOf(ctx, i)

export function hasUnlimitedShots(ctx, i) {
  return equipOf(ctx, i).some((eq) => eq.unlimitedAttacks)
}

// ── 판정 (주사위) ──
/**
 * 주사위를 check.dice 개(1~3) 굴려 check.match 조건에 맞는지 돌려준다. 눈은 시드 RNG 로 정해진다.
 * opts.want = 굴린 플레이어가 바라는 결과 (기본 true = 조건에 맞기). 아스나는 바라지 않는 결과면 행운을 버리고 다시 굴린다.
 */
export function runCheck(ctx, i, check, label, opts = {}) {
  const n = diceCountOf(check)
  const extra = opts.extra ?? 0 // 더 굴리는 주사위 (그만큼 빼고 판정 — 가장 유리하게)
  const roll = () => Array.from({ length: n + extra }, () => rollDie(ctx.s))
  const judge = (d) => (extra ? combos(d, n).some((c) => matchDice(check.match, c)) : matchDice(check.match, d))
  gainLuck(ctx, i)
  let dice = roll()
  let ok = judge(dice)
  const want = opts.want ?? true
  const say = (d, k) =>
    log(ctx, `${nameOf(ctx, i)} ${label} 판정${extra ? ` (주사위 ${extra}개 더, ${extra}개 빼고)` : ''}: 🎲 ${d.join(' · ')} → ${k ? '성공' : '실패'}`, {
      t: 'check',
      player: i,
      label,
      dice: d,
      ok: k,
    })
  say(dice, ok)
  while (ok !== want && spendLuck(ctx, i)) {
    dice = roll()
    ok = judge(dice)
    say(dice, ok)
  }
  afterRoll(ctx, i, dice)
  return ok
}

/** 아스나: 주사위를 굴리기 전에 결속 더미에서 행운 1장을 가져와 앞에 놓는다 */
function gainLuck(ctx, i) {
  if (!isChar(ctx, i, 'asuna') || !ctx.s.players[i].alive) return
  const copyId = takeFromPile(ctx, 'bond-luck')
  if (!copyId) return
  ctx.s.players[i].inPlay.push(copyId)
  log(ctx, `${nameOf(ctx, i)} 앞에 행운을 놓습니다.`, { t: 'place', player: i, copyId })
}

/** 아스나: 앞의 행운 1장을 버리고 다시 굴린다. 버렸으면 true */
function spendLuck(ctx, i) {
  if (!isChar(ctx, i, 'asuna') || !ctx.s.players[i].alive) return false
  const [copyId] = readyInPlay(ctx, i, 'bond-luck')
  if (!copyId) return false
  discardFromPlay(ctx, i, copyId)
  log(ctx, `${nameOf(ctx, i)} 행운을 버리고 주사위를 다시 굴립니다.`, { t: 'ability', player: i, copyId })
  return true
}

/** 배열에서 k개를 고르는 모든 조합 */
function combos(arr, k) {
  if (k === 0) return [[]]
  if (arr.length < k) return []
  const [x, ...rest] = arr
  return [...combos(rest, k - 1).map((c) => [x, ...c]), ...combos(rest, k)]
}

/** 결과 판단 없이 주사위만 굴리고 기록한다. result = 화면에 띄울 결과 문구 */
export function rollDice(ctx, i, n, label, describe, good) {
  gainLuck(ctx, i)
  const roll = () => {
    const dice = Array.from({ length: n }, () => rollDie(ctx.s))
    const result = describe ? describe(dice) : ''
    log(ctx, `${nameOf(ctx, i)} ${label}: 🎲 ${dice.join(' · ')}${result ? ` → ${result}` : ''}`, { t: 'check', player: i, label, dice, result })
    return dice
  }
  let dice = roll()
  // good = 굴린 플레이어에게 좋은 결과인지. 아스나는 아니면 행운을 버리고 다시 굴린다
  while (good && !good(dice) && spendLuck(ctx, i)) dice = roll()
  afterRoll(ctx, i, dice)
  return dice
}

/**
 * 주사위를 굴린 뒤 (판정 결과를 정한 뒤)
 *   무츠키 신나게 가볼까?: 누가 굴리든 내 손패가 5장 이하면 1장 (한 번 굴릴 때 1장)
 *   코유키 기적을 믿나요?: 내가 굴린 주사위마다 눈에 따라 추가 효과 (눈이 작은 것부터)
 */
export const rollHooks = { koyuki: null }
/** 차례가 끝날 때 끼어드는 능력 (이즈나 닌닌!). true 를 돌려주면 고르기가 끝난 뒤 finishEndTurn 으로 이어간다 */
export const endHooks = { izuna: null }
function afterRoll(ctx, i, dice) {
  const s = ctx.s
  for (const p of s.players) {
    if (!p.alive || !isChar(ctx, p.index, 'mutsuki') || p.hand.length > 5) continue
    const n = drawTo(ctx, p.index, 1)
    if (n) log(ctx, `${nameOf(ctx, p.index)} 신나게 가볼까?: 카드 1장을 뽑습니다.`, { t: 'draw', player: p.index, count: 1 })
  }
  if (i != null && s.players[i]?.alive && isChar(ctx, i, 'koyuki') && rollHooks.koyuki) rollHooks.koyuki(ctx, i, [...dice].sort((a, b) => a - b))
}

export const isEven = (v) => v % 2 === 0
