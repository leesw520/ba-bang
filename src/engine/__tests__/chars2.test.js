/** C21~C35 캐릭터 능력·EX 스킬, 은신·표식 상태 */
import { describe, it, expect } from 'vitest'
import { RuleError } from '../index.js'
import { beginTurn } from '../turn.js'
import { distance } from '../helpers.js'
import { engine, deck, newGame, scene, handIds, inPlayIds, copyIn, copiesOf, allCards, db } from './helpers.js'

const { apply, listActions } = engine
const play = (s, player, cardId, extra = {}) => apply(s, { type: 'PLAY', player, copyId: copyIn(s, player, cardId), ...extra })
const respond = (s, player, cardId) => apply(s, { type: 'RESPOND', player, copyId: cardId ? copyIn(s, player, cardId) : null })
const choose = (s, player, option) => apply(s, { type: 'CHOOSE', player, option: String(option) })
const ex = (s, player, extra = {}) => apply(s, { type: 'EX', player, ...extra })
const expectRule = (fn, msg) => expect(fn).toThrow(msg ? new RegExp(msg) : RuleError)
const inPlayCopy = (s, i, cardId) => s.players[i].inPlay[inPlayIds(s, i).indexOf(cardId)]
const base = (opts) => scene(newGame(4, 1), opts)

describe('은신', () => {
  it('은신 상태면 대상 지정 효과의 대상이 되지 않고, 모두에게 적용되는 효과는 받는다', () => {
    let s = base({ hands: { 0: ['act-shot', 'act-volley'], 1: [] }, inPlay: { 1: ['status-stealth'] } })
    expectRule(() => play(s, 0, 'act-shot', { target: 1 }), '은신')
    expect(listActions(s).some((a) => a.type === 'PLAY' && a.target === 1)).toBe(false)
    s = play(s, 0, 'act-volley')
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
  })

  it('다른 플레이어끼리 거리를 셀 때 은신한 자리는 건너뛴다 (본인 거리는 그대로)', () => {
    const s = base({ inPlay: { 1: ['status-stealth'] } })
    const ctx = { s, db }
    expect(distance(ctx, 0, 2)).toBe(1) // 0-1-2 → 1을 건너뜀
    expect(distance(ctx, 2, 0)).toBe(1)
    expect(distance(ctx, 1, 2)).toBe(1)
    const plain = { s: base({}), db }
    expect(distance(ctx, 1, 3)).toBe(distance(plain, 1, 3)) // 본인이 잴 때는 그대로
  })

  it('다음 자기 차례가 시작할 때 버린다', () => {
    let s = base({ inPlay: { 1: ['status-stealth'] } })
    const ctx = { s: structuredClone(s), db }
    beginTurn(ctx, 1)
    expect(inPlayIds(ctx.s, 1)).not.toContain('status-stealth')
  })
})

describe('무츠키', () => {
  it('누가 주사위를 굴리면 손패가 5장 이하일 때 1장 뽑는다', () => {
    let s = base({ chars: { 2: 'mutsuki' }, hands: { 0: ['act-shot'], 1: [], 2: [] }, inPlay: { 1: ['eq-shield'] }, dice: [1, 1] })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[2].hand).toHaveLength(1)
  })

  it('EX 폭탄 선물: 버린 더미의 다이너마이트를 다른 플레이어 앞에 놓고, 없으면 불발', () => {
    let s = base({ chars: { 0: 'mutsuki' } })
    const bomb = copiesOf('eq-bomb')[0]
    s.deck = s.deck.filter((c) => c !== bomb)
    s.discard.push(bomb)
    s = ex(s, 0, { target: 2 })
    expect(inPlayIds(s, 2)).toContain('eq-bomb')
    expect(s.players[0].ap).toBe(3)
    let t = base({ chars: { 0: 'mutsuki' }, inPlay: { 3: ['eq-bomb'] } })
    t = ex(t, 0, { target: 1 })
    expect(inPlayIds(t, 1)).not.toContain('eq-bomb')
    expect(t.log.at(-1).msg).toContain('불발')
  })
})

describe('하루카', () => {
  it('피해를 받으면 은신 상태가 된다', () => {
    let s = base({ chars: { 1: 'haruka' }, hands: { 0: ['act-shot'], 1: [] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(inPlayIds(s, 1)).toContain('status-stealth')
  })

  it('EX 펌프 패닝: 카드 2장을 뽑고, 손패의 뱅! 카드를 원하는 만큼 (차례당 제한 없음, 사정거리 지킴)', () => {
    let s = base({ chars: { 0: 'haruka', 3: 'shiroko' }, hands: { 0: ['act-shot', 'act-shot', 'act-shot'], 1: [], 3: [] } })
    s = ex(s, 0)
    const ask = s.pending.at(-1)
    expect(ask.kind).toBe('haruka_bang')
    expect(ask.options.map((o) => o.id)).toEqual(['1', '3', 'done'])
    s = choose(s, 0, 1)
    expect(s.pending.at(-1).kind).toBe('haruka_bang')
    s = choose(s, 0, 3)
    s = choose(s, 0, 'done')
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
    expect(s.players[3].hp).toBe(s.players[3].maxHp - 1)
    // 뱅! 3장 + 2장 뽑기 − 쓴 2장
    expect(s.players[0].hand).toHaveLength(3)
    expect(s.log.some((l) => l.msg.includes('펌프 패닝: 카드 2장을 뽑습니다'))).toBe(true)
  })
})

describe('준코', () => {
  it('생명력은 3', () => {
    expect(db.cardsById.get('char-junko').hp).toBe(3)
  })

  it('전투 불능이 될 때 주사위 2개 중 짝수가 하나라도 나오면 생명력 1로 남는다', () => {
    let s = base({ chars: { 1: 'junko' }, hands: { 0: ['act-shot'], 1: [] }, hp: { 1: 1 }, dice: [1, 4] })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[1]).toMatchObject({ alive: true, hp: 1 })
    let t = base({ chars: { 1: 'junko' }, hands: { 0: ['act-shot'], 1: [] }, hp: { 1: 1 }, dice: [1, 3] })
    t = play(t, 0, 'act-shot', { target: 1 })
    expect(t.players[1].alive).toBe(false)
  })

  it('EX 공복의 분노: 생명력 1을 잃고 피해 2의 뱅!', () => {
    let s = base({ chars: { 0: 'junko' }, hands: { 1: [] } })
    const hp0 = s.players[0].hp
    s = ex(s, 0, { target: 1 })
    expect(s.players[0].hp).toBe(hp0 - 1)
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 2)
  })
})

describe('아카네', () => {
  it('다이너마이트 판정은 언제나 성공해서 다음 플레이어에게 넘어간다', () => {
    let s = base({ chars: { 1: 'akane' }, inPlay: { 1: ['eq-bomb'] }, dice: [1, 1, 1] })
    const ctx = { s: structuredClone(s), db }
    beginTurn(ctx, 1)
    expect(ctx.s.players[1].hp).toBe(ctx.s.players[1].maxHp)
    expect(inPlayIds(ctx.s, 2)).toContain('eq-bomb')
  })

  it('다이너마이트 카드를 다른 플레이어 앞에 놓을 수 있다 (거리 상관없음)', () => {
    let s = base({ chars: { 0: 'akane' }, hands: { 0: ['eq-bomb'] } })
    s = play(s, 0, 'eq-bomb', { target: 2 })
    expect(inPlayIds(s, 2)).toContain('eq-bomb')
  })

  it('EX: 앞의 카드 1장을 버리고, 버린 더미에 다이너마이트가 있으면 놓을 곳을 고른다', () => {
    let s = base({ chars: { 0: 'akane' }, inPlay: { 2: ['eq-bomb', 'eq-scope'] } })
    s = ex(s, 0, { target: 2 })
    s = choose(s, 0, inPlayCopy(s, 2, 'eq-bomb'))
    expect(s.pending.at(-1).kind).toBe('akane_bomb')
    s = choose(s, 0, 3)
    expect(inPlayIds(s, 3)).toContain('eq-bomb')
    expect(inPlayIds(s, 2)).toEqual(['eq-scope'])
  })
})

describe('미도리·모모이', () => {
  it('남은 플레이어가 미도리와 모모이 둘뿐이면 특수 승리', () => {
    let s = base({ chars: { 0: 'midori', 2: 'momoi' }, hands: { 0: ['act-shot'], 1: [] }, hp: { 1: 1 }, alive: { 3: false }, roles: { 0: 'outlaw', 1: 'leader', 2: 'guard', 3: 'renegade' } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.winner).toMatchObject({ team: 'twins', players: [0, 2] })
  })

  it('미도리 스케치: 차례가 시작할 때 고른 캐릭터의 능력을 쓴다', () => {
    let s = base({ chars: { 1: 'midori', 2: 'haruna' } })
    const ctx = { s: structuredClone(s), db }
    beginTurn(ctx, 1)
    s = ctx.s
    expect(s.pending.at(-1).kind).toBe('midori_sketch')
    s = choose(s, 1, 2)
    expect(s.players[1].sketch).toBe('haruna')
    expect(s.turn.phase).toBe('start')
  })

  it('미도리 EX 드로잉 아트: 살아 있는 수 + 1장, 다른 플레이어마다 1장씩 주고 2장을 가진다', () => {
    let s = base({ chars: { 0: 'midori' }, hands: { 0: [], 1: [], 2: [], 3: [] } })
    s = ex(s, 0)
    for (const j of [1, 2, 3]) {
      const ask = s.pending.at(-1)
      expect(ask.kind).toBe('midori_give')
      s = choose(s, 0, ask.options[0].id)
      expect(s.players[j].hand).toHaveLength(1)
    }
    expect(s.players[0].hand).toHaveLength(2)
    expect(allCards(s)).toHaveLength(80)
  })

  it('모모이 치트키: 빗나감!을 뱅!으로 쓰고, 뱅!으로 뱅!을 피한다', () => {
    let s = base({ chars: { 0: 'momoi' }, hands: { 0: ['act-dodge'], 1: [] } })
    s = play(s, 0, 'act-dodge', { target: 1 })
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
    let t = base({ chars: { 1: 'momoi' }, hands: { 0: ['act-shot'], 1: ['act-shot'] } })
    t = play(t, 0, 'act-shot', { target: 1 })
    t = respond(t, 1, 'act-shot')
    expect(t.players[1].hp).toBe(t.players[1].maxHp)
  })

  it('모모이 EX 모방은 창작의 어머니: 플레이 중인 다른 캐릭터의 EX를 그 비용으로 복사해 쓴다', () => {
    const chars = { 0: 'momoi', 1: 'wakamo', 2: 'kazusa', 3: 'shiroko' }
    let s = base({ chars, hands: { 0: [], 1: [], 2: [], 3: [] }, ap: { 0: 5 } })
    s = ex(s, 0)
    const ask = s.pending.at(-1)
    expect(ask.kind).toBe('momoi_copy')
    expect(ask.options.map((o) => o.id)).toContain('1')
    s = choose(s, 0, '1')
    expect(s.players[0].ap).toBe(0)
    for (const j of [1, 2, 3]) expect(s.players[j].hand.some((c) => db.copiesById.get(c).card === 'status-hongwha')).toBe(true)
    // AP가 모자라면 그 EX는 고를 수 없다
    let t = base({ chars, ap: { 0: 4 } })
    t = ex(t, 0)
    expect(t.pending.at(-1).options.map((o) => o.id)).not.toContain('1')
    // 탈락한 캐릭터의 EX는 고를 수 없다
    let u = base({ chars, ap: { 0: 6 } })
    u.players[1].alive = false
    u = ex(u, 0)
    expect(u.pending.at(-1).options.map((o) => o.id)).not.toContain('1')
  })

  it('모모이 EX: 대상이 있는 EX는 대상을 고른다', () => {
    let s = base({ chars: { 0: 'momoi', 1: 'natsu', 2: 'iori', 3: 'yuuka' }, hp: { 2: 1 }, ap: { 0: 6 } })
    s = ex(s, 0)
    s = choose(s, 0, '1')
    expect(s.pending.at(-1).kind).toBe('momoi_copy_target')
    s = choose(s, 0, '2')
    expect(s.players[2].hp).toBe(2)
    expect(s.players[0].ap).toBe(3)
  })

  it('미도리 스케치: 이전 차례에 고른 캐릭터는 고를 수 없다', () => {
    let s = base({ chars: { 0: 'midori', 1: 'wakamo', 2: 'kazusa', 3: 'shiroko' } })
    s = engine.apply(s, { type: 'END_TURN', player: 0, discard: [] })
    s.turn.player = 3
    s.turn.phase = 'play'
    s.pending = []
    s.players[3].hand = []
    s = engine.apply(s, { type: 'END_TURN', player: 3, discard: [] })
    let ask = s.pending.at(-1)
    expect(ask.kind).toBe('midori_sketch')
    expect(ask.options.map((o) => o.id)).toEqual(['1', '2', '3'])
    s = choose(s, 0, '2')
    expect(s.players[0].sketch).toBe('kazusa')
    s.turn.player = 3
    s.turn.phase = 'play'
    s.pending = []
    s.players[3].hand = []
    s = engine.apply(s, { type: 'END_TURN', player: 3, discard: [] })
    ask = s.pending.at(-1)
    expect(ask.options.map((o) => o.id)).toEqual(['1', '3'])
  })

  it('나츠 디저트 타임: 내 차례에 카드 2장을 버리고 생명력 1 회복', () => {
    let s = base({ chars: { 0: 'natsu' }, hands: { 0: ['act-shot', 'act-dodge', 'act-supply'] }, hp: { 0: 1 } })
    const cards = [copyIn(s, 0, 'act-shot'), copyIn(s, 0, 'act-dodge')]
    s = apply(s, { type: 'ABILITY', player: 0, cards })
    expect(s.players[0].hp).toBe(2)
    expect(handIds(s, 0)).toEqual(['act-supply'])
    let full = base({ chars: { 0: 'natsu' }, hands: { 0: ['act-shot', 'act-dodge'] } })
    expect(() => apply(full, { type: 'ABILITY', player: 0, cards: full.players[0].hand })).toThrow(RuleError)
  })
})

describe('노아', () => {
  it('완전기억능력: 손패 1장을 버리고 마지막 행동 카드를 한 번 더 (차례마다 1번)', () => {
    let s = base({ chars: { 0: 'noa' }, hands: { 0: ['act-supply', 'act-dodge'] } })
    s = play(s, 0, 'act-supply')
    const n = s.players[0].hand.length
    s = apply(s, { type: 'ABILITY', player: 0 })
    s = choose(s, 0, copyIn(s, 0, 'act-dodge'))
    expect(s.players[0].hand).toHaveLength(n - 1 + 2)
    expectRule(() => apply(s, { type: 'ABILITY', player: 0 }), '1번')
  })

  it('다시 쓴 뱅!도 차례당 뱅! 제한에 들어간다', () => {
    let s = base({ chars: { 0: 'noa' }, hands: { 0: ['act-shot', 'act-dodge'], 1: [] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expectRule(() => apply(s, { type: 'ABILITY', player: 0 }))
  })

  it('EX: 손패를 보고 1장을 버리게 하고 표식', () => {
    let s = base({ chars: { 0: 'noa' }, hands: { 1: ['act-dodge', 'act-shot'] } })
    s = ex(s, 0, { target: 1 })
    expect(s.pending.at(-1)).toMatchObject({ kind: 'noa_discard', secret: true })
    s = choose(s, 0, copyIn(s, 1, 'act-dodge'))
    expect(handIds(s, 1)).toEqual(['act-shot'])
    expect(inPlayIds(s, 1)).toContain('status-mark')
  })
})

describe('코유키', () => {
  it('EX 뜻 밖의 변수: AP를 모두 써서 주사위 X개. 눈마다 추가 효과', () => {
    let s = base({ chars: { 0: 'koyuki' }, hands: { 0: [] }, hp: { 0: 2 }, ap: { 0: 3 }, dice: [1, 2, 3] })
    const card = s.deck.at(-1)
    s = ex(s, 0)
    expect(s.players[0].hp).toBe(3) // 1: 회복
    expect(s.players[0].hand).toEqual([card]) // 2: 1장
    expect(s.players[0].ap).toBe(1) // AP 3을 모두 쓰고, 3: AP +1
  })

  it('4: 버린 더미 맨 위 카드, 5: 나를 정화', () => {
    let s = base({ chars: { 0: 'koyuki' }, hands: { 0: [] }, inPlay: { 0: ['status-fear'] }, ap: { 0: 2 }, dice: [4, 5] })
    const top = copiesOf('act-heal')[0]
    s.deck = s.deck.filter((c) => c !== top)
    s.discard.push(top)
    s = ex(s, 0)
    expect(s.players[0].hand).toEqual([top])
    expect(inPlayIds(s, 0)).not.toContain('status-fear')
  })
})

describe('하스미', () => {
  it('내 차례의 첫 뱅! 카드는 빗나감! 2개가 필요하다', () => {
    let s = base({ chars: { 0: 'hasumi' }, hands: { 0: ['act-shot'], 1: ['act-dodge'] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    s = respond(s, 1, 'act-dodge')
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
  })

  it('EX 아머 피어싱 샷: 피해 2, 엄폐 무시', () => {
    let s = base({ chars: { 0: 'hasumi' }, hands: { 1: [] }, inPlay: { 1: ['eq-shield'] }, dice: [2, 2] })
    s = ex(s, 0, { target: 1 })
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 2)
  })
})

describe('스즈미', () => {
  it('긴급 회피: 손패 2장을 버려 회피한다', () => {
    let s = base({ chars: { 1: 'suzumi' }, hands: { 0: ['act-shot'], 1: ['act-heal', 'act-supply'] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.pending.at(-1).kind).toBe('suzumi_evade')
    s = choose(s, 1, copyIn(s, 1, 'act-heal'))
    s = choose(s, 1, copyIn(s, 1, 'act-supply'))
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s.players[1].maxHp)
    expect(s.players[1].hand).toHaveLength(0)
  })

  it('EX 사제 섬광탄: 사정거리 안 모두 혼란', () => {
    let s = base({ chars: { 0: 'suzumi', 3: 'shiroko' } })
    s = ex(s, 0)
    expect(inPlayIds(s, 1)).toContain('status-confusion')
    expect(inPlayIds(s, 3)).toContain('status-confusion')
    expect(inPlayIds(s, 2)).not.toContain('status-confusion')
  })
})

describe('우이·이즈나·미유', () => {
  it('우이: 카드를 쓰지 않은 차례가 끝나면 은신, 카드를 쓰면 은신하지 않는다', () => {
    let s = base({ chars: { 0: 'ui' }, hands: { 0: [] } })
    s = apply(s, { type: 'END_TURN', player: 0, discard: [] })
    expect(inPlayIds(s, 0)).toContain('status-stealth')
    let t = base({ chars: { 0: 'ui' }, hands: { 0: ['act-supply'] } })
    t = play(t, 0, 'act-supply')
    t = apply(t, { type: 'END_TURN', player: 0, discard: [] })
    expect(inPlayIds(t, 0)).not.toContain('status-stealth')
  })

  it('우이 EX 고서 전문가: 덱에서 원하는 카드 1장', () => {
    let s = base({ chars: { 0: 'ui' }, hands: { 0: [] } })
    s = ex(s, 0)
    s = choose(s, 0, 'act-duel')
    expect(handIds(s, 0)).toEqual(['act-duel'])
  })

  it('이즈나 닌닌!: 차례가 끝날 때 손패 1장을 두루마리로 (손패 제한은 그 뒤에, 최대 4장)', () => {
    let s = base({ chars: { 0: 'izuna' }, hands: { 0: ['act-dodge', 'act-heal', 'act-shot', 'act-supply', 'act-duel'] }, hp: { 0: 3 } })
    const scroll = copyIn(s, 0, 'act-dodge')
    // 5장 − 두루마리 1장 = 4장 → 생명력 3이라 1장만 버린다
    expectRule(() => apply(s, { type: 'END_TURN', player: 0, scroll, discard: [] }))
    s = apply(s, { type: 'END_TURN', player: 0, scroll, discard: [copyIn(s, 0, 'act-duel')] })
    expect(s.players[0].stash.map((x) => x.copyId)).toEqual([scroll])
    expect(s.players[0].hand).toHaveLength(3)
    expect(allCards(s)).toHaveLength(80)
    const full = base({ chars: { 0: 'izuna' }, hands: { 0: ['act-heal'] } })
    full.players[0].stash = copiesOf('act-shot').filter((c) => full.deck.includes(c)).slice(0, 4).map((c) => ({ copyId: c, turn: 0 }))
    full.deck = full.deck.filter((c) => !full.players[0].stash.some((x) => x.copyId === c))
    expectRule(() => apply(full, { type: 'END_TURN', player: 0, scroll: copyIn(full, 0, 'act-heal'), discard: [] }), '최대 4장')
    const other = base({ chars: { 0: 'shiroko' }, hands: { 0: ['act-heal'] } })
    expectRule(() => apply(other, { type: 'END_TURN', player: 0, scroll: copyIn(other, 0, 'act-heal'), discard: [] }))
  })

  it('이즈나 EX: 두루마리 장수에 따라 — 0장 은신 / 1장 3장 뽑기 / 3장 회복 2 / 4장 다른 모두 피해 1', () => {
    const scrolls = (s, n) => {
      const cs = copiesOf('act-shot').filter((c) => s.deck.includes(c)).slice(0, n)
      s.deck = s.deck.filter((c) => !cs.includes(c))
      s.players[0].stash = cs.map((c) => ({ copyId: c, turn: 0 }))
    }
    let s = base({ chars: { 0: 'izuna' }, hands: { 0: [] } })
    s = ex(s, 0)
    expect(inPlayIds(s, 0)).toContain('status-stealth')
    expect(s.players[0].hand).toHaveLength(0)
    let a = base({ chars: { 0: 'izuna' }, hands: { 0: [] } })
    scrolls(a, 1)
    a = ex(a, 0)
    expect(a.players[0].hand).toHaveLength(3)
    expect(a.players[0].stash).toHaveLength(0)
    let b = base({ chars: { 0: 'izuna' }, hands: { 0: [] }, hp: { 0: 1 } })
    scrolls(b, 3)
    b = ex(b, 0)
    expect(b.players[0].hp).toBe(3)
    let c = base({ chars: { 0: 'izuna' }, hands: { 1: ['act-dodge'], 2: [], 3: [] }, inPlay: { 2: ['eq-shield'] } })
    scrolls(c, 4)
    c = ex(c, 0)
    expect(c.pending).toHaveLength(0)
    for (const j of [1, 2, 3]) expect(c.players[j].hp).toBe(c.players[j].maxHp - 1)
    expect(allCards(c)).toHaveLength(80)
  })

  it('이즈나 EX 2종: 사정거리 안 1명에게 뱅!, 명중하면 손패 1장을 무작위로 버리게 한다', () => {
    let s = base({ chars: { 0: 'izuna' }, hands: { 1: ['act-heal', 'act-supply'] } })
    const [a, b] = [copiesOf('act-shot').find((c) => s.deck.includes(c)), copiesOf('act-duel').find((c) => s.deck.includes(c))]
    s.deck = s.deck.filter((c) => c !== a && c !== b)
    s.players[0].stash = [{ copyId: a, turn: 0 }, { copyId: b, turn: 0 }]
    s = ex(s, 0, { target: 1 })
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
    expect(s.players[1].hand).toHaveLength(1)
  })

  it('미유: 카드 뽑기 단계에 버린 더미에서 가져온다', () => {
    let s = base({ chars: { 0: 'miyu' }, hands: { 0: [] } })
    const a = copiesOf('act-duel')[0]
    s.deck = s.deck.filter((c) => c !== a)
    s.discard.push(a)
    s.turn.phase = 'draw'
    s.turn.drawn = false
    s = apply(s, { type: 'DRAW', player: 0 })
    expect(s.players[0].hand).toContain(a)
    expect(s.players[0].hand).toHaveLength(2)
  })

  it('미유 EX: 뱅! 1장 + 무기 1장, 은신', () => {
    let s = base({ chars: { 0: 'miyu' }, hands: { 0: [] } })
    s = ex(s, 0)
    s = choose(s, 0, 'wpn-sr')
    expect(handIds(s, 0).sort()).toEqual(['act-shot', 'wpn-sr'])
    expect(inPlayIds(s, 0)).toContain('status-stealth')
  })
})

describe('슌·체리노', () => {
  it('슌은 AP 2를 더 받고 시작한다', () => {
    const isShun = (cp) => db.copiesById.get(cp).card === 'char-shun'
    for (let seed = 1; seed < 400; seed++) {
      const c = engine.characterCandidates({ deck, playerCount: 4, seed })
      const seat = c.candidates.findIndex((l) => l.some(isShun))
      if (seat < 0) continue
      const s = engine.newGame({ deck, playerCount: 4, seed, picks: { [seat]: c.candidates[seat].find(isShun) } })
      expect(s.players[seat].ap).toBe(s.players[seat].role === 'leader' ? 3 : 2)
      return
    }
    throw new Error('슌 후보를 찾지 못함')
  })

  it('슌 EX: 나를 뺀 모두가 뱅! 1장을 버리고, 없으면 손패를 보여 준다. 나와 뱅!이 없던 플레이어는 1장 뽑는다', () => {
    let s = base({ chars: { 0: 'shun', 3: 'momoi' }, hands: { 0: [], 1: ['act-shot', 'act-heal'], 2: ['act-heal'], 3: ['act-dodge'] }, inPlay: { 2: ['status-stealth'] } })
    s = ex(s, 0)
    expect(handIds(s, 1)).toEqual(['act-heal'])
    expect(s.players[2].hand).toHaveLength(2)
    expect(s.log.some((l) => l.t === 'reveal' && l.player === 2)).toBe(true)
    // 모모이는 빗나감!을 뱅! 카드로 낸다
    expect(s.players[3].hand).toHaveLength(0)
    expect(s.players[0].hand).toHaveLength(1)
    expect(allCards(s)).toHaveLength(80)
  })

  it('체리노 숙청!: 장착 카드 1장을 버리고 2장 뽑기 (차례마다 1번)', () => {
    let s = base({ chars: { 0: 'cherino' }, hands: { 0: [] }, inPlay: { 0: ['eq-scope', 'wpn-hg'] } })
    s = apply(s, { type: 'ABILITY', player: 0, targetCard: inPlayCopy(s, 0, 'eq-scope') })
    expect(inPlayIds(s, 0)).toEqual(['wpn-hg'])
    expect(s.players[0].hand).toHaveLength(2)
    expectRule(() => apply(s, { type: 'ABILITY', player: 0, targetCard: inPlayCopy(s, 0, 'wpn-hg') }), '1번')
  })

  it('체리노 EX 혁명!: 생명력이 높은 플레이어와 손패·앞의 카드를 바꾼다 (결속 카드는 그대로)', () => {
    let s = base({ chars: { 0: 'cherino', 1: 'hifumi' }, hp: { 0: 1 }, hands: { 0: ['act-heal'], 1: ['act-shot'] }, inPlay: { 0: ['eq-scope'], 1: ['wpn-sr', 'bond-peroro'] } })
    expectRule(() => ex(base({ chars: { 0: 'cherino' } }), 0, { target: 1 }), '생명력')
    s = ex(s, 0, { target: 1 })
    expect(handIds(s, 0)).toEqual(['act-shot'])
    expect(handIds(s, 1)).toEqual(['act-heal'])
    expect(inPlayIds(s, 0)).toEqual(['wpn-sr'])
    expect(inPlayIds(s, 1).sort()).toEqual(['bond-peroro', 'eq-scope'])
  })
})

describe('유우카 Q.E.D (AP X)', () => {
  it('AP를 모두 써서 덱 위 X장을 본다', () => {
    let s = base({ chars: { 0: 'yuuka' }, ap: { 0: 4 } })
    s = ex(s, 0)
    expect(s.players[0].ap).toBe(0)
    expect(s.pending.at(-1).revealed).toHaveLength(4)
  })
})

describe('오토마 머리', () => {
  it('정체 추론: 보안관을 친 사람은 무법자일 확률이 오른다', async () => {
    const { beliefs } = await import('../ai-mind.js')
    let s = base({ hands: { 1: ['act-shot'] }, roles: { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'renegade' } })
    s.turn.player = 1
    const before = beliefs(s, db, 2).P[1].outlaw
    s = play(s, 1, 'act-shot', { target: 0 })
    const after = beliefs(s, db, 2).P[1].outlaw
    expect(after).toBeGreaterThan(before)
  })

  it('플레이 평점: 적에게 준 피해는 +, 아군에게 준 피해는 따로 센다', async () => {
    const { rateGame } = await import('../ai-mind.js')
    let s = base({ hands: { 0: ['act-shot'], 1: [] }, roles: { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'renegade' } })
    s = play(s, 0, 'act-shot', { target: 1 })
    const r = rateGame(db, s)
    expect(r[0].parts.dmg).toBeGreaterThan(0)
    expect(r[0].parts.friendly).toBe(0)
    expect(['S', 'A', 'B', 'C', 'D']).toContain(r[0].grade)
  })
})
