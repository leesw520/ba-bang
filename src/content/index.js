/**
 * content/ 폴더의 카드 정의·실물 카드(시리얼)·덱·이미지를 빌드 시점에 모아 제공한다.
 *
 * - 카드 정의(card): 이름·효과 등 규칙. 같은 카드는 정의 1개.
 * - 실물 카드(print): 시리얼 번호로 구분되는 카드 한 장. 무늬·숫자·이미지 바리에이션을 가짐.
 */
import { validateContent } from './validate.js'

const cardFiles = import.meta.glob('/content/cards/*.json', { eager: true, import: 'default' })
const printFiles = import.meta.glob('/content/prints/*.json', { eager: true, import: 'default' })
const deckFiles = import.meta.glob('/content/decks/*.json', { eager: true, import: 'default' })
const imageFiles = import.meta.glob('/content/images/**/*.{png,webp,jpg,jpeg,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** "cards/act-shot" → url 형태의 색인 (확장자 무시) */
const images = {}
for (const [file, url] of Object.entries(imageFiles)) {
  const key = file.replace(/^\/content\/images\//, '').replace(/\.[^.]+$/, '')
  images[key] = url
}

export const cards = Object.values(cardFiles).flat()
export const cardsById = new Map(cards.map((c) => [c.id, c]))
export const prints = Object.values(printFiles).flat()
export const printsBySerial = new Map(prints.map((p) => [p.serial, p]))
export const decks = Object.values(deckFiles).sort((a, b) => a.name.localeCompare(b.name, 'ko'))

const stripExt = (name) => name.replace(/\.[^.]+$/, '')

/**
 * 실물 카드의 앞면 이미지와 출처.
 * 우선순위: print.image 지정 파일 → cards/<시리얼> → cards/<카드 id> → samples/<시리얼> → samples/<카드 id>
 */
export function frontOf(print) {
  const candidates = [
    print.image && ['variant', `cards/${stripExt(print.image)}`],
    ['serial', `cards/${print.serial}`],
    ['card', `cards/${print.card}`],
    ['sample', `samples/${print.serial}`],
    ['sample', `samples/${print.card}`],
  ].filter(Boolean)
  for (const [source, key] of candidates) if (images[key]) return { url: images[key], source }
  return { url: null, source: 'missing' }
}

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

export const validation = validateContent({ cards, prints, decks, hasImage: (p) => frontOf(p).url !== null })

/**
 * 덱을 화면에서 쓰기 좋게 풀어서 돌려준다.
 * 각 구역은 { items: [{ print, card }], groups: [{ card, prints }] } 형태.
 */
export function expandDeck(deck) {
  const section = (serials) => {
    const items = serials
      .map((s) => printsBySerial.get(s))
      .filter(Boolean)
      .map((print) => ({ print, card: cardsById.get(print.card) }))
      .filter((e) => e.card)
    const byCard = new Map()
    for (const { print, card } of items) {
      if (!byCard.has(card.id)) byCard.set(card.id, { card, prints: [] })
      byCard.get(card.id).prints.push(print)
    }
    return { items, groups: [...byCard.values()] }
  }
  return {
    play: section(deck.playCards ?? []),
    characters: section(deck.characters ?? []),
    roles: section(deck.roles ?? []),
  }
}
