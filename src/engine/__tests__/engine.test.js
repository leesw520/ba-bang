import { describe, it, expect } from 'vitest'
import { RuleError } from '../index.js'
import { nextRandom } from '../rng.js'
import { beginTurn } from '../turn.js'
import { damage } from '../damage.js'
import { distance, rangeOf, runCheck, discardFromPlay } from '../helpers.js'
import {
  engine,
  deck,
  newGame,
  scene,
  handIds,
  inPlayIds,
  copyIn,
  allCards,
  allPileCards,
  db,
  copiesOf,
} from './helpers.js'

const { apply } = engine
const play = (s, player, cardId, extra = {}) => apply(s, { type: 'PLAY', player, copyId: copyIn(s, player, cardId), ...extra })
const choose = (s, player, option) => apply(s, { type: 'CHOOSE', player, option: String(option) })
const respond = (s, player, cardId) =>
  apply(s, { type: 'RESPOND', player, copyId: cardId ? copyIn(s, player, cardId) : null })
const expectRule = (fn, msg) => expect(fn).toThrow(msg ? new RegExp(msg) : RuleError)


describe('셋업', () => {
  it('4인: 보안관·배신자·무법자 2, 보안관부터 시작, 생명력만큼 손패', () => {
    const s = newGame(4, 7)
    expect(s.players.map((p) => p.role).sort()).toEqual(['leader', 'outlaw', 'outlaw', 'renegade'])
    const leader = s.players.find((p) => p.role === 'leader')
    expect(s.turn).toMatchObject({ player: leader.index, phase: 'start' })
    expect(s.round).toBe(1)
    expect(leader.ap).toBe(1) // AP 0으로 시작, 차례 시작에 +1
    for (const p of s.players) expect(p.hand).toHaveLength(p.hp)
    expect(allCards(s)).toHaveLength(80)
  })

  it('보안관은 최대 생명력 +1, 정체 공개', () => {
    const s = newGame(5, 3)
    const leader = s.players.find((p) => p.role === 'leader')
    expect(leader.roleRevealed).toBe(true)
    expect(leader.maxHp).toBe(engine.viewFor(s).players[leader.index].maxHp)
    expect(s.players.filter((p) => p.roleRevealed)).toHaveLength(1)
  })

  it('7인: 부관 2, 무법자 3', () => {
    const roles = newGame(7, 1).players.map((p) => p.role)
    expect(roles.filter((r) => r === 'guard')).toHaveLength(2)
    expect(roles.filter((r) => r === 'outlaw')).toHaveLength(3)
  })

  it('같은 시드는 같은 게임, 다른 시드는 다른 게임', () => {
    expect(newGame(5, 42)).toEqual(newGame(5, 42))
    expect(newGame(5, 42).deck).not.toEqual(newGame(5, 43).deck)
  })

  it('인원 범위 밖이면 거부', () => {
    expectRule(() => newGame(3), '4~7명')
  })

  it('AP: 차례 시작에 +1, 생명력을 1 잃을 때마다 +1, 최대 6까지 쌓인다', () => {
    const s = structuredClone(newGame(4, 1))
    const ctx = { s, db }
    const i = s.turn.player
    s.players[i].ap = 2
    beginTurn(ctx, i)
    expect(s.players[i].ap).toBe(3)
    damage(ctx, i, 2, null)
    expect(s.players[i].ap).toBe(5)
    damage(ctx, i, 1, null)
    beginTurn(ctx, i)
    expect(s.players[i].ap).toBe(6)
  })

  it('카드에는 AP 비용이 없다 (AP 0이어도 뱅!·장비를 쓴다)', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'wpn-hg', 'act-supply'] }, ap: { 0: 0 } })
    s = play(s, 0, 'wpn-hg')
    s = play(s, 0, 'act-supply')
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[0].ap).toBe(0)
    expect(inPlayIds(s, 0)).toContain('wpn-hg')
  })

  it('캐릭터 고르기: 자리마다 겹치지 않는 후보, 고른 캐릭터로 시작하고 역할은 그대로', () => {
    const opts = { deck, playerCount: 5, seed: 77 }
    const { roles, candidates } = engine.characterCandidates(opts)
    expect(candidates).toHaveLength(5)
    expect(new Set(candidates.flat()).size).toBe(candidates.flat().length)
    expect(candidates.every((c) => c.length === 3)).toBe(true)
    const pick = candidates[2][1]
    const s = engine.newGame({ ...opts, picks: { 2: pick } })
    expect(s.players[2].character).toBe(pick)
    expect(s.players[0].character).toBe(candidates[0][0])
    expect(s.players.map((p) => p.role)).toEqual(roles)
    expectRule(() => engine.newGame({ ...opts, picks: { 2: candidates[3][0] } }), '후보가 아닙니다')
  })
})

describe('차례 진행', () => {
  it('시작 → 드로우 → 메인 → 종료', () => {
    let s = scene(newGame(4, 1), { turn: 0 })
    s.turn.phase = 'start'
    s.turn.drawn = false
    const i = 0
    expectRule(() => apply(s, { type: 'END_TURN', player: i }), '메인 페이즈가 아닙니다')
    s = apply(s, { type: 'ADVANCE', player: i })
    expect(s.turn.phase).toBe('draw')
    expectRule(() => apply(s, { type: 'ADVANCE', player: i }), '먼저 카드를 뽑아야')
    const before = s.players[i].hand.length
    s = apply(s, { type: 'DRAW', player: i })
    expect(s.players[i].hand).toHaveLength(before + 2)
    expectRule(() => apply(s, { type: 'DRAW', player: i }), '이미 카드를 뽑았습니다')
    s = apply(s, { type: 'ADVANCE', player: i })
    expect(s.turn.phase).toBe('play')
    expectRule(() => apply(s, { type: 'DRAW', player: i }), '드로우 페이즈가 아닙니다')
  })

  it('다른 사람 차례에는 행동할 수 없다', () => {
    const s = newGame(4, 1)
    const other = (s.turn.player + 1) % 4
    expectRule(() => apply(s, { type: 'DRAW', player: other }), '차례가 아닙니다')
  })

  it('손패가 생명력보다 많으면 그만큼 버려야 턴을 끝낼 수 있다', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-shot', 'act-dodge', 'act-dodge'] }, hp: { 0: 2 } })
    expectRule(() => apply(s, { type: 'END_TURN', player: 0 }), '2장을 골라 버리세요')
    s = apply(s, { type: 'END_TURN', player: 0, discard: s.players[0].hand.slice(0, 2) })
    expect(s.players[0].hand).toHaveLength(2)
    expect(s.turn).toMatchObject({ player: 1, phase: 'start' })
  })

  it('EX 스킬은 소진 상태로 시작하고, 내 차례가 끝나면 준비된다 (차례 시작에는 준비되지 않음)', () => {
    const g = newGame(4, 1)
    expect(g.players.every((p) => !p.exReady)).toBe(true)
    let s = scene(g, { hands: { 0: [] } })
    s.players.forEach((p) => (p.exReady = false))
    s = apply(s, { type: 'END_TURN', player: 0 })
    expect(s.players[0].exReady).toBe(true)
    expect(s.players[1].exReady).toBe(false) // 차례가 시작해도 아직
  })
})

describe('뱅!과 빗나감!', () => {
  const base = () => scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-shot'], 1: ['act-dodge'] } })

  it('빗나감!으로 막으면 피해 없음', () => {
    let s = play(base(), 0, 'act-shot', { target: 1 })
    expect(s.pending.at(-1)).toMatchObject({ type: 'attack', target: 1 })
    expect(engine.actorOf(s)).toBe(1)
    const hp = s.players[1].hp
    s = respond(s, 1, 'act-dodge')
    expect(s.players[1].hp).toBe(hp)
    expect(s.pending).toHaveLength(0)
  })

  it('빗나감!를 안 내면 생명력 −1', () => {
    let s = play(base(), 0, 'act-shot', { target: 1 })
    const hp = s.players[1].hp
    s = respond(s, 1, null)
    expect(s.players[1].hp).toBe(hp - 1)
  })

  it('EX 쓸 수 있는 상태: 차례와 상관없이 준비·AP·조건으로 판단', () => {
    const s = scene(newGame(4, 1), { chars: { 1: 'serika', 2: 'wakamo' } })
    expect(engine.exUsableAsMain(s, 1)).toBe(true) // 반응 EX, AP 6
    expect(engine.exUsableAsMain(s, 2)).toBe(true) // 남의 차례여도 판단
    s.players[1].ap = 0
    expect(engine.exUsableAsMain(s, 1)).toBe(false)
    s.players[2].exReady = false
    expect(engine.exUsableAsMain(s, 2)).toBe(false)
  })

  it('도발: 페로로 인형이 있으면 다른 플레이어에게 쓴 뱅!의 대상을 나로 바꾸고, 인형을 빗나감!으로 쓸 수 있다', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: [] }, inPlay: { 3: ['bond-peroro'] } })
    let s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending.at(-1)).toMatchObject({ type: 'choice', kind: 'taunt', player: 3 })
    s = apply(s, { type: 'CHOOSE', player: 3, option: 'yes' })
    expect(s.pending.at(-1)).toMatchObject({ type: 'attack', target: 3 })
    const doll = s.players[3].inPlay.find((c) => copiesOf('bond-peroro').includes(c))
    s = apply(s, { type: 'RESPOND', player: 3, copyId: doll })
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s0.players[1].hp)
    expect(s.players[3].hp).toBe(s0.players[3].hp)
    expect(s.players[3].inPlay).not.toContain(doll)
  })

  it('호크아이 저격: 뱅! 1장을 더 버리면 피해량 2, 차례마다 1번', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-shot', 'act-shot'], 1: [] }, inPlay: { 0: ['wpn-sr'] } })
    let s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending.at(-1)).toMatchObject({ type: 'choice', kind: 'snipe', player: 0 })
    const extra = s.players[0].hand[0]
    s = apply(s, { type: 'CHOOSE', player: 0, option: extra })
    expect(s.discard).toContain(extra)
    expect(s.players[1].hp).toBe(s0.players[1].hp - 2)
    expect(s.turn.used.snipe).toBe(true)
  })

  it('와인레드 어드마이어 조준: 행동 카드 1장을 더 버리면 빗나감!이 2개 필요', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-heal'], 1: ['act-dodge', 'act-dodge'] }, inPlay: { 0: ['wpn-ar'] } })
    let s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending.at(-1)).toMatchObject({ type: 'choice', kind: 'aim' })
    s = apply(s, { type: 'CHOOSE', player: 0, option: s.players[0].hand[0] })
    s = respond(s, 1, 'act-dodge')
    expect(s.pending.at(-1)).toMatchObject({ type: 'attack', target: 1, remaining: 1 })
    s = respond(s, 1, 'act-dodge')
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s0.players[1].hp)
  })

  it('조준된 뱅!을 빗나감! 1장만으로는 막지 못한다', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-heal'], 1: ['act-dodge', 'act-heal'] }, inPlay: { 0: ['wpn-ar'] } })
    let s = play(s0, 0, 'act-shot', { target: 1 })
    s = apply(s, { type: 'CHOOSE', player: 0, option: s.players[0].hand[0] })
    s = respond(s, 1, 'act-dodge')
    if (s.pending.length) s = respond(s, 1, null)
    expect(s.players[1].hp).toBe(s0.players[1].hp - 1)
  })

  it('마이 네세시티: 내 뱅! 카드가 빗나가면 손패로 되돌린다 (차례마다 1번)', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-dodge'] }, inPlay: { 0: ['wpn-sg'] } })
    const shot = s0.players[0].hand[0]
    let s = play(s0, 0, 'act-shot', { target: 1 })
    s = respond(s, 1, 'act-dodge')
    expect(s.players[0].hand).toContain(shot)
    expect(s.discard).not.toContain(shot)
    expect(s.turn.used.recover).toBe(true)
  })

  it('낼 빗나감!가 없으면 바로 피해 (자동 처리)', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-heal'] } })
    const s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s0.players[1].hp - 1)
  })

  it('뱅!은 한 턴 1번, 트윈 드래곤(#볼캐닉)이 있으면 제한 없음', () => {
    let s = respond(play(base(), 0, 'act-shot', { target: 1 }), 1, null)
    expectRule(() => play(s, 0, 'act-shot', { target: 1 }), '차례마다 1장만')
    s = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-shot'], 1: [] }, inPlay: { 0: ['wpn-smg'] } })
    s = play(play(s, 0, 'act-shot', { target: 1 }), 0, 'act-shot', { target: 1 })
    expect(s.turn.shotsUsed).toBe(2)
  })

  it('빗나감!는 공격받을 때만 쓸 수 있다', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['act-dodge'] } })
    expectRule(() => play(s, 0, 'act-dodge'), '공격을 받았을 때만')
  })
})

describe('거리와 사거리', () => {
  // 5인: 0 기준 1·4 는 거리 1, 2·3 은 거리 2
  const five = (opts) => scene(newGame(5, 1), { hands: { 0: ['act-shot'] }, ...opts })

  it('맨손 사거리 1: 거리 2는 못 쏜다', () => {
    expectRule(() => play(five(), 0, 'act-shot', { target: 2 }), '사거리가 닿지 않습니다 \\(거리 2, 사거리 1\\)')
    expect(() => play(five(), 0, 'act-shot', { target: 4 })).not.toThrow()
  })

  it('권총(사거리 2)이면 거리 2도 쏜다', () => {
    expect(() => play(five({ inPlay: { 0: ['wpn-hg'] } }), 0, 'act-shot', { target: 2 })).not.toThrow()
  })

  it('야생마는 남이 볼 때 +1, 조준경은 내가 볼 때 −1', () => {
    expectRule(() => play(five({ inPlay: { 1: ['eq-bike'] } }), 0, 'act-shot', { target: 1 }), '거리 2')
    expect(() => play(five({ inPlay: { 0: ['eq-scope'], 1: ['eq-bike'] } }), 0, 'act-shot', { target: 1 })).not.toThrow()
  })

  it('탈락자는 거리 계산에서 빠진다', () => {
    expect(() => play(five({ alive: { 1: false } }), 0, 'act-shot', { target: 2 })).not.toThrow()
  })
})

describe('술통 (주사위 2개, 모두 짝수)', () => {
  const shot = (dice) =>
    scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-dodge'] }, inPlay: { 1: ['eq-shield'] }, dice })

  it('모두 짝수면 막는다 (덱은 그대로)', () => {
    const s0 = shot([4, 6])
    const s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s0.players[1].hp)
    expect(s.deck).toEqual(s0.deck)
    expect(s.log.at(-2)).toMatchObject({ t: 'check', dice: [4, 6], ok: true })
  })

  it('홀수가 하나라도 있으면 빗나감!으로 대응해야 한다', () => {
    expect(play(shot([4, 5]), 0, 'act-shot', { target: 1 }).pending).toHaveLength(1)
  })
})

describe('전체 공격', () => {
  it('기관총: 좌석 순서대로 빗나감! 대응, 뱅! 횟수에 포함 안 됨', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-volley', 'act-shot'], 1: ['act-dodge'], 2: ['act-dodge'], 3: ['act-heal'] } })
    const hp3 = s.players[3].hp
    s = play(s, 0, 'act-volley')
    expect(engine.actorOf(s)).toBe(1)
    s = respond(s, 1, 'act-dodge')
    expect(engine.actorOf(s)).toBe(2)
    s = respond(s, 2, null)
    expect(s.pending).toHaveLength(0) // 3 은 낼 빗나감!가 없어 자동 처리
    expect(s.players[3].hp).toBe(hp3 - 1)
    expect(s.turn.shotsUsed).toBe(0)
  })

  it('인디언!: 뱅!을 버려야 막는다 (빗나감!으로는 안 됨)', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-barrage'], 1: ['act-dodge', 'act-shot'], 2: [], 3: [] } })
    s = play(s, 0, 'act-barrage')
    expectRule(() => respond(s, 1, 'act-dodge'), '뱅!을 버려야')
    const hp1 = s.players[1].hp
    s = respond(s, 1, 'act-shot')
    expect(s.players[1].hp).toBe(hp1)
  })
})

describe('회복', () => {
  it('맥주 +1, 가득 차 있으면 못 쓴다', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-heal', 'act-heal'] }, hp: { 0: 2 } })
    s = play(s, 0, 'act-heal')
    expect(s.players[0].hp).toBe(3)
    const full = scene(newGame(4, 1), { hands: { 0: ['act-heal'] } })
    expectRule(() => play(full, 0, 'act-heal'), '가득')
  })

  it('2명 남으면 맥주는 효과 없음, 휴식 시간은 가능', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['act-heal', 'act-break'] }, hp: { 0: 1, 1: 1 }, alive: { 2: false, 3: false } })
    expectRule(() => play(s, 0, 'act-heal'), '2명이면 효과가 없습니다')
    const after = play(s, 0, 'act-break')
    expect(after.players[0].hp).toBe(2)
    expect(after.players[1].hp).toBe(2)
  })

  it('치명상이면 손패의 맥주로 자동으로 버틴다', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-heal'] }, hp: { 1: 1 } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[1]).toMatchObject({ alive: true, hp: 1 })
    expect(handIds(s, 1)).toEqual([])
  })
})

describe('대상 고르기', () => {
  it('나에게·모두에게 적용하는 카드는 대상 없이 한 가지로만 나온다', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['act-heal', 'act-supply', 'act-break', 'act-volley', 'eq-shield', 'act-shot', 'eq-detention'] }, hp: { 0: 2 } })
    const plays = engine.listActions(s).filter((a) => a.type === 'PLAY')
    const of = (id) => plays.filter((a) => a.copyId === copyIn(s, 0, id))
    for (const id of ['act-heal', 'act-supply', 'act-break', 'act-volley', 'eq-shield']) {
      expect(of(id).length, id).toBe(1)
      expect(of(id)[0].target, id).toBeUndefined()
    }
    expect(of('act-shot').every((a) => a.target != null)).toBe(true)
    expect(of('eq-detention').every((a) => a.target != null)).toBe(true)
    expectRule(() => play(s, 0, 'act-supply', { target: 1 }), '대상을 고르지 않는')
  })

  it('대상이 없는 EX에는 대상 후보가 없다', () => {
    for (const c of ['hifumi', 'nonomi', 'wakamo']) {
      const s = scene(newGame(4, 1), { chars: { 0: c } })
      const exs = engine.listActions(s).filter((a) => a.type === 'EX')
      expect(exs, c).toEqual([{ type: 'EX', player: 0 }])
      expectRule(() => apply(s, { type: 'EX', player: 0, target: 1 }), '대상을 고르지 않습니다')
    }
    // 대상이 있는 EX는 대상마다
    for (const c of ['mika', 'azusa']) {
      const k = scene(newGame(4, 1), { chars: { 0: c } })
      expect(engine.listActions(k).filter((a) => a.type === 'EX').every((a) => a.target != null), c).toBe(true)
    }
    const k = scene(newGame(4, 1), { chars: { 0: 'mika' } })
    expect(engine.listActions(k).filter((a) => a.type === 'EX').every((a) => a.target != null)).toBe(true)
  })
})

describe('강탈!·해킹', () => {
  it('강탈!: 거리 1 이내만, 앞에 놓인 카드 가져오기', () => {
    const s0 = scene(newGame(5, 1), { hands: { 0: ['act-steal'] }, inPlay: { 1: ['wpn-hg'], 2: ['eq-bike'] } })
    const shield = s0.players[1].inPlay[0]
    const s = play(s0, 0, 'act-steal', { target: 1, targetCard: shield })
    expect(handIds(s, 0)).toEqual(['wpn-hg'])
    expect(s.players[1].inPlay).toEqual([])
    expectRule(() => play(s0, 0, 'act-steal', { target: 2, targetCard: 'hand' }), '거리 1 이내')
  })

  it('강탈!: 손패에서 무작위 1장', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-steal'], 1: ['act-dodge', 'act-dodge'] } })
    const s = play(s0, 0, 'act-steal', { target: 1, targetCard: 'hand' })
    expect(handIds(s, 0)).toEqual(['act-dodge'])
    expect(s.players[1].hand).toHaveLength(1)
  })

  it('해킹: 거리 상관없이 버리게 한다', () => {
    const s0 = scene(newGame(5, 1), { hands: { 0: ['act-disarm'] }, inPlay: { 2: ['eq-bike'] } })
    const s = play(s0, 0, 'act-disarm', { target: 2, targetCard: s0.players[2].inPlay[0] })
    expect(s.players[2].inPlay).toEqual([])
    expect(s.discard.at(-1)).toBe(s0.players[2].inPlay[0])
  })

  it('대상 카드를 고르지 않으면 거부', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-disarm'] } })
    expectRule(() => play(s0, 0, 'act-disarm', { target: 1 }), '카드를 고르세요')
  })
})

describe('결투', () => {
  it('대상부터 번갈아 뱅!을 내고, 못 내는 쪽이 피해', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-duel', 'act-shot'], 2: ['act-shot', 'act-shot'] } })
    s = play(s, 0, 'act-duel', { target: 2 })
    expect(engine.actorOf(s)).toBe(2)
    s = respond(s, 2, 'act-shot')
    expect(engine.actorOf(s)).toBe(0)
    const hp0 = s.players[0].hp
    s = respond(s, 0, 'act-shot')
    s = respond(s, 2, 'act-shot')
    // 0 은 더 낼 뱅!이 없어 자동으로 짐
    expect(s.pending).toHaveLength(0)
    expect(s.players[0].hp).toBe(hp0 - 1)
  })
})

describe('잡화점', () => {
  it('인원수만큼 펼치고 사용자부터 1장씩, 마지막은 자동', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-store'] } })
    s = play(s, 0, 'act-store')
    const store = s.pending.at(-1)
    expect(store.revealed).toHaveLength(4)
    expect(store.order).toEqual([0, 1, 2, 3])
    const picks = [...store.revealed]
    s = apply(s, { type: 'RESPOND', player: 0, copyId: picks[0] })
    s = apply(s, { type: 'RESPOND', player: 1, copyId: picks[1] })
    s = apply(s, { type: 'RESPOND', player: 2, copyId: picks[2] })
    expect(s.pending).toHaveLength(0)
    expect(s.players[3].hand).toContain(picks[3])
  })
})

describe('감옥', () => {
  const jailed = (dice) => {
    let s = scene(newGame(4, 1), { hands: { 0: ['eq-detention'] }, roles: { 0: 'leader', 1: 'outlaw', 2: 'outlaw', 3: 'renegade' }, dice })
    s = play(s, 0, 'eq-detention', { target: 1 })
    return apply(s, { type: 'END_TURN', player: 0, discard: [] })
  }

  it('주사위 2개 합이 9 이상이면 풀려나 정상 진행', () => {
    const s = jailed([3, 6])
    expect(s.turn).toMatchObject({ player: 1, phase: 'start' })
    expect(inPlayIds(s, 1)).toEqual([])
  })

  it('합이 8 이하면 턴을 건너뛴다', () => {
    const s = jailed([4, 4])
    expect(s.turn).toMatchObject({ player: 2, phase: 'start' })
    expect(inPlayIds(s, 1)).toEqual([])
  })

  it('보안관에게는 놓을 수 없다', () => {
    const s = scene(newGame(4, 1), { hands: { 1: ['eq-detention'] }, roles: { 0: 'leader' }, turn: 1 })
    expectRule(() => play(s, 1, 'eq-detention', { target: 0 }), '놓을 수 없습니다')
  })
})

describe('다이너마이트', () => {
  const armed = (dice) => {
    let s = scene(newGame(4, 1), { hands: { 0: ['eq-bomb'] } })
    s = play(s, 0, 'eq-bomb')
    s = apply(s, { type: 'END_TURN', player: 0, discard: [] })
    // 한 바퀴 돌려 다시 0 의 턴으로
    for (let k = 0; k < 3; k++) {
      const i = s.turn.player
      s = scene(s, { hands: { [i]: [] }, turn: i, dice: k === 2 ? dice : undefined })
      s = apply(s, { type: 'END_TURN', player: i, discard: [] })
    }
    return s
  }

  it('주사위 3개 모두 홀수면 폭발: 생명력 −3', () => {
    const s = armed([1, 3, 5])
    const p = s.players[0]
    expect(p.maxHp - p.hp).toBe(3)
    expect(inPlayIds(s, 0)).not.toContain('eq-bomb')
  })

  it('짝수가 하나라도 있으면 왼쪽으로 넘어간다', () => {
    const s = armed([1, 3, 4])
    expect(inPlayIds(s, 0)).not.toContain('eq-bomb')
    expect(inPlayIds(s, 1)).toContain('eq-bomb')
  })
})

describe('빔!', () => {
  const five = (extra) => scene(newGame(5, 1), { chars: { 0: 'arisu', 1: 'shiroko', 2: 'iori', 3: 'yuuka', 4: 'hifumi' }, ...extra })

  it('빛의 검: 슈퍼노바 — 사정거리 1, 충전 없음, 버릴 수 없고 다른 무기로 바꿀 수 없다', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'arisu', 1: 'shiroko' }, inPlay: { 0: ['bond-supernova'] }, hands: { 0: ['act-shot', 'wpn-hg'], 1: ['act-dodge', 'act-disarm'] }, ap: { 0: 1 } })
    expect(rangeOf({ s, db }, 0)).toBe(1)
    expectRule(() => play(s, 0, 'wpn-hg'), '다른 무기')
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[0].ap).toBe(1)
    const ctx = { s, db }
    discardFromPlay(ctx, 0, s.players[0].inPlay[0])
    expect(inPlayIds(s, 0)).toContain('bond-supernova')
  })

  it('깨어나라, 슈퍼노바!: 장착하고 보호막 3, 장착 카드라 AP 1을 돌려받는다', () => {
    let s = five({ hands: { 0: [] }, ap: { 0: 4 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(inPlayIds(s, 0)).toContain('bond-supernova')
    expect(s.players[0].shield).toMatchObject({ amount: 3 })
    expect(s.players[0].ap).toBe(1)
  })
})

describe('마키와 소진', () => {
  const base = () =>
    scene(newGame(4, 1), {
      chars: { 0: 'maki', 1: 'shiroko', 2: 'iori', 3: 'yuuka' },
      hands: { 0: ['act-shot'], 1: [], 2: [], 3: [] },
      inPlay: { 1: ['eq-scope', 'bond-destroyer'], 3: ['eq-bike'] },
      ap: { 0: 3 },
    })
  const inPlayCopy = (s, i, cardId) => s.players[i].inPlay[inPlayIds(s, i).indexOf(cardId)]

  it('뱅! 카드가 명중하면 앞의 카드 1장(결속 카드 포함)을 골라 소진시킨다', () => {
    let s = play(base(), 0, 'act-shot', { target: 1 })
    const ask = s.pending.find((x) => x.kind === 'maki_flip')
    const peroro = inPlayCopy(s, 1, 'bond-destroyer')
    expect(ask.options.map((o) => o.id)).toContain(peroro)
    s = apply(s, { type: 'CHOOSE', player: 0, option: peroro })
    expect(s.players[1].flipped.map((x) => x.copyId)).toEqual([peroro])
  })

  it('EX 페인트볼 마킹: 피해 없는 뱅!, 명중한 플레이어마다 소진 선택 + 표식 상태. 소진된 라이딩은 거리 효과가 없다', () => {
    let s = apply(base(), { type: 'EX', player: 0 })
    expect(s.pending.at(-1)).toMatchObject({ kind: 'maki_flip', target: 1 })
    s = apply(s, { type: 'CHOOSE', player: 0, option: 'no' })
    expect(s.pending.at(-1)).toMatchObject({ kind: 'maki_flip', target: 3 })
    const ctx = { s, db }
    const far = distance(ctx, 0, 3)
    s = apply(s, { type: 'CHOOSE', player: 0, option: inPlayCopy(s, 3, 'eq-bike') })
    for (const i of [1, 2, 3]) {
      expect(s.players[i].hp).toBe(s.players[i].maxHp)
      expect(inPlayIds(s, i)).toContain('status-mark')
      // 표식은 차례가 끝나도 사라지지 않는다 (뱅!에 명중하면 버림)
      expect(s.players[i].timed.map((x) => x.copyId)).not.toContain(s.players[i].inPlay[inPlayIds(s, i).indexOf('status-mark')])
    }
    expect(distance({ s, db }, 0, 3)).toBe(far - 1)
  })

  it('표식: 표식이 있는 플레이어에게 쓴 뱅!은 빗나감!·엄폐로 회피할 수 없고, 명중하면 표식을 버린다', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'shiroko', 1: 'iori', 2: 'yuuka', 3: 'hifumi' }, hands: { 0: ['act-shot'], 1: ['act-dodge'] }, inPlay: { 1: ['status-mark', 'eq-shield'] }, dice: [2, 2] })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
    expect(handIds(s, 1)).toEqual(['act-dodge'])
    expect(inPlayIds(s, 1)).not.toContain('status-mark')
  })
})

describe('카즈사', () => {
  it('스위트・파이어: 생명력 1 회복 + 기관총 효과', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'kazusa', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }, hands: { 1: [], 2: [], 3: [] }, hp: { 0: 2 }, ap: { 0: 4 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(s.players[0].hp).toBe(3)
    expect(s.players[0].ap).toBe(1) // AP 4 − 4 + 슈거・하이 1
    for (const i of [1, 2, 3]) expect(s.players[i].hp).toBe(s.players[i].maxHp - 1)
  })
})

describe('대책위원회 전용 카드', () => {
  const ip = (s, i, cardId) => s.players[i].inPlay[inPlayIds(s, i).indexOf(cardId)]
  const quiet = { 1: 'shiroko', 2: 'iori', 3: 'yuuka' }

  it('노노미 EX: 기관총 효과 + 리틀 머신건 V를 앞에 놓고, 다음 차례에 버려서 기관총', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'nonomi', ...quiet }, hands: { 0: [], 1: [], 2: [], 3: [] }, ap: { 0: 5 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(inPlayIds(s, 0)).toContain('bond-nonomi-mg')
    for (const i of [1, 2, 3]) expect(s.players[i].hp).toBe(s.players[i].maxHp - 1)
    let t = scene(newGame(4, 1), { chars: { 0: 'nonomi', ...quiet }, hands: { 0: [], 1: [], 2: [], 3: [] }, inPlay: { 0: ['bond-nonomi-mg'] } })
    t = apply(t, { type: 'PLAY', player: 0, copyId: ip(t, 0, 'bond-nonomi-mg') })
    expect(inPlayIds(t, 0)).not.toContain('bond-nonomi-mg')
    for (const i of [1, 2, 3]) expect(t.players[i].hp).toBe(t.players[i].maxHp - 1)
  })

  it('노노미 골드 카드: 카드 뽑기 단계에 3장', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'nonomi', ...quiet }, hands: { 0: [] } })
    s.turn.phase = 'draw'
    s.turn.drawn = false
    s = apply(s, { type: 'DRAW', player: 0 })
    expect(s.players[0].hand).toHaveLength(3)
  })

  it('세리카 대책위원회의 회계: 뽑기 단계가 끝나면 1장 더, 차례 끝에 1장 버림 (손패 정리 뒤)', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'serika', ...quiet }, hands: { 0: [] } })
    s.turn.phase = 'draw'
    s.turn.drawn = false
    s = apply(s, { type: 'DRAW', player: 0 })
    expect(s.players[0].hand).toHaveLength(2)
    s = apply(s, { type: 'ADVANCE', player: 0 })
    expect(s.players[0].hand).toHaveLength(3)
    expectRule(() => apply(s, { type: 'END_TURN', player: 0, discard: [] }), '대책위원회의 회계')
    s = apply(s, { type: 'END_TURN', player: 0, discard: [s.players[0].hand[0]] })
    expect(s.players[0].hand).toHaveLength(2)
    // 손패가 생명력보다 많으면: 넘친 만큼 + 1장
    let t = scene(newGame(4, 1), { chars: { 0: 'serika', ...quiet }, hands: { 0: ['act-shot', 'act-shot', 'act-shot'] }, hp: { 0: 2 } })
    expect(engine.endDiscards(t, 0)).toBe(2)
    // 손패가 없으면 버리지 않음
    t = scene(newGame(4, 1), { chars: { 0: 'serika', ...quiet }, hands: { 0: [] } })
    expect(engine.endDiscards(t, 0)).toBe(0)
  })

  it('세리카 EX 아르바이트!: 알바비를 놓고, 버려서 3장', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'serika', ...quiet }, hands: { 0: [] }, ap: { 0: 3 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(inPlayIds(s, 0)).toContain('bond-serika-pay')
    let t = scene(newGame(4, 1), { chars: { 0: 'serika', ...quiet }, hands: { 0: [] }, inPlay: { 0: ['bond-serika-pay'] } })
    t = apply(t, { type: 'PLAY', player: 0, copyId: ip(t, 0, 'bond-serika-pay') })
    expect(t.players[0].hand).toHaveLength(3)
  })

  it('호시노는 방탄 방패를 장착하고 시작한다', () => {
    let found = false
    for (let seed = 1; seed < 80 && !found; seed++) {
      const s = newGame(4, seed)
      for (const p of s.players)
        if (db.cardsById.get(db.copiesById.get(p.character).card).id === 'char-hoshino') {
          expect(inPlayIds(s, p.index)).toContain('bond-hoshino-shield')
          found = true
        }
    }
    expect(found).toBe(true)
  })

  it('호시노 EX 전술 진압: 최대 2명에게 해킹 효과 + 혼란 (피해 없음)', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'hoshino', ...quiet }, hands: { 1: ['act-shot'], 3: ['act-shot', 'act-dodge'] }, inPlay: { 1: [], 3: ['wpn-sr'] }, ap: { 0: 4 } })
    s = apply(s, { type: 'EX', player: 0, target: 1 })
    expect(s.players[1].hp).toBe(s.players[1].maxHp)
    expect(s.players[1].hand).toHaveLength(0) // 고를 것이 손패뿐이면 바로 버림
    expect(inPlayIds(s, 1)).toContain('status-confusion')
    expect(s.pending.at(-1)).toMatchObject({ kind: 'hoshino_second' })
    s = apply(s, { type: 'CHOOSE', player: 0, option: '3' })
    expect(inPlayIds(s, 3)).toContain('status-confusion')
    const ask = s.pending.at(-1)
    expect(ask).toMatchObject({ kind: 'hoshino_discard', target: 3 })
    s = apply(s, { type: 'CHOOSE', player: 0, option: ip(s, 3, 'wpn-sr') })
    expect(inPlayIds(s, 3)).not.toContain('wpn-sr')
    expect(s.players[3].hand).toHaveLength(2)
    expect(s.players[3].hp).toBe(s.players[3].maxHp)
  })

  it('결속 카드는 빼앗거나 버리게 할 수 없다', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['act-disarm'] }, inPlay: { 1: ['bond-hoshino-shield'] } })
    expectRule(() => play(s, 0, 'act-disarm', { target: 1, targetCard: ip(s, 1, 'bond-hoshino-shield') }), '결속 카드')
  })
})

describe('히나', () => {
  it('전용 무기 장착: 장착하고 사정거리 안 모두에게 뱅! 1번 (동시 공격)', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'hina', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }, hands: { 0: [], 1: [], 2: [], 3: [] }, ap: { 0: 5 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(inPlayIds(s, 0)).toContain('bond-destroyer')
    for (const i of [1, 2, 3]) expect(s.players[i].hp).toBe(s.players[i].maxHp - 1)
    expect(s.turn.shotsUsed).toBe(0)
  })
})

describe('히나 재장전', () => {
  it('AP를 모두 쓰고(X, 최소 3) X장 뽑는다. 이번 차례에는 손패 제한이 없다', () => {
    const base = (ap) =>
      scene(newGame(4, 1), {
        chars: { 0: 'hina', 1: 'shiroko', 2: 'iori', 3: 'yuuka' },
        hands: { 0: ['act-shot'], 1: [], 2: [], 3: [] },
        inPlay: { 0: ['bond-destroyer'] },
        ap: { 0: ap },
      })
    let s = apply(base(5), { type: 'EX', player: 0 })
    expect(s.players[0].ap).toBe(0)
    expect(s.players[0].hand).toHaveLength(6)
    expect(s.players[1].hp).toBe(s.players[1].maxHp)
    expect(s.turn.noHandLimit).toBe(true)
    expect(engine.endDiscards(s, 0)).toBe(0)
    expectRule(() => apply(base(2), { type: 'EX', player: 0 }), 'AP')
  })
})

describe('행동과 EX 중 하나만', () => {
  const base = () => scene(newGame(4, 1), { chars: { 0: 'serika', 1: 'shiroko' }, hands: { 0: ['act-shot', 'act-shot'], 1: [] }, ap: { 0: 3 } })

  it('EX 스킬을 쓴 차례에는 카드를 쓸 수 없다', () => {
    const s = apply(base(), { type: 'EX', player: 0 })
    expectRule(() => play(s, 0, 'act-shot', { target: 1 }), 'EX 스킬을 써서')
  })

  it('카드를 쓴 차례에는 EX 스킬을 쓸 수 없다', () => {
    const s = play(base(), 0, 'act-shot', { target: 1 })
    expectRule(() => apply(s, { type: 'EX', player: 0 }), '카드·능력을 써서')
  })
})

describe('미카', () => {
  const chars = { 0: 'mika', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }
  it('키리에 엘레이손: 대상 생명력만큼 주사위, 6이 있으면 피해 2, 없으면 1의 뱅! (빗나감!으로 피함)', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 2: [] }, hp: { 2: 4 }, dice: [6, 1, 1, 1] })
    s = apply(s, { type: 'EX', player: 0, target: 2 })
    expect(s.players[2].hp).toBe(2)
    let t = scene(newGame(4, 1), { chars, hands: { 0: [], 2: ['act-dodge'] }, hp: { 2: 4 }, dice: [6, 1, 1, 1] })
    t = apply(t, { type: 'EX', player: 0, target: 2 })
    t = respond(t, 2, 'act-dodge')
    expect(t.players[2].hp).toBe(4)
    let v = scene(newGame(4, 1), { chars, hands: { 0: [], 2: [] }, hp: { 2: 4 }, dice: [6, 6, 1, 1] })
    v = apply(v, { type: 'EX', player: 0, target: 2 })
    expect(v.players[2].hp).toBe(2)
    let u = scene(newGame(4, 1), { chars, hands: { 0: [], 2: [] }, hp: { 2: 4 }, dice: [1, 2, 3, 4] })
    u = apply(u, { type: 'EX', player: 0, target: 2 })
    expect(u.players[2].hp).toBe(3)
  })

  it('키리에 엘레이손: 나는 다음 차례가 시작할 때까지 무적', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 2: [] }, hp: { 2: 4 }, dice: [1, 2, 3, 4] })
    s = apply(s, { type: 'EX', player: 0, target: 2 })
    expect(s.players[0].exInvincible).toBe(true)
    const hp = s.players[0].hp
    s = scene(s, { turn: 1, hands: { 1: ['act-shot'], 0: [] } })
    s = play(s, 1, 'act-shot', { target: 0 })
    expect(s.players[0].hp).toBe(hp)
    s = scene(s, { turn: 3, hands: { 3: [] } })
    s = apply(s, { type: 'END_TURN', player: 3, discard: [] })
    expect(s.turn.player).toBe(0)
    expect(s.players[0].exInvincible).toBe(false)
  })
})

describe('아리스', () => {
  const five = (extra) => scene(newGame(5, 1), { chars: { 0: 'arisu', 1: 'shiroko', 2: 'iori', 3: 'yuuka', 4: 'hifumi' }, ...extra })

  it('세상의 규칙을 깨겠습니다!: 내 앞에 장착 카드가 놓일 때마다 AP 1', () => {
    let s = five({ hands: { 0: ['eq-scope', 'eq-bike'] }, ap: { 0: 0 } })
    s = play(s, 0, 'eq-scope')
    s = play(s, 0, 'eq-bike')
    expect(s.players[0].ap).toBe(2)
  })

  it('빛이여!: AP를 1씩 내며 효과를 고른다. 사정거리 밖이면 ⑥이 먼저 붙는다', () => {
    let s = five({ inPlay: { 0: ['bond-supernova'] }, hands: { 0: [], 2: ['act-dodge', 'act-shot'] }, ap: { 0: 3 } })
    const hp = s.players[2].hp
    s = apply(s, { type: 'EX', player: 0, target: 2 })
    expect(s.players[0].ap).toBe(2)
    expect(s.pending.at(-1)).toMatchObject({ kind: 'arisu_beam', picked: ['range'] })
    s = choose(s, 0, 'damage')
    s = choose(s, 0, 'nododge')
    // AP를 다 써서 바로 쏜다: 빗나감!을 쓸 수 없고, ④를 붙이지 않아 손패는 그대로
    expect(s.players[0].ap).toBe(0)
    expect(s.players[2].hp).toBe(hp - 1)
    expect(s.players[2].hand).toHaveLength(2)
  })

  it('빛이여!: 피해 없이 ④·⑤만 붙여 쏠 수 있다 (빔!은 뱅! 취급이라 빗나감!으로 막을 수 있음)', () => {
    let s = five({ inPlay: { 0: ['bond-supernova'] }, hands: { 0: [], 1: ['act-heal'] }, ap: { 0: 3, 1: 2 } })
    s = apply(s, { type: 'EX', player: 0, target: 1 })
    s = choose(s, 0, 'drain')
    s = choose(s, 0, 'discard')
    s = choose(s, 0, 'fire')
    expect(s.players[1]).toMatchObject({ ap: 1, hp: s.players[1].maxHp })
    expect(s.players[1].hand).toHaveLength(0)
    expect(s.players[0].ap).toBe(2)
    let t = five({ inPlay: { 0: ['bond-supernova'] }, hands: { 0: [], 1: ['act-dodge'] }, ap: { 0: 1 } })
    t = apply(t, { type: 'EX', player: 0, target: 1 })
    t = choose(t, 0, 'damage')
    expect(t.pending.at(-1)).toMatchObject({ type: 'attack', need: 'dodge', beam: true })
  })
})

describe('아즈사', () => {
  const chars = { 0: 'azusa', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }
  it('모든 것은 헛되도다: 내 차례에는 다른 플레이어의 장착 카드가 없는 것처럼 (라이딩 무시)', () => {
    const s = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: [] }, inPlay: { 1: ['eq-bike'] } })
    const hp = s.players[1].hp
    const t = play(s, 0, 'act-shot', { target: 1 })
    expect(t.players[1].hp).toBe(hp - 1)
    // 다른 캐릭터면 라이딩 때문에 거리 2
    const u = scene(newGame(4, 1), { chars: { ...chars, 0: 'shiroko', 1: 'iori', 2: 'yuuka', 3: 'hifumi' }, hands: { 0: ['act-shot'], 1: [] }, inPlay: { 1: ['eq-bike'] } })
    expectRule(() => play(u, 0, 'act-shot', { target: 1 }), '거리 2')
  })

  it('죽음을 선사하마: AP 5, 사정거리 안 1명에게 피해 3의 뱅!', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 1: [] }, ap: { 0: 5 } })
    const hp = s.players[1].hp
    s = apply(s, { type: 'EX', player: 0, target: 1 })
    expect(s.players[0].ap).toBe(0)
    expect(s.players[1].hp).toBe(hp - 3)
    expect(db.cardsById.get('char-azusa').hp).toBe(3)
  })
})

describe('와카모', () => {
  const chars = { 0: 'wakamo', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }
  const hw = (s, i) => s.players[i].hand.filter((c) => db.copiesById.get(c).card === 'status-hongwha')
  it('홍화점복: 다른 모든 플레이어의 손패에 홍화 1장씩 (장수 제한 없음)', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 1: [], 2: [], 3: [] }, ap: { 0: 5 } })
    s = apply(s, { type: 'EX', player: 0 })
    for (const j of [1, 2, 3]) expect(hw(s, j)).toHaveLength(1)
    expect(hw(s, 0)).toHaveLength(0)
    s.players[0].exReady = true
    s.players[0].ap = 5
    s.turn.used = {}
    s = apply(s, { type: 'EX', player: 0 })
    expect(hw(s, 2)).toHaveLength(2)
    expect(allPileCards(s)).toHaveLength(deck.bonds.length)
  })

  it('홍화: 자기 차례에 사용하면 피해 1', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 1: [], 2: [], 3: [] }, ap: { 0: 5 } })
    s = apply(s, { type: 'EX', player: 0 })
    s = scene(s, { turn: 1 })
    const hp1 = s.players[1].hp
    s = apply(s, { type: 'PLAY', player: 1, copyId: hw(s, 1)[0] })
    expect(s.players[1].hp).toBe(hp1 - 1)
    expect(hw(s, 1)).toHaveLength(0)
  })

  it('홍화: 손패 제한으로 버리면 피해 1', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 1: [], 2: ['act-shot', 'act-shot'], 3: [] }, hp: { 2: 2 }, ap: { 0: 5 } })
    s = apply(s, { type: 'EX', player: 0 })
    s = scene(s, { turn: 2 })
    const h = hw(s, 2)[0]
    s = apply(s, { type: 'END_TURN', player: 2, discard: [h] })
    expect(s.players[2].hp).toBe(1)
    expect(s.bondPile).toContain(h)
  })

  it('홍화: 강탈로 가져가면 피해 없이 가져간 플레이어의 손패로', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 0: [], 1: ['act-steal'], 2: [], 3: [] }, ap: { 0: 5 } })
    s = apply(s, { type: 'EX', player: 0 })
    s = scene(s, { turn: 1 })
    const h = hw(s, 2)[0]
    const hp = s.players[2].hp
    s.players[2].hand = [h]
    s = play(s, 1, 'act-steal', { target: 2, targetCard: 'hand' })
    expect(s.players[2].hp).toBe(hp)
    expect(s.players[1].hand).toContain(h)
    s = apply(s, { type: 'PLAY', player: 1, copyId: h })
    expect(s.players[2].hp).toBe(hp)
  })

  it('칠수인의 탈옥: 감옥 판정 없이 언제나 탈출', () => {
    let s = scene(newGame(4, 1), { chars: { 1: 'wakamo' }, inPlay: { 1: ['eq-detention'] }, hands: { 0: [] }, dice: [1, 1, 1, 1] })
    s = apply(s, { type: 'END_TURN', player: 0, discard: [] })
    expect(s.turn.player).toBe(1)
    expect(inPlayIds(s, 1)).not.toContain('eq-detention')
  })
})

describe('히후미', () => {
  it('페로로 님이 지켜 줘요: 페로로 인형 1장을 놓고 시작한다', () => {
    let found = false
    for (let seed = 1; seed < 120 && !found; seed++) {
      const s = newGame(4, seed)
      for (const p of s.players)
        if (db.cardsById.get(db.copiesById.get(p.character).card).id === 'char-hifumi') {
          expect(inPlayIds(s, p.index).filter((x) => x === 'bond-peroro')).toHaveLength(1)
          found = true
        }
    }
    expect(found).toBe(true)
  })

  it('페로로 님이 지켜 줘요: 앞에 인형이 없으면 다른 플레이어가 나를 볼 때 거리 +1', () => {
    const chars = { 0: 'shiroko', 1: 'hifumi', 2: 'iori', 3: 'yuuka' }
    const none = scene(newGame(4, 1), { chars, inPlay: { 1: [] } })
    expect(distance({ s: none, db }, 0, 1)).toBe(2)
    const doll = scene(newGame(4, 1), { chars, inPlay: { 1: ['bond-peroro'] } })
    expect(distance({ s: doll, db }, 0, 1)).toBe(1)
  })
})

describe('카요코·아루', () => {
  it('무서운 얼굴: 카요코에게 뱅!을 쓰면 공포. 공포는 뱅! 카드만 막는다', () => {
    const chars = { 0: 'shiroko', 1: 'kayoko', 2: 'iori', 3: 'yuuka' }
    let s = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: [] } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(inPlayIds(s, 0)).toContain('status-fear')
    const t = scene(s, { hands: { 0: ['act-shot'] } })
    expectRule(() => play(t, 0, 'act-shot', { target: 1 }), '공포')
    // EX 스킬은 쓸 수 있다
    const u = scene(newGame(4, 1), { chars: { 0: 'kayoko', 1: 'aru', 2: 'iori', 3: 'yuuka' }, inPlay: { 0: ['status-fear'] }, hands: { 1: [] } })
    const hp = u.players[1].hp
    const v = apply(u, { type: 'EX', player: 0, target: 1 })
    expect(v.players[1].hp).toBe(hp - 1)
    expect(inPlayIds(v, 1)).toContain('status-fear')
    expect(v.log.some((e) => e.text?.includes('패닉 브링어') || JSON.stringify(e).includes('패닉 브링어'))).toBe(true)
  })

  it('패닉 브링어: 이미 공포 상태면 공포를 없애고 피해 2', () => {
    const u = scene(newGame(4, 1), { chars: { 0: 'kayoko', 1: 'aru', 2: 'iori', 3: 'yuuka' }, inPlay: { 1: ['status-fear'] }, hands: { 1: [] } })
    u.players[0].ap = 6
    const hp = u.players[1].hp
    const v = apply(u, { type: 'EX', player: 0, target: 1 })
    expect(v.players[1].hp).toBe(hp - 2)
    expect(inPlayIds(v, 1)).not.toContain('status-fear')
  })

  it('아웃로 스타일: 무기 사정거리만큼 주사위 — 6이 1보다 많으면 피해 2, 1이 많으면 회피 판정 전에 빗나감', () => {
    const chars = { 0: 'aru', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }
    let s = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: [] }, dice: [6] })
    const hp = s.players[1].hp
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[1].hp).toBe(hp - 2)
    // 사정거리 3 무기: 주사위 3개, 1이 6보다 많으면 빗나감 (빗나감!을 낼 필요 없음)
    let t = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: ['act-dodge'] }, inPlay: { 0: ['wpn-sg'] }, dice: [1, 6, 1] })
    t = play(t, 0, 'act-shot', { target: 1 })
    expect(t.pending.filter((x) => x.type === 'attack')).toHaveLength(0)
    expect(t.players[1].hand).toHaveLength(1)
    expect(t.players[1].hp).toBe(hp)
    // 같으면 그대로
    let u = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: [] }, inPlay: { 0: ['wpn-sg'] }, dice: [1, 6, 3] })
    u = play(u, 0, 'act-shot', { target: 1 })
    expect(u.players[1].hp).toBe(hp - 1)
  })

  it('하드보일드 샷: 명중하면 대상의 양옆 중 1명(아루 제외)을 골라 피해 1', () => {
    let s = scene(newGame(5, 1), { chars: { 0: 'aru', 1: 'shiroko', 2: 'iori', 3: 'yuuka', 4: 'hifumi' }, hands: { 0: [], 1: [] }, inPlay: { 4: [] }, ap: { 0: 3 } })
    // 대상 1의 양옆은 0(아루)과 2 → 2에게 바로 피해
    s = apply(s, { type: 'EX', player: 0, target: 1 })
    expect(s.players[1].hp).toBe(s.players[1].maxHp - 1)
    expect(s.players[2].hp).toBe(s.players[2].maxHp - 1)
    let t = scene(newGame(5, 1), { chars: { 0: 'aru', 1: 'shiroko', 2: 'iori', 3: 'yuuka', 4: 'hifumi' }, hands: { 0: [], 2: [] }, inPlay: { 0: ['wpn-sg'], 4: [] }, ap: { 0: 3 } })
    t = apply(t, { type: 'EX', player: 0, target: 2 })
    expect(t.pending.at(-1)).toMatchObject({ kind: 'aru_side' })
    t = apply(t, { type: 'CHOOSE', player: 0, option: '3' })
    expect(t.players[3].hp).toBe(t.players[3].maxHp - 1)
    expect(t.players[1].hp).toBe(t.players[1].maxHp)
  })
})

describe('네루', () => {
  const chars = { 0: 'neru', 1: 'shiroko', 2: 'iori', 3: 'yuuka' }
  it('분노: 뱅! 카드를 쓴 뒤 덱 위 분노 수만큼 보고 뱅! 1장을 가져온다', () => {
    const [shot2] = copiesOf('act-shot').slice(-1)
    const [d1, d2] = copiesOf('act-dodge').slice(-2)
    let s = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: [] }, top: [d1, shot2, d2] })
    s.players[0].fury = 3
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[0].hand).toContain(shot2)
    expect(s.deck.slice(-2).sort()).toEqual([d1, d2].sort())
  })

  it('분노: 피해를 주는 효과의 대상이 되면 분노 +1 (빗나가도, 기관총 포함). 해킹은 제외', () => {
    const c = { 0: 'shiroko', 1: 'neru', 2: 'iori', 3: 'yuuka' }
    let s = scene(newGame(4, 1), { chars: c, hands: { 0: ['act-disarm'], 1: ['act-dodge'] } })
    s = play(s, 0, 'act-disarm', { target: 1, targetCard: 'hand' })
    expect(s.players[1].fury ?? 0).toBe(0)
    let t = scene(newGame(4, 1), { chars: c, hands: { 0: ['act-volley'], 1: [], 2: [], 3: [] } })
    t = play(t, 0, 'act-volley')
    expect(t.players[1].fury).toBe(1)
    let u = scene(newGame(4, 1), { chars: c, hands: { 0: ['act-shot'], 1: ['act-dodge'] } })
    u = play(u, 0, 'act-shot', { target: 1 })
    u = respond(u, 1, 'act-dodge')
    expect(u.players[1].fury).toBe(1)
  })

  it('뭐야? 죽고 싶냐?: AP 4, 분노 수만큼 뱅! — 매번 주사위가 짝수가 아니면 빗나감, 분노는 남는다', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 1: [] }, ap: { 0: 4 }, dice: [2, 3, 4] })
    s.players[0].fury = 3
    const hp = s.players[1].hp
    s = apply(s, { type: 'EX', player: 0, target: 1 })
    expect(s.players[0].ap).toBe(0)
    expect(s.players[0].fury).toBe(3)
    expect(s.players[1].hp).toBe(hp - 2)
    const t = scene(newGame(4, 1), { chars, hands: { 1: [] }, ap: { 0: 4 } })
    expectRule(() => apply(t, { type: 'EX', player: 0, target: 1 }), '분노')
  })

  it('뭐야? 죽고 싶냐?: 그 플레이어를 쓰러뜨리면 분노를 모두 없앤다', () => {
    let s = scene(newGame(4, 1), { chars, hands: { 1: [] }, hp: { 1: 1 }, ap: { 0: 4 }, dice: [2, 2, 2] })
    s.players[0].fury = 3
    s = apply(s, { type: 'EX', player: 0, target: 1 })
    expect(s.players[1].alive).toBe(false)
    expect(s.players[0].fury).toBe(0)
  })
})

describe('아스나', () => {
  const JAIL = { dice: 2, match: { sumAtLeast: 9 } }
  it('직감: 내 차례 EX — 행운이 3장이 될 때까지 놓고, 짝수면 2장 뽑고, 이번 차례에는 손패 제한이 없다', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'asuna' }, hands: { 0: [] }, ap: { 0: 3 }, dice: [4] })
    s = apply(s, { type: 'EX', player: 0 })
    // 3장을 놓고, 주사위를 굴리기 전에 행운 반응으로 가져오려 해도 더미가 비어 3장 그대로 (짝수라 다시 굴리지 않음)
    expect(inPlayIds(s, 0).filter((x) => x === 'bond-luck')).toHaveLength(3)
    expect(s.players[0].hand).toHaveLength(2)
    expect(s.turn.noHandLimit).toBe(true)
  })

  it('행운: 주사위를 굴리기 전에 행운 1장, 바라지 않는 결과면 버리고 다시 굴린다 (있는 만큼)', () => {
    const s = scene(newGame(4, 1), { chars: { 0: 'asuna' }, dice: [5, 5] })
    expect(runCheck({ s, db }, 0, JAIL, '감옥')).toBe(true)
    expect(inPlayIds(s, 0).filter((x) => x === 'bond-luck')).toHaveLength(1)
    // 두 번째 판정(혼란): 행운 2장 → 두 번 실패해도 두 번 다시 굴려 성공
    const t = scene(s, { dice: [1, 1, 2] })
    expect(runCheck({ s: t, db }, 0, { dice: 1, match: { allOf: [2, 4, 6] } }, '혼란')).toBe(true)
    expect(inPlayIds(t, 0).filter((x) => x === 'bond-luck')).toHaveLength(0)
  })

  it('행운: 폭탄은 터지지 않기를 바란다', () => {
    const s = scene(newGame(4, 1), { chars: { 0: 'asuna' }, dice: [1, 3, 5, 2, 2, 2] })
    const ok = runCheck({ s, db }, 0, { dice: 3, match: { allOf: [1, 3, 5] } }, '폭탄', { want: false })
    expect(ok).toBe(false)
  })

  it('다른 캐릭터는 행운을 얻지 않는다', () => {
    const s = scene(newGame(4, 1), { chars: { 0: 'shiroko' }, dice: [1, 1] })
    expect(runCheck({ s, db }, 0, JAIL, '감옥')).toBe(false)
    expect(inPlayIds(s, 0)).not.toContain('bond-luck')
  })
})

describe('유우카·나츠·시로코 EX', () => {
  const quiet = { 1: 'shiroko', 2: 'iori', 3: 'hifumi' }
  it('Q.E.D: 덱 위 3장 중 원하는 만큼 가져오고, 가져오지 않은 수만큼 보호막, 나머지는 고른 순서로 덱 위에', () => {
    const [a, b, c] = copiesOf('act-dodge').slice(-3)
    let s = scene(newGame(4, 1), { chars: { 0: 'yuuka', ...quiet }, hands: { 0: [] }, top: [a, b, c], ap: { 0: 3 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(s.pending.at(-1)).toMatchObject({ kind: 'yuuka_qed', phase: 'take' })
    s = apply(s, { type: 'CHOOSE', player: 0, option: a })
    s = apply(s, { type: 'CHOOSE', player: 0, option: 'done' })
    expect(s.players[0].hand).toEqual([a])
    expect(s.players[0].shield.amount).toBe(2)
    expect(s.pending.at(-1)).toMatchObject({ kind: 'yuuka_qed', phase: 'order' })
    s = apply(s, { type: 'CHOOSE', player: 0, option: b })
    expect(s.deck.at(-1)).toBe(b)
    expect(s.deck.at(-2)).toBe(c)
    expect(s.pending.filter((x) => x.kind === 'yuuka_qed')).toHaveLength(0)
  })

  it('이럴 땐 이게 최고지: 정화하고 생명력 1 회복', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'natsu', ...quiet }, inPlay: { 2: ['status-confusion'] }, hp: { 2: 2 }, ap: { 0: 3 } })
    const st = s.players[2].inPlay[inPlayIds(s, 2).indexOf('status-confusion')]
    s = apply(s, { type: 'EX', player: 0, target: 2, targetCard: st })
    expect(inPlayIds(s, 2)).not.toContain('status-confusion')
    expect(s.players[2].hp).toBe(3)
  })

  it('디저트 타임: 생명력이 0이 되면 카드 2장을 버리고 1 회복해 버틴다. 회복해도 0 이하면 쓰러진다', () => {
    const chars = { 0: 'shiroko', 1: 'natsu', 2: 'iori', 3: 'hifumi' }
    let s = scene(newGame(4, 1), { chars, hands: { 0: ['act-shot'], 1: ['act-volley', 'act-store'] }, hp: { 1: 1 } })
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[1].alive).toBe(true)
    expect(s.players[1].hp).toBe(1)
    let t = scene(newGame(4, 1), { chars, hands: { 1: ['act-volley', 'act-store'] }, hp: { 1: 1 } })
    damage({ s: t, db }, 1, 2, 0)
    expect(t.players[1].alive).toBe(false)
  })

  it('드론 소환: 공격 드론 2장', () => {
    let s = scene(newGame(4, 1), { chars: { 0: 'shiroko', 1: 'iori', 2: 'yuuka', 3: 'hifumi' }, ap: { 0: 3 } })
    s = apply(s, { type: 'EX', player: 0 })
    expect(inPlayIds(s, 0).filter((x) => x === 'bond-drone-attack')).toHaveLength(2)
  })
})

describe('탈락과 승리', () => {
  const roles = { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'renegade' }

  it('무법자를 처치하면 카드 3장 보상', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: [] }, hp: { 1: 1 }, roles })
    const before = s.players[0].hand.length
    s = play(s, 0, 'act-shot', { target: 1 })
    expect(s.players[1].alive).toBe(false)
    expect(s.players[1].roleRevealed).toBe(true)
    expect(s.players[0].hand.length).toBe(before - 1 + 3)
  })

  it('보안관이 부관를 처치하면 모든 카드를 버린다', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-shot', 'act-dodge'], 3: [] }, inPlay: { 0: ['wpn-sr'] }, hp: { 2: 1 }, roles })
    s = scene(s, { hands: { 2: [] }, turn: 0 })
    s = play(s, 0, 'act-shot', { target: 2 })
    expect(s.players[0].hand).toEqual([])
    expect(s.players[0].inPlay).toEqual([])
  })

  it('보안관이 탈락하면 무법자 승리', () => {
    let s = scene(newGame(4, 1), { hands: { 1: ['act-shot'], 0: [] }, hp: { 0: 1 }, roles, turn: 1 })
    s = play(s, 1, 'act-shot', { target: 0 })
    expect(s.winner).toMatchObject({ team: 'outlaw', players: [1] })
    expectRule(() => apply(s, { type: 'END_TURN', player: 1 }), '이미 끝났습니다')
  })

  it('무법자·배신자가 모두 탈락하면 보안관 팀 승리', () => {
    let s = scene(newGame(4, 1), { hands: { 0: ['act-volley'], 1: [], 3: [], 2: ['act-dodge'] }, hp: { 1: 1, 3: 1 }, roles })
    s = play(s, 0, 'act-volley')
    s = respond(s, 2, 'act-dodge')
    expect(s.winner).toMatchObject({ team: 'leader', players: [0, 2] })
  })

  it('배신자가 마지막에 혼자 남으면 배신자 승리', () => {
    let s = scene(newGame(4, 1), { hands: { 3: ['act-shot'], 0: [] }, hp: { 0: 1 }, roles, turn: 3, alive: { 1: false, 2: false } })
    s = play(s, 3, 'act-shot', { target: 0 })
    expect(s.winner).toMatchObject({ team: 'renegade' })
  })

  it('자기 턴에 탈락하면 다음 사람 턴으로', () => {
    let s = scene(newGame(4, 1), { hands: { 1: ['act-duel'], 2: ['act-shot'] }, hp: { 1: 1 }, roles: { 0: 'leader', 1: 'outlaw', 2: 'outlaw', 3: 'renegade' }, turn: 1 })
    s = play(s, 1, 'act-duel', { target: 2 })
    s = respond(s, 2, 'act-shot')
    expect(s.players[1].alive).toBe(false)
    expect(s.turn).toMatchObject({ player: 2, phase: 'start' })
  })
})

describe('플레이어별 보기', () => {
  it('다른 사람 손패와 숨은 역할은 가린다', () => {
    const s = newGame(5, 9)
    const v = engine.viewFor(s, 0)
    expect(v.rng).toBeUndefined()
    expect(v.deck).toBeUndefined()
    expect(v.deckCount).toBe(s.deck.length)
    expect(v.players[0].hand).toEqual(s.players[0].hand)
    for (const p of v.players.slice(1)) {
      expect(p.hand).toBeNull()
      expect(p.handCount).toBe(s.players[p.index].hand.length)
      if (!p.roleRevealed) expect(p.role).toBeNull()
    }
  })
})

describe('무작위 대량 시뮬레이션', () => {
  /** 가능한 행동 중 하나를 무작위로 골라 끝날 때까지 진행 */
  function simulate(playerCount, seed, maxSteps = 4000) {
    let s = newGame(playerCount, seed)
    let r = seed
    for (let step = 0; step < maxSteps && !s.winner; step++) {
      const actions = engine.listActions(s)
      if (actions.length === 0) throw new Error(`행동이 없음 (step ${step})`)
      // END_TURN 은 덜 고르도록 (게임이 빨리 끝나게)
      const weighted = actions.flatMap((a) => (a.type === 'END_TURN' ? [a] : [a, a, a]))
      let x
      ;[x, r] = nextRandom(r)
      s = engine.apply(s, weighted[Math.floor(x * weighted.length)])

      const cards = allCards(s)
      if (cards.length !== 80 || new Set(cards).size !== 80) throw new Error(`카드 수 이상: ${cards.length} (step ${step})`)
      const pile = allPileCards(s)
      if (pile.length !== deck.bonds.length || new Set(pile).size !== pile.length) throw new Error(`결속 카드 수 이상: ${pile.length} (step ${step})`)
      for (const p of s.players) {
        const cap = engine.exInfo(s, p.index)?.block.name === '관통하는 우아함' ? 99 : p.maxHp
        if (p.alive && (p.hp < 1 || p.hp > cap)) throw new Error(`생명력 이상: P${p.index} ${p.hp} (step ${step})`)
        if (p.ap < 0) throw new Error(`AP 이상: P${p.index} ${p.ap} (step ${step})`)
      }
    }
    return s
  }

  it('대상 없이 뱅!하면 거부', () => {
    const s = scene(newGame(4, 1), { hands: { 0: ['act-shot'] } })
    expectRule(() => play(s, 0, 'act-shot'), '대상 플레이어')
  })

  it('4~7인 각 5판: 오류 없이 진행되고 모두 승패가 난다', () => {
    const results = {}
    for (let n = 4; n <= 7; n++) {
      for (let seed = 1; seed <= 5; seed++) {
        const s = simulate(n, seed * 101 + n)
        expect(s.winner, `${n}인 시드 ${seed}`).not.toBeNull()
        results[s.winner.team] = (results[s.winner.team] ?? 0) + 1
      }
    }
    expect(Object.values(results).reduce((a, b) => a + b, 0)).toBe(20)
  }, 60_000)
})

describe('기본 덱 데이터', () => {
  it('엔진이 쓰는 덱이 80장이다', () => {
    expect(deck.playCards).toHaveLength(80)
  })
})
