import { describe, it, expect } from 'vitest'
import { cards, decks, validation, serialsOf, mainArtOf, backImageOf, expandDeck, gameSetupOf, factions, students, factionEmblemOf, NEUTRAL_FACTION, portraitOf } from '../index.js'
import { validateContent } from '../validate.js'

describe('content/ 데이터', () => {
  it('형식 오류가 없다', () => {
    expect(validation.errors).toEqual([])
  })

  it('모든 카드에 시리얼이 있고, 모든 시리얼에 일러스트와 뒷면 이미지가 있다', () => {
    for (const c of cards) {
      const serials = serialsOf(c)
      expect(serials.length, c.id).toBeGreaterThan(0)
      for (const s of serials) {
        expect(s.serial.startsWith(`${c.code}-`), s.serial).toBe(true)
        expect(s.arts.length, s.serial).toBeGreaterThan(0)
        for (const a of s.arts) expect(a.art.startsWith(`${s.serial}-`), a.art).toBe(true)
      }
      expect(backImageOf(c), c.id).toBeTruthy()
    }
  })

  it('시리얼 하나에 일러스트 여러 장: 실제 일러스트가 있으면 그것만, 없으면 샘플', () => {
    const shot = cards.find((c) => c.id === 'act-shot')
    const serials = serialsOf(shot)
    expect(serials.length).toBeGreaterThanOrEqual(25)
    const hoshino = serials.find((s) => s.serial === 'P01-001')
    expect(hoshino.arts.map((a) => a.art)).toEqual(['P01-001-01', 'P01-001-02'])
    expect(hoshino.arts.every((a) => a.source === 'image')).toBe(true)
    expect(hoshino.tags).toContain('호시노')
    expect(hoshino.allTags[0]).toBe('뱅!') // 카드군 이름이 첫 태그
    const other = serials.find((s) => s.serial === 'P01-025') // 아직 그림이 없는 시리얼
    expect(other.name).toBe('뱅!') // 이름이 없으면 카드군 이름
    expect(other.arts[0].source).toBe('sample')
  })

  it('카드마다 시리얼 수 ≥ 기본 덱의 필요 장수 (뱅! 25, 빗나감! 12 … 넘는 건 "추가")', () => {
    const { play, characters, roles } = expandDeck(decks.find((d) => d.id === 'base-deck'))
    for (const g of [...play.groups, ...characters.groups, ...roles.groups])
      expect(serialsOf(g.card).length, `${g.card.code} ${g.card.name}`).toBeGreaterThanOrEqual(g.copies.length)
  })

  it('세력: 모든 세력에 엠블럼이 있고, 학생은 있는 세력에 속한다', () => {
    for (const f of factions) expect(factionEmblemOf(f.id), f.id).toBeTruthy()
    const ids = new Set(factions.map((f) => f.id))
    for (const s of students) expect(ids.has(s.faction), s.name).toBe(true)
    expect(NEUTRAL_FACTION).toBe('schale')
  })

  it('시리얼의 세력: 태그 속 학생으로 찾고, 없으면 샬레', () => {
    const shot = serialsOf(cards.find((c) => c.id === 'act-shot'))
    const by = (id) => shot.find((s) => s.serial === id)
    expect(by('P01-001')).toMatchObject({ faction: 'abydos', student: '호시노', club: '대책위원회' })
    expect(by('P01-002')).toMatchObject({ faction: 'gehenna', student: '히나', club: '선도부' })
    expect(by('P01-025').faction).toBe('schale')
  })

  it('캐릭터 카드: 학생마다 스탠딩 카드 그림·초상화·세력이 있다', () => {
    const chars = cards.filter((c) => c.type === 'character')
    expect(chars).toHaveLength(20)
    for (const c of chars) {
      const [s] = serialsOf(c)
      expect(s.arts[0].source, c.id).toBe('image')
      expect(s.faction, c.id).not.toBe(NEUTRAL_FACTION)
      expect(portraitOf(c), c.id).toBeTruthy()
    }
  })

  it('대표 일러스트: 지정이 없으면 첫 번째, 화면에서 바꾸면 그것', () => {
    const hoshino = serialsOf(cards.find((c) => c.id === 'act-shot')).find((s) => s.serial === 'P01-001')
    expect(mainArtOf(hoshino).art).toBe(hoshino.main ?? 'P01-001-01')
    expect(mainArtOf(hoshino, { 'P01-001': 'P01-001-02' }).art).toBe('P01-001-02')
    expect(mainArtOf(hoshino, { 'P01-001': null }).art).toBe('P01-001-01')
  })

  it('기본 덱은 뱅! 기본판 구성과 같다', () => {
    const deck = decks.find((d) => d.id === 'base-deck')
    const { play, characters, roles } = expandDeck(deck)
    expect(play.copies).toHaveLength(80)
    expect(play.copies.filter((c) => c.card.type === 'action')).toHaveLength(63)
    expect(play.copies.filter((c) => c.card.type === 'equipment')).toHaveLength(17)
    expect(characters.copies).toHaveLength(20)
    expect(roles.copies.map((c) => c.card.roleKind).sort()).toEqual(
      ['guard', 'guard', 'leader', 'outlaw', 'outlaw', 'outlaw', 'renegade'],
    )
    const count = (id) => play.copies.filter((c) => c.card.id === id).length
    expect(count('act-shot')).toBe(25)
    expect(count('act-dodge')).toBe(12)
    expect(count('act-heal')).toBe(6)
  })

  it('엔진용 덱: 사본 id가 모두 다르고 무늬·숫자를 가진다', () => {
    const { db, deck } = gameSetupOf(decks.find((d) => d.id === 'base-deck'))
    const all = [...deck.playCards, ...deck.characters, ...deck.roles]
    expect(new Set(all).size).toBe(all.length)
    // 사본 id = 덱에서 고른 시리얼 (예: P01-001), 아직 안 골랐으면 임시 id (예: P01#01)
    expect(deck.playCards[0]).toMatch(/^P01(-\d{3}|#01)$/)
    for (const id of deck.playCards) expect(db.copiesById.get(id).suit, id).toBeTruthy()
  })
})

describe('validateContent', () => {
  const shot = { id: 'act-shot', code: 'P01', type: 'action', name: '뱅!', text: '', effects: [{ kind: 'attack' }] }
  const char = (id, i) => ({ id, code: `C0${i}`, type: 'character', name: id, text: '', hp: 4 })
  const role = (id, code, roleKind) => ({ id, code, type: 'role', name: id, text: '', goal: 'g', roleKind })
  const cards = [shot, ...['c1', 'c2', 'c3', 'c4'].map((c, i) => char(c, i + 1)), role('r-l', 'R01', 'leader'), role('r-o', 'R02', 'outlaw'), role('r-r', 'R03', 'renegade')]
  const deck = {
    id: 'd',
    name: 'd',
    playerCount: { min: 4, max: 4 },
    roleSetup: { 4: ['leader', 'renegade', 'outlaw', 'outlaw'] },
    playCards: [{ card: 'act-shot', copies: [{ suit: 'spades', rank: 'A' }] }],
    characters: ['c1', 'c2', 'c3', 'c4'].map((card) => ({ card, count: 1 })),
    roles: [
      { card: 'r-l', count: 1 },
      { card: 'r-o', count: 2 },
      { card: 'r-r', count: 1 },
    ],
  }
  const run = (over = {}) => validateContent({ cards, decks: [deck], ...over }).errors.join('\n')

  it('정상 데이터는 통과한다', () => {
    expect(run()).toBe('')
  })

  it('중복 id와 중복 카드 코드를 잡는다', () => {
    expect(run({ cards: [...cards, shot] })).toMatch(/카드 id 중복/)
    expect(run({ cards: [...cards, { ...shot, id: 'other' }] })).toMatch(/카드 코드 중복: "P01"/)
  })

  it('카드 코드 형식을 잡는다', () => {
    expect(run({ cards: [...cards, { ...shot, id: 'x', code: 'BANG' }] })).toMatch(/code는/)
  })

  it('알 수 없는 효과를 잡는다', () => {
    expect(run({ cards: [...cards, { ...shot, id: 'bad', code: 'P99', effects: [{ kind: 'explode' }] }] })).toMatch(/explode/)
  })

  it('플레이 카드 사본에 무늬·숫자가 없으면 잡는다', () => {
    const d = { ...deck, playCards: [{ card: 'act-shot', copies: [{ rank: 'A' }] }] }
    expect(run({ decks: [d] })).toMatch(/suit/)
  })

  it('덱에 없는 카드와 잘못된 구역을 잡는다', () => {
    expect(run({ decks: [{ ...deck, playCards: [{ card: 'nope', copies: [] }] }] })).toMatch(/없는 카드 "nope"/)
    expect(run({ decks: [{ ...deck, playCards: [{ card: 'c1', count: 1 }] }] })).toMatch(/playCards에 character/)
  })

  it('인원별 역할 구성이 역할 카드로 안 채워지면 잡는다', () => {
    const d = { ...deck, roles: [{ card: 'r-l', count: 1 }, { card: 'r-o', count: 1 }, { card: 'r-r', count: 1 }] }
    expect(run({ decks: [d] })).toMatch(/outlaw 2장이 필요한데 덱에는 1장/)
  })

  it('고른 시리얼(serials)을 검사한다', () => {
    const withSerials = (serials) => ({ ...deck, playCards: [{ card: 'act-shot', copies: [{ suit: 'spades', rank: 'A' }], serials }] })
    expect(run({ decks: [withSerials(['P01-001'])] })).toBe('')
    expect(run({ decks: [withSerials(['P02-001'])] })).toMatch(/이 카드의 시리얼이 아닌 "P02-001"/)
    expect(run({ decks: [withSerials(['P01-001', 'P01-001'])] })).toMatch(/두 번/)
    const over = validateContent({ cards, decks: [withSerials(['P01-001', 'P01-002'])] })
    expect(over.warnings.join()).toMatch(/2장 골랐는데 필요한 장수는 1장/)
  })

  it('고른 시리얼은 엔진 사본 id가 된다', () => {
    const base = decks.find((d) => d.id === 'base-deck')
    const picked = { ...base, playCards: base.playCards.map((e) => (e.card === 'act-shot' ? { ...e, serials: ['P01-005', 'P01-009'] } : e)) }
    const { deck: d } = gameSetupOf(picked)
    expect(d.playCards.slice(0, 3)).toEqual(['P01-005', 'P01-009', 'P01#03'])
  })

  it('시리얼 정보(태그)를 검사한다', () => {
    expect(run({ serialInfos: [{ serial: 'P01-001', tags: ['호시노'] }] })).toBe('')
    expect(run({ serialInfos: [{ serial: 'P1-1' }] })).toMatch(/serial은/)
    expect(run({ serialInfos: [{ serial: 'Z99-001' }] })).toMatch(/카드 코드 Z99가 없습니다/)
    expect(run({ serialInfos: [{ serial: 'P01-001', tags: 'x' }] })).toMatch(/tags는/)
    expect(run({ serialInfos: [{ serial: 'P01-001', name: '' }] })).toMatch(/name은/)
    expect(run({ serialInfos: [{ serial: 'P01-001', main: 'P01-002-01' }] })).toMatch(/main은/)
    expect(run({ serialInfos: [{ serial: 'P01-001', credits: { 'P01-001-01': '@someone' } }] })).toBe('')
    expect(run({ serialInfos: [{ serial: 'P01-001', credits: { 'P02-001-01': '@someone' } }] })).toMatch(/credits의/)
    expect(run({ serialInfos: [{ serial: 'P01-001', credits: { 'P01-001-01': '' } }] })).toMatch(/출처가 비어/)
  })

  it('세력 표와 시리얼의 세력을 검사한다', () => {
    const fs = [{ id: 'abydos', name: '아비도스' }, { id: 'schale', name: '샬레', neutral: true }]
    expect(run({ factions: fs, students: [{ name: '호시노', faction: 'abydos' }] })).toBe('')
    expect(run({ factions: fs, students: [{ name: '호시노', faction: 'nowhere' }] })).toMatch(/없는 세력 "nowhere"/)
    expect(run({ factions: fs, students: [{ name: 'a', faction: 'abydos' }, { name: 'a', faction: 'abydos' }] })).toMatch(/두 번/)
    expect(run({ factions: fs, serialInfos: [{ serial: 'P01-001', faction: 'nowhere' }] })).toMatch(/없는 세력/)
  })

  it('카드 코드가 없는 이미지 파일을 경고한다', () => {
    expect(validateContent({ cards, decks: [deck], orphanSerials: ['Z99-001'] }).warnings.join()).toMatch(/Z99-001/)
  })
})
