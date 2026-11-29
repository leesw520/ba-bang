/** 카드 정의·실물 카드(시리얼)·덱 데이터 형식 검사. 순수 함수. 규칙은 docs/CARD_SCHEMA.md 참고. */

export const CARD_TYPES = ['character', 'role', 'action', 'equipment']
export const ROLE_KINDS = ['leader', 'guard', 'outlaw', 'renegade']
export const EFFECT_KINDS = ['attack', 'attack_all', 'dodge', 'heal', 'draw', 'steal', 'force_discard', 'duel', 'general_store']
export const EQUIP_SLOTS = ['weapon', 'gear', 'status']
export const CHECK_OUTCOMES = ['dodge', 'discard_self', 'skip_turn', 'damage', 'pass_left']
export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs']
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const MIN_PLAYERS = 4
export const MAX_PLAYERS = 7

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SERIAL_RE = /^[A-Z0-9]+-[A-Z0-9]+$/
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const isText = (v) => typeof v === 'string' && v.trim().length > 0
const PLAY_TYPES = ['action', 'equipment']

function validateCheck(check, at, err) {
  const m = check.match ?? {}
  if (!check.when) err(`${at}: check.when이 필요합니다`)
  if (m.suits?.some((s) => !SUITS.includes(s))) err(`${at}: check.match.suits에 잘못된 무늬`)
  if (m.ranks?.some((r) => !RANKS.includes(r))) err(`${at}: check.match.ranks에 잘못된 숫자`)
  for (const o of [...(check.onMatch ?? []), ...(check.onMiss ?? [])])
    if (!CHECK_OUTCOMES.includes(o?.do)) err(`${at}: 알 수 없는 판정 결과 "${o?.do}"`)
}

function validateCard(card, err) {
  const at = `카드 ${card?.id ?? '(id 없음)'}`
  if (!card || typeof card !== 'object') return err(`${at}: 객체가 아닙니다`)
  if (!ID_RE.test(card.id ?? '')) err(`${at}: id는 영문 소문자·숫자·하이픈만 쓸 수 있습니다`)
  if (!CARD_TYPES.includes(card.type)) err(`${at}: 알 수 없는 type "${card.type}"`)
  if (!isText(card.name)) err(`${at}: name이 비어 있습니다`)
  if (typeof card.text !== 'string') err(`${at}: text가 없습니다`)

  switch (card.type) {
    case 'character':
      if (!isInt(card.hp, 1, 6)) err(`${at}: hp는 1~6 정수여야 합니다`)
      break
    case 'role':
      if (!ROLE_KINDS.includes(card.roleKind)) err(`${at}: roleKind는 ${ROLE_KINDS.join('/')} 중 하나`)
      if (!isText(card.goal)) err(`${at}: goal이 필요합니다`)
      break
    case 'action':
      if (!Array.isArray(card.effects) || card.effects.length === 0) err(`${at}: effects가 비어 있습니다`)
      else
        card.effects.forEach((e, i) => {
          if (!EFFECT_KINDS.includes(e?.kind)) err(`${at}: effects[${i}] 알 수 없는 kind "${e?.kind}"`)
        })
      break
    case 'equipment': {
      const eq = card.equip
      if (!eq || !EQUIP_SLOTS.includes(eq.slot)) err(`${at}: equip.slot은 ${EQUIP_SLOTS.join('/')} 중 하나`)
      else if (eq.slot === 'weapon' && !isInt(eq.range, 1, 9)) err(`${at}: 무기는 equip.range(1~9)가 필요합니다`)
      if (eq?.check) validateCheck(eq.check, at, err)
      break
    }
  }
}

function validatePrint(print, cardsById, err) {
  const at = `시리얼 ${print?.serial ?? '(없음)'}`
  if (!SERIAL_RE.test(print?.serial ?? '')) err(`${at}: serial은 영문 대문자·숫자와 하이픈 1개 (예: BS-P001)`)
  const card = cardsById.get(print?.card)
  if (!card) return err(`${at}: 없는 카드 "${print?.card}"`)
  if (PLAY_TYPES.includes(card.type)) {
    if (!SUITS.includes(print.suit)) err(`${at}: 플레이 카드는 suit(${SUITS.join('/')})가 필요합니다`)
    if (!RANKS.includes(print.rank)) err(`${at}: 플레이 카드는 rank(A,2~10,J,Q,K)가 필요합니다`)
  }
}

function validateDeck(deck, printsBySerial, cardsById, err) {
  const at = `덱 ${deck?.id ?? '(id 없음)'}`
  if (!ID_RE.test(deck?.id ?? '')) err(`${at}: id 형식이 잘못되었습니다`)
  if (!isText(deck?.name)) err(`${at}: name이 비어 있습니다`)

  const pc = deck?.playerCount
  if (!pc || !isInt(pc.min, MIN_PLAYERS, MAX_PLAYERS) || !isInt(pc.max, pc.min, MAX_PLAYERS))
    err(`${at}: playerCount는 ${MIN_PLAYERS}~${MAX_PLAYERS} 범위의 {min, max}여야 합니다`)

  const used = new Set()
  const section = (key, allowed) => {
    const list = Array.isArray(deck?.[key]) ? deck[key] : []
    if (list.length === 0) err(`${at}: ${key}가 비어 있습니다`)
    const result = []
    for (const serial of list) {
      if (used.has(serial)) err(`${at}: 시리얼 "${serial}"이 두 번 들어 있습니다`)
      used.add(serial)
      const print = printsBySerial.get(serial)
      if (!print) {
        err(`${at}: 없는 시리얼 "${serial}"`)
        continue
      }
      const card = cardsById.get(print.card)
      if (card && !allowed.includes(card.type)) err(`${at}: ${key}에 ${card.type} 카드 "${serial}"는 넣을 수 없습니다`)
      if (card) result.push(card)
    }
    return result
  }
  section('playCards', PLAY_TYPES)
  const chars = section('characters', ['character'])
  const roles = section('roles', ['role'])

  if (pc && chars.length < pc.max) err(`${at}: 캐릭터 수(${chars.length})가 최대 인원(${pc.max})보다 적습니다`)

  // 인원별 역할 구성이 덱의 역할 카드로 채워지는지
  const have = {}
  for (const r of roles) have[r.roleKind] = (have[r.roleKind] ?? 0) + 1
  for (let n = pc?.min ?? 0; n <= (pc?.max ?? -1); n++) {
    const setup = deck.roleSetup?.[n]
    if (!Array.isArray(setup)) {
      err(`${at}: roleSetup["${n}"]이 없습니다`)
      continue
    }
    if (setup.length !== n) err(`${at}: roleSetup["${n}"]의 역할 수(${setup.length})가 인원과 다릅니다`)
    if (!setup.includes('leader')) err(`${at}: roleSetup["${n}"]에 leader가 없습니다`)
    const need = {}
    for (const k of setup) need[k] = (need[k] ?? 0) + 1
    for (const [k, c] of Object.entries(need))
      if ((have[k] ?? 0) < c) err(`${at}: ${n}인 구성에 ${k} ${c}장이 필요한데 덱에는 ${have[k] ?? 0}장`)
  }
}

/**
 * @param {{cards: object[], prints: object[], decks: object[], hasImage?: (print) => boolean}} content
 */
export function validateContent({ cards, prints = [], decks = [], hasImage }) {
  const errors = []
  const warnings = []
  const err = (m) => errors.push(m)

  const cardsById = new Map()
  for (const card of cards) {
    validateCard(card, err)
    if (card?.id) {
      if (cardsById.has(card.id)) err(`카드 id 중복: "${card.id}"`)
      cardsById.set(card.id, card)
    }
  }

  const printsBySerial = new Map()
  const printed = new Set()
  for (const print of prints) {
    validatePrint(print, cardsById, err)
    if (printsBySerial.has(print?.serial)) err(`시리얼 중복: "${print.serial}"`)
    printsBySerial.set(print?.serial, print)
    printed.add(print?.card)
    if (hasImage && !hasImage(print)) warnings.push(`시리얼 ${print.serial}: 이미지가 없습니다 (npm run samples)`)
  }
  for (const id of cardsById.keys()) if (!printed.has(id)) warnings.push(`카드 ${id}: 시리얼(실물 카드)이 없습니다`)

  const deckIds = new Set()
  for (const deck of decks) {
    validateDeck(deck, printsBySerial, cardsById, err)
    if (deckIds.has(deck?.id)) err(`덱 id 중복: "${deck.id}"`)
    deckIds.add(deck?.id)
  }
  return { errors, warnings }
}
