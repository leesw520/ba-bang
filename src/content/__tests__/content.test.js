import { describe, it, expect } from 'vitest'
import { cards, prints, decks, validation, frontOf, backImageOf, expandDeck } from '../index.js'
import { validateContent } from '../validate.js'

describe('content/ 데이터', () => {
  it('형식 오류가 없다', () => {
    expect(validation.errors).toEqual([])
  })

  it('모든 실물 카드에 앞면 이미지, 모든 카드 정의에 뒷면 이미지가 있다', () => {
    for (const p of prints) expect(frontOf(p).url, p.serial).toBeTruthy()
    for (const c of cards) expect(backImageOf(c), c.id).toBeTruthy()
  })

  it('기본 덱은 뱅! 기본판 구성과 같다', () => {
    const deck = decks.find((d) => d.id === 'base-deck')
    const { play, characters, roles } = expandDeck(deck)
    expect(play.items).toHaveLength(80)
    expect(play.items.filter((e) => e.card.type === 'action')).toHaveLength(63)
    expect(play.items.filter((e) => e.card.type === 'equipment')).toHaveLength(17)
    expect(characters.items).toHaveLength(16)
    expect(roles.items.map((e) => e.card.roleKind).sort()).toEqual(
      ['guard', 'guard', 'leader', 'outlaw', 'outlaw', 'outlaw', 'renegade'],
    )
    const count = (id) => play.items.filter((e) => e.card.id === id).length
    expect(count('act-shot')).toBe(25)
    expect(count('act-dodge')).toBe(12)
    expect(count('act-heal')).toBe(6)
  })
})

describe('validateContent', () => {
  const shot = { id: 'act-shot', type: 'action', name: '사격', text: '', effects: [{ kind: 'attack' }] }
  const char = (id) => ({ id, type: 'character', name: id, text: '', hp: 4 })
  const role = (id, roleKind) => ({ id, type: 'role', name: id, text: '', goal: 'g', roleKind })
  const cards = [shot, ...['c1', 'c2', 'c3', 'c4'].map(char), role('r-l', 'leader'), role('r-o', 'outlaw'), role('r-r', 'renegade')]
  const prints = [
    { serial: 'T-P1', card: 'act-shot', suit: 'spades', rank: 'A' },
    ...['c1', 'c2', 'c3', 'c4'].map((c, i) => ({ serial: `T-C${i}`, card: c })),
    { serial: 'T-R1', card: 'r-l' },
    { serial: 'T-R2', card: 'r-o' },
    { serial: 'T-R3', card: 'r-o' },
    { serial: 'T-R4', card: 'r-r' },
  ]
  const deck = {
    id: 'd',
    name: 'd',
    playerCount: { min: 4, max: 4 },
    roleSetup: { 4: ['leader', 'renegade', 'outlaw', 'outlaw'] },
    playCards: ['T-P1'],
    characters: ['T-C0', 'T-C1', 'T-C2', 'T-C3'],
    roles: ['T-R1', 'T-R2', 'T-R3', 'T-R4'],
  }
  const run = (over = {}) => validateContent({ cards, prints, decks: [deck], ...over }).errors.join('\n')

  it('정상 데이터는 통과한다', () => {
    expect(run()).toBe('')
  })

  it('중복 id와 중복 시리얼을 잡는다', () => {
    expect(run({ cards: [...cards, shot] })).toMatch(/카드 id 중복/)
    expect(run({ prints: [...prints, prints[0]] })).toMatch(/시리얼 중복/)
  })

  it('알 수 없는 효과를 잡는다', () => {
    expect(run({ cards: [...cards, { ...shot, id: 'bad', effects: [{ kind: 'explode' }] }] })).toMatch(/explode/)
  })

  it('플레이 카드 시리얼에 무늬·숫자가 없으면 잡는다', () => {
    expect(run({ prints: [...prints, { serial: 'T-P9', card: 'act-shot' }] })).toMatch(/suit/)
  })

  it('덱에 없는 시리얼과 잘못된 구역을 잡는다', () => {
    expect(run({ decks: [{ ...deck, playCards: ['NOPE-1', 'T-C0'] }] })).toMatch(/없는 시리얼 "NOPE-1"/)
    expect(run({ decks: [{ ...deck, playCards: ['T-C0'] }] })).toMatch(/playCards에 character/)
  })

  it('인원별 역할 구성이 역할 카드로 안 채워지면 잡는다', () => {
    const d = { ...deck, roles: ['T-R1', 'T-R2', 'T-R4'] }
    expect(run({ decks: [d] })).toMatch(/outlaw 2장이 필요한데 덱에는 1장/)
  })
})
