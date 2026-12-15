/** 카드 정의·덱 데이터 형식 검사. 순수 함수. 규칙은 docs/CARD_SCHEMA.md 참고. */
import { MATCH_KEYS, MAX_DICE, MIN_DICE } from '../engine/dice.js'
import { KEYWORD_RULES } from './keywords.js'

export const CARD_TYPES = ['character', 'role', 'action', 'equipment', 'skill', 'bond', 'status']
/** 덱 밖에서 따로 쓰는 카드: 스킬 카드(능력 + EX), 결속 카드(캐릭터 전용), 상태 카드 */
export const EXTRA_TYPES = ['skill', 'bond', 'status']
/** 결속 카드 쓰는 법: temporary(일시적 — 버리며 사용) / equip(장착 — 앞에 놓고 유지). 카드의 태그로 표시 */
export const BOND_USES = ['temporary', 'equip']
/** 효과 적용 단계 코드 (차례 T, 카드·EX 사용 U, 공격 B, 피해 D, 판정 J, 회복 H) */
export const PHASE_CODES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'U0', 'U1', 'U2', 'U3', 'U4', 'U5', 'B1', 'B2', 'B3', 'B4', 'D1', 'D2', 'D3', 'D4', 'D5', 'J', 'H']
export const EX_KINDS = ['attack', 'status', 'defense', 'utility']
export const ROLE_KINDS = ['leader', 'guard', 'outlaw', 'renegade']
export const EFFECT_KINDS = ['attack', 'attack_all', 'dodge', 'heal', 'draw', 'steal', 'force_discard', 'duel', 'general_store', 'force_discard_all']
export const EQUIP_SLOTS = ['weapon', 'gear', 'status', 'temporary']
export const CHECK_OUTCOMES = ['dodge', 'discard_self', 'skip_turn', 'damage', 'pass_left']
export const MIN_PLAYERS = 4
export const MAX_PLAYERS = 7

/** 카드 효과 아이콘 이름 (content/images/icons/<이름>.png). 카드의 icons 줄과 글자 속 {이름} 에 쓴다 */
export const ICON_NAMES = ['inRange', 'bang', 'evade', 'heal', 'duel', 'cover', 'cloud', 'dice', 'one', 'others', 'everyone', 'beam', 'fear', 'shield', 'reload', 'stunned', 'summon', 'immortal', 'dispel', 'fury', 'luck', 'taunt', 'mark']
const INLINE_ICON_RE = /\{([a-zA-Z]+)\}/g

function validateRichText(at, field, text, err) {
  for (const [, name] of text.matchAll(INLINE_ICON_RE))
    if (!ICON_NAMES.includes(name)) err(`${at}: ${field}의 {${name}}은 알 수 없는 아이콘입니다 (${ICON_NAMES.join('·')})`)
  if ((text.match(/\*\*/g) ?? []).length % 2) err(`${at}: ${field}의 **강조** 표시가 짝이 맞지 않습니다`)
}

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
/** 카드 코드: 영문 대문자 1자 + 숫자 2자리 (P01, C01, R01 …) */
export const CODE_RE = /^[A-Z][0-9]{2}$/
/**
 * 시리얼 = 일러스트 한 장: <카드 코드>-<묶음 이름(영문 소문자)>-<숫자 2~3자리> (P01-hoshino-02, P06-base-01).
 * 1번 그룹 = 카드 코드, 2번 그룹 = 묶음 이름 (보통 캐릭터 태그). 이미지 파일 이름이 곧 시리얼.
 */
export const SERIAL_RE = /^([A-Z][0-9]{2})-([a-z][a-z0-9]*)-([0-9]{2,3})$/
/** 묶음 = 같은 카드의 일러스트 모음 (대사·플레이버 텍스트·태그를 함께 씀): <카드 코드>-<묶음 이름> (P01-hoshino) */
export const GROUP_RE = /^([A-Z][0-9]{2})-([a-z][a-z0-9]*)$/
/** 시리얼 → 묶음 (P01-hoshino-02 → P01-hoshino) */
export const groupOfSerial = (serial) => serial.replace(/-[0-9]{2,3}$/, '')
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const isText = (v) => typeof v === 'string' && v.trim().length > 0
const PLAY_TYPES = ['action', 'equipment']

function validateCheck(check, at, err) {
  const m = check.match ?? {}
  if (!check.when) err(`${at}: check.when이 필요합니다`)
  const n = check.dice ?? 1
  if (!isInt(n, MIN_DICE, MAX_DICE)) err(`${at}: check.dice는 ${MIN_DICE}~${MAX_DICE} 정수여야 합니다`)
  for (const k of Object.keys(m))
    if (!MATCH_KEYS.includes(k)) err(`${at}: check.match에 알 수 없는 조건 "${k}" (${MATCH_KEYS.join('/')})`)
  for (const k of ['allOf', 'anyOf'])
    if (m[k] !== undefined && !(Array.isArray(m[k]) && m[k].length && m[k].every((v) => isInt(v, 1, 6))))
      err(`${at}: check.match.${k}는 1~6 눈의 배열이어야 합니다`)
  if (m.doubles !== undefined && (m.doubles !== true || n < 2)) err(`${at}: check.match.doubles는 주사위 2개 이상일 때 true만`)
  if (m.sumAtLeast !== undefined && !isInt(m.sumAtLeast, n, n * 6)) err(`${at}: check.match.sumAtLeast는 ${n}~${n * 6} 정수여야 합니다`)
  for (const o of [...(check.onMatch ?? []), ...(check.onMiss ?? [])])
    if (!CHECK_OUTCOMES.includes(o?.do)) err(`${at}: 알 수 없는 판정 결과 "${o?.do}"`)
}

function validateCard(card, err) {
  const at = `카드 ${card?.id ?? '(id 없음)'}`
  if (!card || typeof card !== 'object') return err(`${at}: 객체가 아닙니다`)
  if (!ID_RE.test(card.id ?? '')) err(`${at}: id는 영문 소문자·숫자·하이픈만 쓸 수 있습니다`)
  if (!CODE_RE.test(card.code ?? '')) err(`${at}: code는 영문 대문자 1자 + 숫자 2자리 (예: P01)`)
  if (!CARD_TYPES.includes(card.type)) err(`${at}: 알 수 없는 type "${card.type}"`)
  if (!isText(card.name)) err(`${at}: name이 비어 있습니다`)
  if (typeof card.text !== 'string') err(`${at}: text가 없습니다`)
  else validateRichText(at, 'text', card.text, err)
  if (card.keywords !== undefined) {
    if (!Array.isArray(card.keywords) || !card.keywords.length) err(`${at}: keywords는 키워드 이름의 배열이어야 합니다`)
    else for (const k of card.keywords) if (!KEYWORD_RULES[k]) err(`${at}: keywords의 "${k}"는 src/content/keywords.js 에 없는 키워드입니다`)
  }
  if (card.note !== undefined) {
    if (!isText(card.note)) err(`${at}: note(※ 보충 문구)는 비어 있지 않은 문자열이어야 합니다`)
    else validateRichText(at, 'note', card.note, err)
  }
  if (
    card.icons !== undefined &&
    !(Array.isArray(card.icons) && card.icons.length > 0 && card.icons.every((row) => Array.isArray(row) && row.length > 0))
  )
    err(`${at}: icons는 아이콘 이름 줄의 배열이어야 합니다 (예: [["inRange", "bang"]])`)
  else for (const name of (card.icons ?? []).flat()) if (!ICON_NAMES.includes(name)) err(`${at}: icons의 "${name}"은 알 수 없는 아이콘입니다`)
  if (card.details !== undefined && !(Array.isArray(card.details) && card.details.every(isText)))
    err(`${at}: details는 문장 문자열 배열이어야 합니다`)
  if (card.tags !== undefined && !(Array.isArray(card.tags) && card.tags.every(isText))) err(`${at}: tags는 문자열 배열이어야 합니다`)
  if (card.flavor !== undefined && !isText(card.flavor)) err(`${at}: flavor(플레이버 텍스트)는 비어 있지 않은 문자열이어야 합니다`)

  switch (card.type) {
    case 'character':
      if (!isInt(card.hp, 1, 6)) err(`${at}: hp는 1~6 정수여야 합니다`)
      if (card.student !== undefined && !isText(card.student)) err(`${at}: student는 학생 이름이어야 합니다`)
      for (const k of ['ability', 'exSkill'])
        if (card[k] !== undefined && !isText(card[k])) err(`${at}: ${k}는 비어 있지 않은 문장이어야 합니다 (미정이면 적지 않음)`)
      break
    case 'skill': {
      if (!isText(card.character)) err(`${at}: character(캐릭터 카드 id)가 필요합니다`)
      const block = (b, where) => {
        if (!b || typeof b !== 'object') return err(`${at}: ${where}가 객체가 아닙니다`)
        if (!isText(b.name)) err(`${at}: ${where}.name이 비어 있습니다`)
        if (!isText(b.timing)) err(`${at}: ${where}.timing이 비어 있습니다`)
        if (!(Array.isArray(b.lines) && b.lines.length && b.lines.every(isText))) err(`${at}: ${where}.lines는 문장 배열이어야 합니다`)
        if (b.limits !== undefined && !(Array.isArray(b.limits) && b.limits.every(isText))) err(`${at}: ${where}.limits는 문장 배열이어야 합니다`)
        if (b.icon !== undefined && !ICON_NAMES.includes(b.icon)) err(`${at}: ${where}.icon "${b.icon}"은 알 수 없는 아이콘입니다`)
        for (const ph of b.phases ?? []) if (!PHASE_CODES.includes(ph)) err(`${at}: ${where}.phases의 "${ph}"는 알 수 없는 단계입니다`)
      }
      if (card.ability !== undefined) block(card.ability, 'ability')
      if (card.ex !== undefined) {
        if (!Array.isArray(card.ex) || card.ex.length === 0) err(`${at}: ex는 EX 배열이어야 합니다 (미정이면 적지 않음)`)
        else
          card.ex.forEach((e, i) => {
            block(e, `ex[${i}]`)
            if (e?.ap !== 'X' && !isInt(e?.ap, 0, 9)) err(`${at}: ex[${i}].ap는 0~9 정수 또는 'X'여야 합니다`)
            if (!EX_KINDS.includes(e?.kind)) err(`${at}: ex[${i}].kind는 ${EX_KINDS.join('/')} 중 하나`)
            if (!isText(e?.slot)) err(`${at}: ex[${i}].slot(E1 등)이 필요합니다`)
          })
      }
      if (card.pending !== undefined && !isText(card.pending)) err(`${at}: pending(미정 메모)은 비어 있지 않은 문자열이어야 합니다`)
      break
    }
    case 'bond':
      if (!isText(card.owner)) err(`${at}: owner(캐릭터 카드 id)가 필요합니다`)
      if (!BOND_USES.includes(card.use)) err(`${at}: use는 ${BOND_USES.join('/')} 중 하나`)
      if (card.equip !== undefined && !((card.equip.slot === 'weapon' && isInt(card.equip.range, 1, 9)) || card.equip.slot === 'gear'))
        err(`${at}: 결속 장착 카드는 equip: { slot: "weapon", range: 1~9 } 또는 { slot: "gear", ... }`)
      if (card.use === 'temporary' && card.effects !== undefined && !(Array.isArray(card.effects) && card.effects.every((e) => EFFECT_KINDS.includes(e?.kind))))
        err(`${at}: effects의 kind를 확인하세요`)
      break
    case 'role':
      if (!ROLE_KINDS.includes(card.roleKind)) err(`${at}: roleKind는 ${ROLE_KINDS.join('/')} 중 하나`)
      if (!isText(card.goal)) err(`${at}: goal이 필요합니다`)
      break
    case 'action':
      if (card.cost !== undefined && !isInt(card.cost, 1, 3)) err(`${at}: cost(대가로 더 버릴 카드 수)는 1~3 정수여야 합니다`)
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
      if (eq?.slot === 'temporary') {
        if (!Array.isArray(card.effects) || card.effects.length === 0) err(`${at}: 일시적 장비는 effects가 필요합니다`)
        else card.effects.forEach((e, i) => { if (!EFFECT_KINDS.includes(e?.kind)) err(`${at}: effects[${i}] 알 수 없는 kind "${e?.kind}"`) })
      }
      break
    }
  }
}

function validateDeck(deck, cardsById, err, warn, serialExists) {
  const at = `덱 ${deck?.id ?? '(id 없음)'}`
  if (!ID_RE.test(deck?.id ?? '')) err(`${at}: id 형식이 잘못되었습니다`)
  if (!isText(deck?.name)) err(`${at}: name이 비어 있습니다`)

  const pc = deck?.playerCount
  if (!pc || !isInt(pc.min, MIN_PLAYERS, MAX_PLAYERS) || !isInt(pc.max, pc.min, MAX_PLAYERS))
    err(`${at}: playerCount는 ${MIN_PLAYERS}~${MAX_PLAYERS} 범위의 {min, max}여야 합니다`)

  /** 구역 하나 검사 → [카드, 장수] 목록 */
  const section = (key, allowed, optional = false) => {
    const list = Array.isArray(deck?.[key]) ? deck[key] : []
    if (list.length === 0 && !optional) err(`${at}: ${key}가 비어 있습니다`)
    const seen = new Set()
    const result = []
    for (const entry of list) {
      const card = cardsById.get(entry?.card)
      if (!card) {
        err(`${at}: ${key}에 없는 카드 "${entry?.card}"`)
        continue
      }
      if (seen.has(card.id)) err(`${at}: ${key}에 "${card.id}"가 두 번 들어 있습니다 (한 줄에 모아 주세요)`)
      seen.add(card.id)
      if (!allowed.includes(card.type)) err(`${at}: ${key}에 ${card.type} 카드 "${card.id}"는 넣을 수 없습니다`)
      if (!isInt(entry.count, 1, 99)) err(`${at}: "${card.id}"는 count(장수)가 필요합니다`)
      const n = entry.count ?? 0
      if (n > 99) err(`${at}: "${card.id}" 사본은 99장까지`)
      if (entry.stock !== undefined && (card.type !== 'status' || !isInt(entry.stock, n, 99))) err(`${at}: "${card.id}" stock(게임에 준비할 장수)은 상태 카드에만, count 이상 99 이하`)
      if (entry.serials !== undefined) {
        if (!Array.isArray(entry.serials)) err(`${at}: "${card.id}" serials는 시리얼 배열이어야 합니다`)
        else {
          // 같은 일러스트(시리얼)를 여러 장에 써도 된다
          for (const s of entry.serials) {
            if (s == null) continue // 확장을 더한 덱: 아직 고르지 않은 사본
            const m = SERIAL_RE.exec(s ?? '')
            if (!m || m[1] !== card.code) err(`${at}: "${card.id}" serials에 이 카드의 시리얼이 아닌 "${s}" (예: ${card.code}-base-01)`)
            else if (serialExists && !serialExists(s)) warn(`${at}: "${card.id}" 시리얼 ${s}의 이미지가 없습니다`)
          }
          if (entry.serials.length > n) warn(`${at}: ${card.code} ${card.name} 시리얼을 ${entry.serials.length}장 골랐는데 필요한 장수는 ${n}장 (앞의 ${n}장만 사용)`)
        }
      }
      result.push([card, n])
    }
    return result
  }
  section('playCards', PLAY_TYPES)
  const chars = section('characters', ['character'])
  const roles = section('roles', ['role'])
  section('extras', EXTRA_TYPES, true)

  const charCount = chars.reduce((a, [, n]) => a + n, 0)
  if (pc && charCount < pc.max) err(`${at}: 캐릭터 수(${charCount})가 최대 인원(${pc.max})보다 적습니다`)

  // 인원별 역할 구성이 덱의 역할 카드로 채워지는지
  const have = {}
  for (const [r, n] of roles) have[r.roleKind] = (have[r.roleKind] ?? 0) + n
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
 * @param {{cards: object[], decks: object[], hasSerials?: (card) => boolean, serialExists?: (serial) => boolean, artExists?: (art) => boolean, serialInfos?: object[], factions?: object[], students?: object[], orphanSerials?: string[]}} content
 */
export function validateContent({ cards, decks = [], hasSerials, serialExists, artExists, serialInfos = [], factions, students = [], orphanSerials = [] }) {
  const errors = []
  const warnings = []
  const err = (m) => errors.push(m)

  const cardsById = new Map()
  const codes = new Set()
  for (const card of cards) {
    validateCard(card, err)
    if (card?.id) {
      if (cardsById.has(card.id)) err(`카드 id 중복: "${card.id}"`)
      cardsById.set(card.id, card)
    }
    if (card?.code) {
      if (codes.has(card.code)) err(`카드 코드 중복: "${card.code}"`)
      codes.add(card.code)
    }
    if (hasSerials && card?.code && !hasSerials(card)) warnings.push(`카드 ${card.code} ${card.name}: 이미지(시리얼)가 없습니다 (npm run samples)`)
  }
  // 스킬 카드의 character, 결속 카드의 owner 는 있는 캐릭터 카드여야 함
  for (const c of cards) {
    const ref = c?.type === 'skill' ? c.character : c?.type === 'bond' ? c.owner : null
    if (ref && cardsById.get(ref)?.type !== 'character') err(`카드 ${c.id}: 캐릭터 카드 "${ref}"가 없습니다`)
  }
  for (const s of orphanSerials) warnings.push(`이미지 ${s}: 해당하는 카드 코드가 없습니다`)

  // 세력·학생 표 (content/factions.json)
  const factionIds = factions ? new Set(factions.map((f) => f.id)) : null
  if (factions) {
    if (factions.filter((f) => f.neutral).length > 1) err('세력: neutral(중립) 세력은 하나만')
    const names = new Set()
    for (const s of students) {
      if (!isText(s?.name)) err('학생: name이 비어 있습니다')
      else if (names.has(s.name)) err(`학생 "${s.name}"이 두 번 적혀 있습니다`)
      names.add(s?.name)
      if (!factionIds.has(s?.faction)) err(`학생 "${s?.name}": 없는 세력 "${s?.faction}"`)
    }
    for (const c of cards)
      if (c?.type === 'character' && c.student && !names.has(c.student)) err(`카드 ${c.id}: 학생 "${c.student}"가 content/factions.json 에 없습니다`)
  }

  // 일러스트 묶음 정보 (content/serials/): 형식·중복·태그·출처
  const infoSeen = new Set()
  for (const info of serialInfos) {
    const at = `묶음 정보 ${info?.group ?? '(없음)'}`
    const m = GROUP_RE.exec(info?.group ?? '')
    if (!m) {
      err(`${at}: group은 <카드 코드>-<묶음 이름(영문 소문자)> (예: P01-hoshino)`)
      continue
    }
    if (!codes.has(m[1])) err(`${at}: 카드 코드 ${m[1]}가 없습니다`)
    if (infoSeen.has(info.group)) err(`${at}: 두 번 적혀 있습니다`)
    infoSeen.add(info.group)
    if (info.tags !== undefined && !(Array.isArray(info.tags) && info.tags.every(isText))) err(`${at}: tags는 문자열 배열이어야 합니다`)
    if (info.name !== undefined && !isText(info.name)) err(`${at}: name은 비어 있지 않은 문자열이어야 합니다`)
    if (info.line !== undefined && !isText(info.line)) err(`${at}: line(대사)은 비어 있지 않은 문자열이어야 합니다`)
    if (info.flavor !== undefined && !isText(info.flavor)) err(`${at}: flavor는 비어 있지 않은 문자열이어야 합니다`)
    if (info.faction !== undefined && factionIds && !factionIds.has(info.faction)) err(`${at}: 없는 세력 "${info.faction}" (content/factions.json)`)
    if (info.credits !== undefined) {
      if (!info.credits || typeof info.credits !== 'object' || Array.isArray(info.credits)) err(`${at}: credits는 { "시리얼": "출처" } 형태여야 합니다`)
      else
        for (const [serial, credit] of Object.entries(info.credits)) {
          if (!SERIAL_RE.test(serial) || groupOfSerial(serial) !== info.group) err(`${at}: credits의 "${serial}"는 이 묶음의 시리얼이어야 합니다`)
          else if (artExists && !artExists(serial)) warnings.push(`${at}: 출처를 적은 시리얼 ${serial}의 이미지가 없습니다`)
          if (!isText(credit)) err(`${at}: credits["${serial}"] 출처가 비어 있습니다`)
        }
    }
  }

  const deckIds = new Set()
  for (const deck of decks) {
    validateDeck(deck, cardsById, err, (m) => warnings.push(m), serialExists)
    if (deckIds.has(deck?.id)) err(`덱 id 중복: "${deck.id}"`)
    deckIds.add(deck?.id)
  }
  return { errors, warnings }
}
