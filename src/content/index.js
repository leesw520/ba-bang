/**
 * content/ 폴더의 카드 정의·덱·이미지를 빌드 시점에 모아 제공한다.
 *
 * - 카드 정의(card): 이름·효과 등 규칙. 카드 코드(code, 예: P01 = 뱅!)로 종류를 구분.
 * - 시리얼(serial): 일러스트 한 장. 파일 이름 `<카드 코드>-<묶음 이름>-<번호>` (예: content/images/cards/P01-hoshino-02.jpg).
 *   한 카드 종류의 시리얼 전체가 그 카드의 일러스트 목록이고, 덱의 카드 한 장마다 이 목록에서 시리얼을 하나 고른다
 *   (같은 시리얼을 여러 장에 써도 됨).
 * - 묶음(group): `<카드 코드>-<묶음 이름>` (예: P01-hoshino). 보통 캐릭터 태그. 대사·플레이버 텍스트·태그·출처는
 *   content/serials/*.json 에 묶음 단위로 적는다. 대사(line)가 있으면 카드 앞면에 카드 이름 대신 보인다.
 * - 세력(faction): 학교(아비도스·게헨나…). content/factions.json 에 세력 목록과 학생→세력·동아리 표.
 *   시리얼의 세력 = 시리얼 정보의 faction, 없으면 태그 속 학생 이름으로 찾음, 그래도 없으면 샬레(중립).
 *   카드 왼쪽 위 문양 자리에 세력 엠블럼(content/images/factions/<id>.png)을 그린다.
 * - 사본(copy): 덱에 실제로 들어가는 카드 한 장. 무늬·숫자와 고른 시리얼을 가지며 게임 엔진은 사본 id(예: P01#07)로 카드를 다룬다.
 */
import { validateContent, SERIAL_RE, groupOfSerial } from './validate.js'

const cardFiles = import.meta.glob('/content/cards/*.json', { eager: true, import: 'default' })
const deckFiles = import.meta.glob('/content/decks/*.json', { eager: true, import: 'default' })
const serialFiles = import.meta.glob('/content/serials/*.json', { eager: true, import: 'default' })
const factionFile = Object.values(import.meta.glob('/content/factions.json', { eager: true, import: 'default' }))[0] ?? { factions: [], students: [] }
const imageFiles = import.meta.glob('/content/images/**/*.{png,webp,jpg,jpeg,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** "cards/P01-hoshino-01" → url 형태의 색인 (확장자 무시) */
const images = {}
for (const [file, url] of Object.entries(imageFiles)) {
  const key = file.replace(/^\/content\/images\//, '').replace(/\.[^.]+$/, '')
  images[key] = url
}

export const cards = Object.values(cardFiles).flat()
export const cardsById = new Map(cards.map((c) => [c.id, c]))
export const cardsByCode = new Map(cards.map((c) => [c.code, c]))
const deckList = Object.values(deckFiles).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
/** 덱 (게임 하나에 쓰는 기본 구성) */
export const decks = deckList.filter((d) => d.kind !== 'expansion')
/** 확장 (덱에 더해 넣는 카드 묶음, content/decks/*.json 중 "kind": "expansion"). 게임 설정에서 체크해서 더한다 */
export const expansions = deckList.filter((d) => d.kind === 'expansion')

const DECK_SECTIONS = ['playCards', 'characters', 'roles', 'extras']

/**
 * 덱에 확장을 더한 덱. 같은 카드는 장수를 합친다.
 * 시리얼 목록 = 덱의 시리얼(덱 장수만큼, 모자라면 null) + 확장의 시리얼.
 * 항목마다 parts = [{ deckId, count }] (어느 파일의 몇 장인지 — 덱 뷰어에서 시리얼을 고를 때 해당 파일에 저장)
 */
export function withExpansions(deck, ids = [], pool = expansions) {
  const exps = ids.map((id) => pool.find((e) => e.id === id)).filter(Boolean)
  if (!deck || !exps.length) return deck
  const merged = { ...deck, id: [deck.id, ...exps.map((e) => e.id)].join('-'), name: [deck.name, ...exps.map((e) => e.name)].join(' + '), expansions: exps.map((e) => e.id) }
  for (const key of DECK_SECTIONS) {
    const list = (deck[key] ?? []).map((e) => ({ ...e, parts: [{ deckId: deck.id, count: e.count ?? 0 }] }))
    for (const exp of exps)
      for (const e of exp[key] ?? []) {
        let entry = list.find((x) => x.card === e.card)
        if (!entry) {
          entry = { card: e.card, count: 0, parts: [] }
          list.push(entry)
        }
        const before = entry.count ?? 0
        const own = (entry.serials ?? []).slice(0, before)
        while (own.length < before) own.push(null)
        const add = e.serials ?? []
        const serials = [...own, ...add]
        entry.count = before + (e.count ?? 0)
        entry.parts = [...entry.parts, { deckId: exp.id, count: e.count ?? 0 }]
        if (serials.some((s) => s != null)) entry.serials = serials
        else delete entry.serials
      }
    if (deck[key] || list.length) merged[key] = list
  }
  const total = merged.playCards.reduce((n, e) => n + (e.count ?? 0), 0)
  merged.description = `${deck.description ?? ''} 확장: ${exps.map((e) => e.name).join(', ')} (플레이 카드 ${total}장).`.trim()
  return merged
}

/** 덱 뷰어에서 고른 사본(index번째)이 어느 파일의 몇 번째 사본인지: { deckId, index, need } */
export function partOf(entry, index) {
  let start = 0
  for (const p of entry?.parts ?? []) {
    if (index < start + p.count) return { deckId: p.deckId, index: index - start, need: p.count, start }
    start += p.count
  }
  return null
}
/** 일러스트 묶음 정보 (대사·플레이버 텍스트·태그·출처): [{ group, name?, line?, flavor?, tags?, faction?, credits? }] */
export const serialInfos = Object.values(serialFiles).flat()
const groupInfoBy = new Map(serialInfos.map((s) => [s.group, s]))

/** 묶음 이름(영문) → 화면에 보일 한글 이름: 묶음 정보의 name > 위키 이름이 같은 학생 > 기본·샘플 > 그대로 */
const FIXED_LABELS = { base: '기본', sample: '샘플' }
function labelNameOf(label, info) {
  return info?.name ?? studentsByWiki.get(label)?.name ?? FIXED_LABELS[label] ?? label
}

/** 세력(학교)과 학생 표 */
export const factions = factionFile.factions
export const factionsById = new Map(factions.map((f) => [f.id, f]))
export const students = factionFile.students
const studentsByName = new Map(students.map((s) => [s.name, s]))
const studentsByWiki = new Map(students.map((s) => [s.wiki.toLowerCase().replace(/[^a-z0-9]/g, ""), s]))
export const NEUTRAL_FACTION = factions.find((f) => f.neutral)?.id ?? null

/** 카드 효과 아이콘 url — content/images/icons/<이름>.png (scripts/fetch-ui-icons.py 의 CARD_ICONS) */
export const iconOf = (name) => images[`icons/${name}`] ?? null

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

/** 폴더(cards | samples)별 시리얼(일러스트): 카드 코드 → [{ serial, url }] (이름순) */
function collectSerials(folder) {
  const byCode = new Map()
  for (const [key, url] of Object.entries(images)) {
    if (!key.startsWith(`${folder}/`)) continue
    const serial = key.slice(folder.length + 1)
    const m = SERIAL_RE.exec(serial)
    if (!m) continue
    if (!byCode.has(m[1])) byCode.set(m[1], [])
    byCode.get(m[1]).push({ serial, url })
  }
  for (const list of byCode.values()) list.sort((a, b) => a.serial.localeCompare(b.serial, 'ko'))
  return byCode
}
const realSerials = collectSerials('cards')
const sampleSerials = collectSerials('samples')

/**
 * 카드 종류의 시리얼(일러스트) 목록. 실제 이미지가 하나라도 있으면 그것만, 없으면 샘플.
 *   [{ serial, group, label, url, source, credit, name, line, flavor, tags, allTags, faction, student, club }]
 *   group / label / labelName: 묶음 (P01-hoshino) / 묶음 이름 (hoshino) / 화면용 한글 이름 (호시노)
 *   line: 묶음의 대사 (없으면 null) — 카드 앞면 설명 아래 대사 칸에 보임, name: 카드 이름
 *   flavor: 플레이버 텍스트 (카드에 대한 코멘트, 상세 보기에만). 묶음의 flavor > 카드 정의의 flavor
 *   tags: 묶음 태그, allTags: 카드 이름 + 카드 태그(옛 이름 등) + 묶음 태그
 *   faction / student / club: 세력 id, 태그에서 찾은 학생 이름, 동아리 (세력은 없으면 샬레)
 */
const serialsCache = new Map()
export function serialsOf(card) {
  if (serialsCache.has(card.code)) return serialsCache.get(card.code)
  const real = realSerials.get(card.code)
  const list = real?.length ? real.map((x) => ({ ...x, source: 'image' })) : (sampleSerials.get(card.code) ?? []).map((x) => ({ ...x, source: 'sample' }))
  const out = list.map(({ serial, url, source }) => {
    const group = groupOfSerial(serial)
    const info = groupInfoBy.get(group)
    const tags = info?.tags ?? []
    const base = [...new Set([card.name, ...(card.tags ?? [])])] // 이름과 같은 태그(기관총)는 한 번만
    return {
      serial,
      group,
      label: SERIAL_RE.exec(serial)[2],
      labelName: labelNameOf(SERIAL_RE.exec(serial)[2], info),
      url,
      source,
      credit: info?.credits?.[serial] ?? null,
      name: card.name,
      line: info?.line ?? null,
      flavor: info?.flavor ?? card.flavor ?? null,
      tags,
      allTags: [...base, ...tags.filter((x) => !base.includes(x))],
      ...factionInfo(info, card),
    }
  })
  // 묶음의 한글 이름순 (기본·샘플이 맨 앞), 같은 묶음 안에서는 번호순
  const rank = (s) => (FIXED_LABELS[s.label] ? 0 : 1)
  out.sort((a, b) => rank(a) - rank(b) || a.labelName.localeCompare(b.labelName, 'ko') || a.serial.localeCompare(b.serial))
  serialsCache.set(card.code, out)
  return out
}

/** 사본 한 장이 보여 줄 시리얼: 고른 시리얼이 있으면 그것, 아직 안 골랐으면 카드의 첫 시리얼 */
export function copySerialOf(serial, card) {
  if (!card) return undefined
  const list = serialsOf(card)
  return list.find((x) => x.serial === serial) ?? list[0]
}

/** 일러스트 파일 이름은 형식에 맞는데 그런 카드 코드가 없는 것 (오타 점검용) */
const orphanSerials = [...realSerials.entries()].filter(([code]) => !cardsByCode.has(code)).flatMap(([, l]) => l.map((x) => x.serial))

export function backKindOf(card) {
  if (card.type === 'character' || card.type === 'skill') return 'character'
  if (card.type === 'role') return 'role'
  return 'play'
}

/** 뒷면: 실제 이미지 → 샘플 이미지 → null */
export function backImageOf(card) {
  const kind = backKindOf(card)
  return images[`backs/${kind}`] ?? images[`samples/back-${kind}`] ?? null
}

/** 캐릭터 카드 id → 그 캐릭터의 스킬 카드 (능력 + EX) */
export const skillCardOf = (charId) => cards.find((c) => c.type === 'skill' && c.character === charId) ?? null
/** 결속·상태 카드 id → 기본 덱 결속 더미에 든 장수 (없으면 null) */
const pileDeck = decks.find((d) => d.id === 'base-deck') ?? decks[0]
const pileCounts = new Map((pileDeck?.extras ?? []).map((e) => [e.card, e.count ?? 1]))
export const pileCountOf = (cardId) => pileCounts.get(cardId) ?? null

/** 캐릭터 카드 id → 그 캐릭터의 결속 카드 목록 */
export const bondCardsOf = (charId) => cards.filter((c) => c.type === 'bond' && c.owner === charId)

/** 이미지가 있는 시리얼 전체 */
const knownSerials = new Set([...realSerials.values(), ...sampleSerials.values()].flat().map((x) => x.serial))

const baseDeck = decks.find((d) => d.id === 'base-deck') ?? decks[0]
export const validation = validateContent({
  cards,
  // 확장은 기본 덱에 더한 모습으로 검사한다
  decks: [...decks, ...expansions.map((e) => withExpansions(baseDeck, [e.id]))],
  hasSerials: (card) => serialsOf(card).length > 0,
  serialExists: (serial) => knownSerials.has(serial),
  artExists: (serial) => knownSerials.has(serial),
  serialInfos,
  factions,
  students,
  orphanSerials,
})

const SECTIONS = [
  ['play', 'playCards'],
  ['characters', 'characters'],
  ['roles', 'roles'],
  ['extras', 'extras'],
]

/**
 * 덱을 사본 단위로 풀어서 돌려준다.
 * 각 구역은 { copies: [{ copyId, card, serial }], groups: [{ card, copies, selected, note? }] } (card 는 카드 정의 객체).
 * selected = 덱의 카드마다 고른 시리얼 목록 (덱 JSON 의 serials, 같은 시리얼 여러 번 가능). 필요 매수 = count
 * 사본 id = `<카드 코드>#<순번 2자리>` (예: P01#07). serial = 그 사본에 고른 시리얼 (아직 안 골랐으면 null)
 */
export function expandDeck(deck) {
  const out = {}
  for (const [name, key] of SECTIONS) {
    const groups = []
    for (const entry of deck[key] ?? []) {
      const card = cardsById.get(entry.card)
      if (!card) continue
      const n = entry.count ?? 0
      const selected = entry.serials ?? []
      const copies = Array.from({ length: n }, (_, i) => ({
        copyId: `${card.code}#${String(i + 1).padStart(2, '0')}`,
        card,
        serial: selected[i] ?? null,
      }))
      groups.push({ card, copies, selected, note: entry.note, stock: entry.stock })
    }
    out[name] = { groups, copies: groups.flatMap((g) => g.copies) }
  }
  return out
}

/**
 * 게임 엔진에 넘길 덱과 db.
 * 엔진은 사본 id 목록과 { cardsById, copiesById } 만 안다 (copiesById 의 값은 { copyId, card: 카드 id, serial }).
 */
export function gameSetupOf(deck) {
  const { play, characters, roles, extras } = expandDeck(deck)
  // 상태 카드는 덱(뷰어)에 견본 1장만 두고, 게임에는 stock(장수 제한)만큼 같은 그림으로 준비한다
  const pileCopies = extras.groups
    .filter((g) => g.card.type === 'bond' || g.card.type === 'status')
    .flatMap((g) => {
      const n = Math.max(g.copies.length, g.stock ?? 0)
      return Array.from({ length: n }, (_, i) => g.copies[i] ?? {
        copyId: `${g.card.code}#${String(i + 1).padStart(2, '0')}`,
        card: g.card,
        serial: g.copies[0]?.serial ?? null,
      })
    })
  const copiesById = new Map()
  for (const c of [...play.copies, ...characters.copies, ...roles.copies, ...pileCopies])
    copiesById.set(c.copyId, { copyId: c.copyId, card: c.card.id, serial: c.serial })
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
      bonds: pileCopies.map((c) => c.copyId),
    },
  }
}
