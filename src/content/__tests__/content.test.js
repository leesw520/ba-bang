import { describe, it, expect } from 'vitest'
import { cards, decks, expansions, withExpansions, partOf, validation, serialsOf, copySerialOf, backImageOf, expandDeck, gameSetupOf, factions, students, factionEmblemOf, NEUTRAL_FACTION, portraitOf, iconOf } from '../index.js'
import { validateContent, ICON_NAMES } from '../validate.js'

describe('content/ 데이터', () => {
  it('형식 오류가 없다', () => {
    expect(validation.errors).toEqual([])
  })

  it('효과 아이콘 이름마다 이미지가 있다', () => {
    for (const n of ICON_NAMES) expect(iconOf(n), n).toBeTruthy()
  })

  it('모든 카드에 시리얼(일러스트)과 뒷면 이미지가 있다', () => {
    for (const c of cards) {
      const serials = serialsOf(c)
      expect(serials.length, c.id).toBeGreaterThan(0)
      for (const s of serials) {
        expect(s.serial.startsWith(`${s.group}-`), s.serial).toBe(true)
        expect(s.group.startsWith(`${c.code}-`), s.serial).toBe(true)
        expect(s.url, s.serial).toBeTruthy()
      }
      expect(backImageOf(c), c.id).toBeTruthy()
    }
  })

  it('시리얼 = <카드 코드>-<묶음>-<번호>. 묶음의 대사·태그를 함께 쓴다', () => {
    const shot = cards.find((c) => c.id === 'act-shot')
    const serials = serialsOf(shot)
    const hoshino = serials.filter((s) => s.group === 'P01-hoshino')
    expect(hoshino.map((s) => s.serial)).toEqual(['P01-hoshino-01', 'P01-hoshino-02'])
    expect(hoshino.every((s) => s.source === 'image' && s.label === 'hoshino' && s.labelName === '호시노')).toBe(true)
    expect(hoshino[0]).toMatchObject({ line: '자, 준비됐지?', flavor: null, name: '뱅!' }) // 이름은 늘 카드 이름, 대사는 따로
    expect(hoshino[0].tags).toContain('호시노')
    expect(hoshino[0].allTags[0]).toBe('뱅!') // 카드 이름이 첫 태그
  })

  it('이름은 늘 카드 이름, 카드의 옛 이름은 태그로', () => {
    const supply = serialsOf(cards.find((c) => c.id === 'act-supply'))
    expect(supply[0]).toMatchObject({ line: null, name: '수송 차량' })
    expect(supply[0].allTags).toEqual(['수송 차량', '역마차'])
    const raid = serialsOf(cards.find((c) => c.id === 'act-barrage'))
    expect(raid.find((s) => s.group === 'P10-sukeban')).toMatchObject({ name: '무장 강도', line: '스케반!' })
  })

  it('실제 이미지가 없는 카드는 샘플 일러스트', () => {
    const scope = serialsOf(cards.find((c) => c.id === 'role-leader'))
    expect(scope.every((s) => s.source === 'sample')).toBe(true)
    expect(scope[0].faction).toBe('schale')
  })

  it('덱 카드마다 고른 시리얼: 같은 일러스트를 여러 장 써도 되고, 안 골랐으면 첫 시리얼', () => {
    const base = decks.find((d) => d.id === 'base-deck')
    const picked = { ...base, playCards: base.playCards.map((e) => (e.card === 'act-supply' ? { ...e, serials: ['P06-base-02', 'P06-base-02'] } : e)) }
    const { play } = expandDeck(picked)
    const supply = play.copies.filter((c) => c.card.id === 'act-supply')
    expect(supply.map((c) => c.serial)).toEqual(['P06-base-02', 'P06-base-02'])
    expect(supply.map((c) => c.copyId)).toEqual(['P06#01', 'P06#02'])
    const card = cards.find((c) => c.id === 'act-supply')
    expect(copySerialOf('P06-base-02', card).serial).toBe('P06-base-02')
    expect(copySerialOf(null, card).serial).toBe(serialsOf(card)[0].serial)
  })

  it('세력: 모든 세력에 엠블럼이 있고, 학생은 있는 세력에 속한다', () => {
    for (const f of factions) expect(factionEmblemOf(f.id), f.id).toBeTruthy()
    const ids = new Set(factions.map((f) => f.id))
    for (const s of students) expect(ids.has(s.faction), s.name).toBe(true)
    expect(NEUTRAL_FACTION).toBe('schale')
  })

  it('시리얼의 세력: 묶음 태그 속 학생으로 찾고, 없으면 샬레', () => {
    const shot = serialsOf(cards.find((c) => c.id === 'act-shot'))
    const by = (id) => shot.find((s) => s.serial === id)
    expect(by('P01-hoshino-01')).toMatchObject({ faction: 'abydos', student: '호시노', club: '대책위원회' })
    expect(by('P01-hina-01')).toMatchObject({ faction: 'gehenna', student: '히나', club: '선도부' })
    expect(serialsOf(cards.find((c) => c.id === 'act-supply'))[0].faction).toBe('schale')
  })

  it('캐릭터 카드: 학생마다 스탠딩 카드 그림·초상화·세력이 있다', () => {
    const chars = cards.filter((c) => c.type === 'character')
    expect(chars).toHaveLength(35)
    for (const c of chars) {
      const [s] = serialsOf(c)
      expect(s.source, c.id).toBe('image')
      expect(s.faction, c.id).not.toBe(NEUTRAL_FACTION)
      expect(portraitOf(c), c.id).toBeTruthy()
    }
  })

  it('기본 덱은 뱅! 기본판 구성과 같다', () => {
    const deck = decks.find((d) => d.id === 'base-deck')
    const { play, characters, roles } = expandDeck(deck)
    expect(play.copies).toHaveLength(80)
    expect(play.copies.filter((c) => c.card.type === 'action')).toHaveLength(63)
    expect(play.copies.filter((c) => c.card.type === 'equipment')).toHaveLength(17)
    expect(characters.copies).toHaveLength(35)
    expect(roles.copies.map((c) => c.card.roleKind).sort()).toEqual(
      ['guard', 'guard', 'leader', 'outlaw', 'outlaw', 'outlaw', 'renegade'],
    )
    const count = (id) => play.copies.filter((c) => c.card.id === id).length
    expect(count('act-shot')).toBe(25)
    expect(count('act-dodge')).toBe(12)
    expect(count('act-heal')).toBe(6)
  })

  it('확장: 덱 목록과 따로 있고, 체크하면 기본 덱에 더해진다 (닷지 시티 +40장)', () => {
    expect(decks.map((d) => d.id)).not.toContain('dodge-city')
    expect(expansions.map((e) => e.id)).toContain('dodge-city')
    const base = decks.find((d) => d.id === 'base-deck')
    expect(withExpansions(base, [])).toBe(base)
    const merged = withExpansions(base, ['dodge-city'])
    const { play, characters } = expandDeck(merged)
    expect(play.copies).toHaveLength(120)
    expect(characters.copies).toHaveLength(35)
    expect(expandDeck(base).play.copies).toHaveLength(80)
    // 같은 카드는 장수를 합치고, 시리얼은 기본 덱 다음에 확장 것
    const dodge = merged.playCards.find((e) => e.card === 'act-dodge')
    expect(dodge.count).toBe(13)
    expect(dodge.serials[12]).toBe('P02-nonomi-05')
    expect(partOf(dodge, 12)).toMatchObject({ deckId: 'dodge-city', index: 0, need: 1 })
    expect(partOf(dodge, 3)).toMatchObject({ deckId: 'base-deck', index: 3, need: 12 })
    const shot = merged.playCards.find((e) => e.card === 'act-shot')
    expect(shot.count).toBe(29)
    expect(play.copies.filter((c) => c.card.id === 'act-shot').at(-1).copyId).toBe('P01#29')
    expect(merged.playCards.find((e) => e.card === 'tmp-iron-plate')).toMatchObject({ count: 2, parts: [{ deckId: 'dodge-city', count: 2 }] })
  })

  it('엔진용 덱: 사본 id가 모두 다르고 무늬·숫자를 가진다', () => {
    const { db, deck } = gameSetupOf(decks.find((d) => d.id === 'base-deck'))
    const all = [...deck.playCards, ...deck.characters, ...deck.roles]
    expect(new Set(all).size).toBe(all.length)
    // 사본 id = <카드 코드>#<순번>, 고른 시리얼은 사본 정보에
    expect(deck.playCards[0]).toBe('P01#01')
    expect(db.copiesById.get('P01#01').serial).toMatch(/^P01-/)
    for (const id of deck.playCards) expect(db.copiesById.get(id).suit, id).toBeUndefined()
  })
})

describe('validateContent', () => {
  const shot = { id: 'act-shot', code: 'P01', type: 'action', ap: 1, name: '뱅!', text: '', effects: [{ kind: 'attack' }] }
  const char = (id, i) => ({ id, code: `C0${i}`, type: 'character', name: id, text: '', hp: 4 })
  const role = (id, code, roleKind) => ({ id, code, type: 'role', name: id, text: '', goal: 'g', roleKind })
  const cards = [shot, ...['c1', 'c2', 'c3', 'c4'].map((c, i) => char(c, i + 1)), role('r-l', 'R01', 'leader'), role('r-o', 'R02', 'outlaw'), role('r-r', 'R03', 'renegade')]
  const deck = {
    id: 'd',
    name: 'd',
    playerCount: { min: 4, max: 4 },
    roleSetup: { 4: ['leader', 'renegade', 'outlaw', 'outlaw'] },
    playCards: [{ card: 'act-shot', count: 1 }],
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

  it('효과 아이콘·※ 문구·글자 속 표시를 검사한다', () => {
    const withShot = (over) => run({ cards: [{ ...shot, ...over }, ...cards.slice(1)] })
    expect(withShot({ text: '{bang}공격을 **회피**', icons: [['inRange', 'bang']], note: '한 턴에 한 번' })).toBe('')
    expect(withShot({ icons: [['nope']] })).toMatch(/"nope"은 알 수 없는 아이콘/)
    expect(withShot({ icons: ['bang'] })).toMatch(/icons는 아이콘 이름 줄의 배열/)
    expect(withShot({ text: '{zzz} 공격' })).toMatch(/\{zzz\}은 알 수 없는 아이콘/)
    expect(withShot({ text: '**뱅! 공격' })).toMatch(/짝이 맞지 않습니다/)
    expect(withShot({ note: '' })).toMatch(/note/)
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

  it('플레이 카드에 장수(count)가 없으면 잡는다', () => {
    const d = { ...deck, playCards: [{ card: 'act-shot' }] }
    expect(run({ decks: [d] })).toMatch(/count/)
  })

  it('덱에 없는 카드와 잘못된 구역을 잡는다', () => {
    expect(run({ decks: [{ ...deck, playCards: [{ card: 'nope', copies: [] }] }] })).toMatch(/없는 카드 "nope"/)
    expect(run({ decks: [{ ...deck, playCards: [{ card: 'c1', count: 1 }] }] })).toMatch(/playCards에 character/)
  })

  it('인원별 역할 구성이 역할 카드로 안 채워지면 잡는다', () => {
    const d = { ...deck, roles: [{ card: 'r-l', count: 1 }, { card: 'r-o', count: 1 }, { card: 'r-r', count: 1 }] }
    expect(run({ decks: [d] })).toMatch(/outlaw 2장이 필요한데 덱에는 1장/)
  })

  it('고른 시리얼(serials)을 검사한다 (같은 시리얼 여러 번 가능)', () => {
    const withSerials = (serials, n = 1) => ({ ...deck, playCards: [{ card: 'act-shot', count: n, serials }] })
    expect(run({ decks: [withSerials(['P01-hoshino-01'])] })).toBe('')
    expect(run({ decks: [withSerials(['P01-hoshino-01', 'P01-hoshino-01'], 2)] })).toBe('')
    expect(run({ decks: [withSerials(['P02-hoshino-01'])] })).toMatch(/이 카드의 시리얼이 아닌 "P02-hoshino-01"/)
    expect(run({ decks: [withSerials(['P01-001'])] })).toMatch(/이 카드의 시리얼이 아닌/)
    expect(run({ decks: [withSerials(['P01-호시노-01'])] })).toMatch(/이 카드의 시리얼이 아닌/) // 묶음 이름은 영문 소문자
    const over = validateContent({ cards, decks: [withSerials(['P01-hoshino-01', 'P01-hina-01'])] })
    expect(over.warnings.join()).toMatch(/2장 골랐는데 필요한 장수는 1장/)
  })

  it('묶음 정보(플레이버 텍스트·태그·출처)를 검사한다', () => {
    expect(run({ serialInfos: [{ group: 'P01-hoshino', line: '자, 준비됐지?', flavor: '카드 코멘트', tags: ['호시노'] }] })).toBe('')
    expect(run({ serialInfos: [{ group: 'P01-001-01' }] })).toMatch(/group은/)
    expect(run({ serialInfos: [{ group: 'Z99-hoshino' }] })).toMatch(/카드 코드 Z99가 없습니다/)
    expect(run({ serialInfos: [{ group: 'P01-hoshino', tags: 'x' }] })).toMatch(/tags는/)
    expect(run({ serialInfos: [{ group: 'P01-hoshino', line: '' }] })).toMatch(/line\(대사\)은/)
    expect(run({ serialInfos: [{ group: 'P01-hoshino', flavor: '' }] })).toMatch(/flavor는/)
    expect(run({ serialInfos: [{ group: 'P01-hoshino', credits: { 'P01-hoshino-01': '@someone' } }] })).toBe('')
    expect(run({ serialInfos: [{ group: 'P01-hoshino', credits: { 'P01-hina-01': '@someone' } }] })).toMatch(/credits의/)
    expect(run({ serialInfos: [{ group: 'P01-hoshino', credits: { 'P01-hoshino-01': '' } }] })).toMatch(/출처가 비어/)
  })

  it('세력 표와 묶음의 세력을 검사한다', () => {
    const fs = [{ id: 'abydos', name: '아비도스' }, { id: 'schale', name: '샬레', neutral: true }]
    expect(run({ factions: fs, students: [{ name: '호시노', faction: 'abydos' }] })).toBe('')
    expect(run({ factions: fs, students: [{ name: '호시노', faction: 'nowhere' }] })).toMatch(/없는 세력 "nowhere"/)
    expect(run({ factions: fs, students: [{ name: 'a', faction: 'abydos' }, { name: 'a', faction: 'abydos' }] })).toMatch(/두 번/)
    expect(run({ factions: fs, serialInfos: [{ group: 'P01-hoshino', faction: 'nowhere' }] })).toMatch(/없는 세력/)
  })

  it('카드 코드가 없는 이미지 파일을 경고한다', () => {
    expect(validateContent({ cards, decks: [deck], orphanSerials: ['Z99-001'] }).warnings.join()).toMatch(/Z99-001/)
  })
})
