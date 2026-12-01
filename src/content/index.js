/**
 * content/ 폴더의 카드 정의·덱·이미지를 빌드 시점에 모아 제공한다.
 *
 * - 카드 정의(card): 이름·효과 등 규칙. 카드 코드(code, 예: P01 = 뱅!)로 종류를 구분.
 * - 시리얼(serial): 같은 효과 카드의 개별 버전 한 장. `<카드 코드>-<3자리 번호>` (예: P01-001 = 호시노 버전 뱅!).
 *   이름·태그·대표 일러스트는 content/serials/*.json 에 적는다.
 * - 일러스트(art): 시리얼 하나의 그림 후보. 파일 이름 `<시리얼>-<번호>` (예: content/images/cards/P01-001-02.jpg).
 *   파일을 넣기만 하면 후보가 늘어나고, 그중 하나를 대표 일러스트(main)로 고른다.
 * - 세력(faction): 학교(아비도스·게헨나…). content/factions.json 에 세력 목록과 학생→세력·동아리 표.
 *   시리얼의 세력 = 시리얼 정보의 faction, 없으면 태그 속 학생 이름으로 찾음, 그래도 없으면 샬레(중립).
 *   카드 왼쪽 위 문양 자리에 세력 엠블럼(content/images/factions/<id>.png)을 그린다.
 * - 사본(copy): 덱에 실제로 들어가는 카드 한 장. 무늬·숫자를 가지며 게임 엔진은 사본 id(예: P01#07)로 카드를 다룬다.
 */
import { validateContent, SERIAL_RE, ART_RE } from './validate.js'

const cardFiles = import.meta.glob('/content/cards/*.json', { eager: true, import: 'default' })
const deckFiles = import.meta.glob('/content/decks/*.json', { eager: true, import: 'default' })
const serialFiles = import.meta.glob('/content/serials/*.json', { eager: true, import: 'default' })
const factionFile = Object.values(import.meta.glob('/content/factions.json', { eager: true, import: 'default' }))[0] ?? { factions: [], students: [] }
const imageFiles = import.meta.glob('/content/images/**/*.{png,webp,jpg,jpeg,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** "cards/P01-001" → url 형태의 색인 (확장자 무시) */
const images = {}
for (const [file, url] of Object.entries(imageFiles)) {
  const key = file.replace(/^\/content\/images\//, '').replace(/\.[^.]+$/, '')
  images[key] = url
}

export const cards = Object.values(cardFiles).flat()
export const cardsById = new Map(cards.map((c) => [c.id, c]))
export const cardsByCode = new Map(cards.map((c) => [c.code, c]))
export const decks = Object.values(deckFiles).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
/** 시리얼 정보 (개별 카드 이름·태그): [{ serial, name?, tags? }] */
export const serialInfos = Object.values(serialFiles).flat()
const serialInfoBy = new Map(serialInfos.map((s) => [s.serial, s]))

/** 세력(학교)과 학생 표 */
export const factions = factionFile.factions
export const factionsById = new Map(factions.map((f) => [f.id, f]))
export const students = factionFile.students
const studentsByName = new Map(students.map((s) => [s.name, s]))
export const NEUTRAL_FACTION = factions.find((f) => f.neutral)?.id ?? null

/** 세력 엠블럼 이미지 url */
export const factionEmblemOf = (id) => images[`factions/${id}`] ?? null

/** 캐릭터(학생) 초상화 url — 게임 자리 아이콘용. content/images/portraits/<위키 이름>.png */
export function portraitOf(card) {
  const s = card?.student ? studentsByName.get(card.student) : null
  return s ? (images[`portraits/${s.wiki.toLowerCase()}`] ?? null) : null
}

/** 시리얼 정보 → { faction, student, club } (faction 은 세력 id). 캐릭터 카드는 카드의 student 로도 찾음 */
function factionInfo(info, card) {
  const student = [...(info?.tags ?? []), card?.student].map((name) => studentsByName.get(name)).find(Boolean) ?? null
  const faction = info?.faction ?? student?.faction ?? NEUTRAL_FACTION
  return { faction, student: student?.name ?? null, club: student?.club ?? null }
}

/** 폴더(cards | samples)별 일러스트: 시리얼 → [{ art, url }] (번호순) */
function collectArts(folder) {
  const bySerial = new Map()
  for (const [key, url] of Object.entries(images)) {
    if (!key.startsWith(`${folder}/`)) continue
    const art = key.slice(folder.length + 1)
    const m = ART_RE.exec(art)
    if (!m) continue
    if (!bySerial.has(m[1])) bySerial.set(m[1], [])
    bySerial.get(m[1]).push({ art, url })
  }
  for (const list of bySerial.values()) list.sort((a, b) => a.art.localeCompare(b.art))
  return bySerial
}
const realArts = collectArts('cards')
const sampleArts = collectArts('samples')

/** 카드 코드 → 시리얼 목록 (실제 일러스트·샘플 일러스트·시리얼 정보 중 하나라도 있으면 시리얼) */
const serialIdsByCode = new Map()
for (const serial of [...realArts.keys(), ...sampleArts.keys(), ...serialInfos.map((s) => s.serial)]) {
  const m = SERIAL_RE.exec(serial ?? '')
  if (!m) continue
  if (!serialIdsByCode.has(m[1])) serialIdsByCode.set(m[1], new Set())
  serialIdsByCode.get(m[1]).add(serial)
}

/** 시리얼의 일러스트 후보: 실제 일러스트가 하나라도 있으면 그것만, 없으면 샘플 */
function artsOf(serial) {
  const real = realArts.get(serial)
  if (real?.length) return real.map((a) => ({ ...a, source: 'image' }))
  return (sampleArts.get(serial) ?? []).map((a) => ({ ...a, source: 'sample' }))
}

/**
 * 카드 종류의 시리얼 목록 (번호순). 시리얼 하나 = 같은 효과의 개별 카드 한 장 (예: 호시노 버전 뱅!)
 *   [{ serial, name, tags, allTags, arts: [{ art, url, source }], main }]
 *   name: 시리얼 정보의 이름, 없으면 카드 정의 이름 (예: "뱅!")
 *   tags: 시리얼 정보의 태그, allTags: 카드 정의 이름(카드군 태그) + tags
 *   arts: 이 카드의 일러스트 후보 (파일 이름 <시리얼>-<번호>, 예: P01-001-02). credit = 출처 (시리얼 정보의 credits)
 *   main: 대표 일러스트 이름 (시리얼 정보의 main, 없으면 첫 번째 일러스트)
 *   faction / student / club: 세력 id, 태그에서 찾은 학생 이름, 동아리 (세력은 없으면 샬레)
 */
export function serialsOf(card) {
  return [...(serialIdsByCode.get(card.code) ?? [])].sort().map((serial) => {
    const info = serialInfoBy.get(serial)
    const tags = info?.tags ?? []
    const arts = artsOf(serial).map((a) => ({ ...a, credit: info?.credits?.[a.art] ?? null }))
    const main = arts.some((a) => a.art === info?.main) ? info.main : arts[0]?.art ?? null
    return { serial, name: info?.name ?? card.name, tags, allTags: [card.name, ...tags.filter((x) => x !== card.name)], arts, main, ...factionInfo(info, card) }
  })
}

/** 대표 일러스트 (화면에서 바꾼 값 overrides[serial] 가 있으면 그것, null 이면 첫 번째) → { art, url, source } | undefined */
export function mainArtOf(s, overrides = {}) {
  const want = s.serial in overrides ? overrides[s.serial] : s.main
  return s.arts.find((a) => a.art === want) ?? s.arts[0]
}

/**
 * 게임에서 사본 한 장에 보여 줄 일러스트 → { art, url, source } | undefined
 * 사본 id 가 시리얼(예: P01-001)이면 그 시리얼의 대표 일러스트, 임시 id(예: P01#07)이면 카드군 첫 시리얼의 대표 일러스트.
 */
const serialsCache = new Map()
/** 사본 한 장이 어느 시리얼로 보이는지: 사본 id 가 시리얼이면 그것, 임시 id 면 그림이 있는 첫 시리얼 */
export function copySerialOf(copyId, card) {
  if (!card) return undefined
  if (!serialsCache.has(card.id)) serialsCache.set(card.id, serialsOf(card))
  const serials = serialsCache.get(card.id)
  return serials.find((x) => x.serial === copyId) ?? serials.find((x) => x.arts.length) ?? serials[0]
}
export function copyArtOf(copyId, card, overrides = {}) {
  const s = copySerialOf(copyId, card)
  return s ? mainArtOf(s, overrides) : undefined
}

/** 일러스트 파일 이름은 형식에 맞는데 그런 카드 코드가 없는 것 (오타 점검용) */
const orphanSerials = [...realArts.entries()]
  .filter(([serial]) => !cardsByCode.has(SERIAL_RE.exec(serial)[1]))
  .flatMap(([, l]) => l.map((a) => a.art))

export function backKindOf(card) {
  if (card.type === 'character') return 'character'
  if (card.type === 'role') return 'role'
  return 'play'
}

/** 뒷면: 실제 이미지 → 샘플 이미지 → null */
export function backImageOf(card) {
  const kind = backKindOf(card)
  return images[`backs/${kind}`] ?? images[`samples/back-${kind}`] ?? null
}

/** 지금 후보로 보이는 시리얼 전체 */
const knownSerials = new Set(cards.flatMap((c) => serialsOf(c).map((s) => s.serial)))
const knownArts = new Set([...realArts.values(), ...sampleArts.values()].flat().map((a) => a.art))

export const validation = validateContent({
  cards,
  decks,
  hasSerials: (card) => serialsOf(card).length > 0,
  serialExists: (serial) => knownSerials.has(serial),
  artExists: (art) => knownArts.has(art),
  serialInfos,
  factions,
  students,
  orphanSerials,
})

const SECTIONS = [
  ['play', 'playCards'],
  ['characters', 'characters'],
  ['roles', 'roles'],
]

/**
 * 덱을 사본 단위로 풀어서 돌려준다.
 * 각 구역은 { copies: [{ copyId, card, suit?, rank? }], groups: [{ card, copies, selected, note? }] } (card 는 카드 정의 객체).
 * selected = 덱에 넣기로 고른 시리얼 목록 (덱 JSON 의 serials). 필요 매수 = copies.length
 * 사본 id = 고른 시리얼 (순서대로). 아직 덜 골랐으면 `<카드 코드>#<순번 2자리>` 임시 id (예: P01#07)
 */
export function expandDeck(deck) {
  const out = {}
  for (const [name, key] of SECTIONS) {
    const groups = []
    for (const entry of deck[key] ?? []) {
      const card = cardsById.get(entry.card)
      if (!card) continue
      const specs = entry.copies ?? Array.from({ length: entry.count ?? 0 }, () => ({}))
      const selected = entry.serials ?? []
      const copies = specs.map((spec, i) => ({
        copyId: selected[i] ?? `${card.code}#${String(i + 1).padStart(2, '0')}`,
        card,
        ...(spec.suit ? { suit: spec.suit, rank: spec.rank } : {}),
      }))
      groups.push({ card, copies, selected, note: entry.note })
    }
    out[name] = { groups, copies: groups.flatMap((g) => g.copies) }
  }
  return out
}

/**
 * 게임 엔진에 넘길 덱과 db.
 * 엔진은 사본 id 목록과 { cardsById, copiesById } 만 안다 (copiesById 의 값은 { copyId, card: 카드 id, suit, rank }).
 */
export function gameSetupOf(deck) {
  const { play, characters, roles } = expandDeck(deck)
  const copiesById = new Map()
  for (const c of [...play.copies, ...characters.copies, ...roles.copies])
    copiesById.set(c.copyId, { copyId: c.copyId, card: c.card.id, suit: c.suit, rank: c.rank })
  return {
    db: { cardsById, copiesById },
    deck: {
      id: deck.id,
      name: deck.name,
      playerCount: deck.playerCount,
      roleSetup: deck.roleSetup,
      playCards: play.copies.map((c) => c.copyId),
      characters: characters.copies.map((c) => c.copyId),
      roles: roles.copies.map((c) => c.copyId),
    },
  }
}
