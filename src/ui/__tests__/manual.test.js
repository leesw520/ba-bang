import { describe, expect, it } from 'vitest'
import { parseManual, expandPages, manual, cardEntries, shotOf, CARDS_PER_PAGE } from '../manual/manual.js'
import manualText from '../manual/manual.md?raw'

describe('설명서', () => {
  it('장·쪽·블록으로 나눈다', () => {
    const ch = parseManual(`<!-- 주석 -->\n# 장\n## 쪽\n글 **굵게**\n- 가\n- 나\n1. 하나\n![사진](table)\n{{show act-shot}}\n{{cards base action}}`)
    expect(ch).toHaveLength(1)
    expect(ch[0].pages[0].blocks.map((b) => b.t)).toEqual(['p', 'ul', 'ol', 'img', 'show', 'cards'])
    expect(ch[0].pages[0].blocks[1].items).toEqual(['가', '나'])
    const t = parseManual('# 장\n## 쪽\n| a | b |\n|---|---|\n| 1 | 2 |')[0].pages[0].blocks[0]
    expect(t).toEqual({ t: 'table', rows: [['a', 'b'], ['1', '2']] })
  })

  it('카드 쪽을 4장씩 나눈다', () => {
    const ch = [{ title: '장', pages: [{ title: '카드', blocks: [{ t: 'p', text: '머리' }, { t: 'cards', deck: 'x', group: 'y' }] }] }]
    const out = expandPages(ch, () => Array.from({ length: 9 }, (_, i) => ({ card: { id: String(i) } })))
    expect(out[0].pages.map((p) => p.title)).toEqual(['카드 (1/3)', '카드 (2/3)', '카드 (3/3)'])
    expect(out[0].pages[0].blocks[0].t).toBe('p')
    expect(out[0].pages[2].blocks.at(-1).items).toHaveLength(1)
  })

  it('실제 설명서: 그림과 카드가 모두 있다', () => {
    const all = manual()
    expect(all.map((c) => c.title)).toEqual(['기본 규칙', 'EX 스킬과 AP', '카드 종류', '카드 효과', '세부 규칙', '확장: 닷지 시티'])
    for (const c of all)
      for (const p of c.pages)
        for (const b of p.blocks) {
          if (b.t === 'img') expect(shotOf(b.name), b.name).toBeTruthy()
          if (b.t === 'entries') for (const e of b.items) expect(e.url, e.card.id).toBeTruthy()
          expect(b.t).not.toBe('cards')
        }
    expect(cardEntries('base', 'action').reduce((n, e) => n + e.count, 0) + cardEntries('base', 'equip').reduce((n, e) => n + e.count, 0)).toBe(80)
    expect(cardEntries('dodge', 'temporary').length).toBeGreaterThan(0)
    expect(CARDS_PER_PAGE).toBe(4)
  })
})

describe('설명서 카드 설명', () => {
  it('{{note}} 가 해당 카드에 붙고, 없는 카드 id 는 없다', () => {
    const all = manual()
    const seen = new Set()
    for (const c of all) for (const p of c.pages) for (const b of p.blocks) if (b.t === 'entries') for (const e of b.items) if (e.extra.length) seen.add(e.card.id)
    expect(seen.has('eq-bomb')).toBe(true)
    expect(seen.has('eq-bomb')).toBe(true)
    const ids = Object.keys(parseManual(manualText).notes)
    for (const id of ids) expect(seen.has(id), id).toBe(true)
  })
})
