/**
 * 게임 설명서: manual.md 를 장·쪽으로 나누고, {{cards}} 자리에 카드 효과 쪽을 만들어 넣는다.
 */
import text from './manual.md?raw'
import { cardsById, decks, expansions, serialsOf } from '../../content/index.js'
import { GLOSSARY } from '../glossary.js'

const shots = import.meta.glob('/src/assets/manual/*.jpg', { eager: true, query: '?url', import: 'default' })
export const shotOf = (name) => shots[`/src/assets/manual/${name}.jpg`] ?? null

export const CARDS_PER_PAGE = 4

/** 글자를 장(# )·쪽(## )·블록으로 나눈다 */
export function parseManual(src) {
  const chapters = []
  const notes = {}
  let page = null
  let list = null
  const push = (b) => {
    if (!page) return
    page.blocks.push(b)
  }
  for (const raw of src.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) {
      list = null
      continue
    }
    let m
    if ((m = /^# (.+)$/.exec(line))) {
      chapters.push({ title: m[1], pages: [] })
      page = null
      list = null
    } else if ((m = /^## (.+)$/.exec(line))) {
      if (!chapters.length) continue
      page = { title: m[1], blocks: [] }
      chapters.at(-1).pages.push(page)
      list = null
    } else if ((m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line))) {
      push({ t: 'img', alt: m[1], name: m[2] })
      list = null
    } else if ((m = /^\{\{show ([^}]+)\}\}$/.exec(line))) {
      push({ t: 'show', ids: m[1].trim().split(/\s+/) })
      list = null
    } else if ((m = /^\{\{cards (\w+) (\w+)\}\}$/.exec(line))) {
      push({ t: 'cards', deck: m[1], group: m[2] })
      list = null
    } else if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map((x) => x.trim())
      if (cells.every((x) => /^:?-+:?$/.test(x))) continue
      if (!list || list.t !== 'table') {
        list = { t: 'table', rows: [] }
        push(list)
      }
      list.rows.push(cells)
    } else if ((m = /^\{\{note (\S+) (.+)\}\}$/.exec(line))) {
      notes[m[1]] = [...(notes[m[1]] ?? []), m[2]]
      list = null
    } else if ((m = /^(-|\d+\.) (.+)$/.exec(line))) {
      const t = m[1] === '-' ? 'ul' : 'ol'
      if (!list || list.t !== t) {
        list = { t, items: [] }
        push(list)
      }
      list.items.push(m[2])
    } else {
      push({ t: 'p', text: line })
      list = null
    }
  }
  chapters.notes = notes
  return chapters
}

const baseDeck = decks.find((d) => d.id === 'base-deck') ?? decks[0]
const dodge = expansions.find((d) => d.id === 'dodge-city') ?? expansions[0]

const groupOf = (card) => {
  if (card.type === 'action') return 'action'
  if (card.type === 'bond') return 'bond'
  if (card.type === 'status') return 'status'
  if (card.type === 'equipment') return card.equip?.slot === 'temporary' ? 'temporary' : 'equip'
  return null
}

/** 덱(base | dodge)·묶음별 카드 목록: [{ card, count, url, owner }] */
export function cardEntries(deckKey, group) {
  const entries = []
  if (deckKey === 'base' && baseDeck) entries.push(...baseDeck.playCards, ...(baseDeck.extras ?? []))
  if (deckKey === 'dodge' && dodge) {
    const inBase = new Set((baseDeck?.playCards ?? []).map((e) => e.card))
    entries.push(...dodge.playCards.filter((e) => !inBase.has(e.card)))
  }
  return entries
    .map((e) => ({ e, card: cardsById.get(e.card) }))
    .filter(({ card }) => card && groupOf(card) === group)
    .map(({ e, card }) => {
      const serials = serialsOf(card)
      const pick = serials.find((s) => s.serial === e.serials?.[0]) ?? serials[0]
      return {
        card,
        count: card.type === 'action' || card.type === 'equipment' ? e.count : null,
        url: pick?.url ?? null,
        owner: card.owner ? (cardsById.get(card.owner)?.name ?? null) : null,
        keywords: keywordsOf(card),
      }
    })
}

/** 카드 글자 속 **키워드** 의 설명 (카드 이름과 같은 것은 뺀다) */
export function keywordsOf(card) {
  const out = []
  for (const m of (card.text ?? '').matchAll(/\*\*([^*]+)\*\*/g)) {
    const k = m[1]
    if (k === card.name || out.some((x) => x.word === k) || !GLOSSARY[k]) continue
    out.push({ word: k, text: GLOSSARY[k] })
  }
  return out
}

/** {{cards}} 블록이 있는 쪽을 카드 4장씩 여러 쪽으로 펼친다 */
export function expandPages(chapters, entriesOf = cardEntries) {
  const notes = chapters.notes ?? {}
  return chapters.map((ch) => ({
    ...ch,
    pages: ch.pages.flatMap((p) => {
      const at = p.blocks.findIndex((b) => b.t === 'cards')
      if (at < 0) return [p]
      const { deck, group } = p.blocks[at]
      const list = entriesOf(deck, group).map((x) => ({ ...x, extra: notes[x.card.id] ?? [] }))
      const before = p.blocks.slice(0, at)
      const after = p.blocks.slice(at + 1)
      const n = Math.max(1, Math.ceil(list.length / CARDS_PER_PAGE))
      return Array.from({ length: n }, (_, i) => ({
        title: n > 1 ? `${p.title} (${i + 1}/${n})` : p.title,
        blocks: [
          ...(i === 0 ? before : []),
          { t: 'entries', items: list.slice(i * CARDS_PER_PAGE, (i + 1) * CARDS_PER_PAGE) },
          ...(i === n - 1 ? after : []),
        ],
      }))
    }),
  }))
}

let cache = null
export function manual() {
  if (!cache) cache = expandPages(parseManual(text))
  return cache
}
