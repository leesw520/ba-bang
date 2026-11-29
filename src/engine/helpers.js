/**
 * 엔진 공용 도우미. 모든 함수는 ctx = { s: 작업 중인 상태(복사본), db: 카드 데이터 } 를 받는다.
 * db = { cardsById: Map, printsBySerial: Map }
 */
import { shuffleInPlace } from './rng.js'

export class RuleError extends Error {
  constructor(message) {
    super(message)
    this.name = 'RuleError'
  }
}

/** 규칙 위반: 행동을 거부한다 (상태는 바뀌지 않음) */
export function fail(message) {
  throw new RuleError(message)
}

export const printOf = (db, serial) => db.printsBySerial.get(serial)
export const cardOf = (db, serial) => {
  const print = db.printsBySerial.get(serial)
  return print ? db.cardsById.get(print.card) : undefined
}

const SUIT_SYMBOL = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' }

export function cardLabel(ctx, serial) {
  const card = cardOf(ctx.db, serial)
  const print = printOf(ctx.db, serial)
  return print?.suit ? `${card.name}(${print.rank}${SUIT_SYMBOL[print.suit]})` : card.name
}

export function nameOf(ctx, i) {
  const p = ctx.s.players[i]
  return `P${i + 1} ${cardOf(ctx.db, p.character)?.name ?? ''}`.trim()
}

export function log(ctx, msg, data = {}) {
  ctx.s.log.push({ n: ctx.s.log.length + 1, turn: ctx.s.turn?.number ?? 0, msg, ...data })
}

// ── 카드 판별 ──
export const isShotCard = (card) => card?.effects?.some((e) => e.kind === 'attack' && e.countsAsShot) ?? false
export const isDodgeCard = (card) => card?.effects?.some((e) => e.kind === 'dodge') ?? false
export const isLifesaverCard = (card) => card?.effects?.some((e) => e.kind === 'heal' && e.lifesaver) ?? false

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

/** i 다음부터 한 바퀴, 살아 있는 다른 플레이어들 (좌석 순) */
export function othersInOrder(s, i) {
  const out = []
  for (let j = nextAlive(s, i); j !== i; j = nextAlive(s, j)) out.push(j)
  return out
}

export function removeFromHand(p, serial) {
  const idx = p.hand.indexOf(serial)
  if (idx < 0) fail('손패에 없는 카드입니다.')
  p.hand.splice(idx, 1)
}

export function removeFromPlay(p, serial) {
  const idx = p.inPlay.indexOf(serial)
  if (idx < 0) return false
  p.inPlay.splice(idx, 1)
  return true
}

/** 플레이어 앞에 놓인 카드 중 조건에 맞는 것 */
export function findInPlay(ctx, i, pred) {
  return ctx.s.players[i].inPlay.find((serial) => pred(cardOf(ctx.db, serial)))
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
    const serial = drawCard(ctx)
    if (!serial) break
    ctx.s.players[i].hand.push(serial)
  }
  return drawn
}

// ── 거리·사거리 ──
const equipOf = (ctx, i) => ctx.s.players[i].inPlay.map((serial) => cardOf(ctx.db, serial).equip ?? {})

/** a 가 b 를 볼 때의 거리 (살아 있는 플레이어 기준 좌석 거리 + 장비 보정, 최소 1) */
export function distance(ctx, a, b) {
  const seats = alivePlayers(ctx.s).map((p) => p.index)
  const ia = seats.indexOf(a)
  const ib = seats.indexOf(b)
  const d = Math.abs(ia - ib)
  const base = Math.min(d, seats.length - d)
  const fromB = equipOf(ctx, b).reduce((sum, eq) => sum + (eq.distanceFromOthers ?? 0), 0)
  const toA = equipOf(ctx, a).reduce((sum, eq) => sum + (eq.distanceToOthers ?? 0), 0)
  return Math.max(1, base + fromB + toA)
}

export function weaponOf(ctx, i) {
  return findInPlay(ctx, i, (c) => c.equip?.slot === 'weapon')
}

/** 무기가 없으면 사거리 1 */
export function rangeOf(ctx, i) {
  const w = weaponOf(ctx, i)
  return w ? cardOf(ctx.db, w).equip.range : 1
}

export function hasUnlimitedShots(ctx, i) {
  return equipOf(ctx, i).some((eq) => eq.unlimitedAttacks)
}

// ── 판정 (뱅의 "Draw!") ──
/** 덱 맨 위를 펼쳐 버림 더미에 놓고, 조건에 맞는지 돌려준다 */
export function runCheck(ctx, i, check, label) {
  const serial = drawCard(ctx)
  if (!serial) {
    log(ctx, `${nameOf(ctx, i)} ${label} 판정: 펼칠 카드가 없어 실패`, { t: 'check', player: i, ok: false })
    return false
  }
  ctx.s.discard.push(serial)
  const print = printOf(ctx.db, serial)
  const m = check.match ?? {}
  const ok = (!m.suits || m.suits.includes(print.suit)) && (!m.ranks || m.ranks.includes(print.rank))
  log(ctx, `${nameOf(ctx, i)} ${label} 판정: ${cardLabel(ctx, serial)} → ${ok ? '성공' : '실패'}`, {
    t: 'check',
    player: i,
    serial,
    ok,
  })
  return ok
}
