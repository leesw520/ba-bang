import { describe, it, expect } from 'vitest'
import { RuleError } from '../index.js'
import { nextRandom } from '../rng.js'
import {
  engine,
  deck,
  newGame,
  scene,
  handIds,
  inPlayIds,
  copyIn,
  findCopy,
  allCards,
} from './helpers.js'

const { apply } = engine
const play = (s, player, cardId, extra = {}) => apply(s, { type: 'PLAY', player, copyId: copyIn(s, player, cardId), ...extra })
const respond = (s, player, cardId) =>
  apply(s, { type: 'RESPOND', player, copyId: cardId ? copyIn(s, player, cardId) : null })
const expectRule = (fn, msg) => expect(fn).toThrow(msg ? new RegExp(msg) : RuleError)

const HEART = findCopy((p) => p.suit === 'hearts' && p.card === 'act-heal')
const SPADE5 = findCopy((p) => p.suit === 'spades' && p.rank === '5')
const CLUB = findCopy((p) => p.suit === 'clubs' && p.card === 'act-shot')

describe('셋업', () => {
  it('4인: 보안관·배신자·무법자 2, 보안관부터 시작, 생명력만큼 손패', () => {
    const s = newGame(4, 7)
    expect(s.players.map((p) => p.role).sort()).toEqual(['leader', 'outlaw', 'outlaw', 'renegade'])
    const leader = s.players.find((p) => p.role === 'leader')
    expect(s.turn).toMatchObject({ player: leader.index, phase: 'draw' })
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
})

describe('턴 진행', () => {
  it('뽑기 → 사용 → 종료', () => {
    let s = newGame(4, 1)
    const i = s.turn.player
    expectRule(() => apply(s, { type: 'END_TURN', player: i }), '먼저 카드를 뽑아야')
    const before = s.players[i].hand.length
    s = apply(s, { type: 'DRAW', player: i })
    expect(s.players[i].hand).toHaveLength(before + 2)
    expect(s.turn.phase).toBe('play')
    expectRule(() => apply(s, { type: 'DRAW', player: i }), '뽑기 단계가 아닙니다')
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
    expect(s.turn).toMatchObject({ player: 1, phase: 'draw' })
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

  it('낼 빗나감!가 없으면 바로 피해 (자동 처리)', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-heal'] } })
    const s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s0.players[1].hp - 1)
  })

  it('뱅!은 한 턴 1번, 볼캐닉이 있으면 제한 없음', () => {
    let s = respond(play(base(), 0, 'act-shot', { target: 1 }), 1, null)
    expectRule(() => play(s, 0, 'act-shot', { target: 1 }), '한 턴에 1장만')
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

describe('술통 (판정)', () => {
  it('♥가 나오면 막는다', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-dodge'] }, inPlay: { 1: ['eq-shield'] }, top: [HEART] })
    const s = play(s0, 0, 'act-shot', { target: 1 })
    expect(s.pending).toHaveLength(0)
    expect(s.players[1].hp).toBe(s0.players[1].hp)
    expect(s.discard).toContain(HEART)
  })

  it('♥가 아니면 빗나감!으로 대응해야 한다', () => {
    const s0 = scene(newGame(4, 1), { hands: { 0: ['act-shot'], 1: ['act-dodge'] }, inPlay: { 1: ['eq-shield'] }, top: [CLUB] })
    expect(play(s0, 0, 'act-shot', { target: 1 }).pending).toHaveLength(1)
  })
})

describe('전체 공격', () => {
  it('개틀링: 좌석 순서대로 빗나감! 대응, 뱅! 횟수에 포함 안 됨', () => {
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

describe('강탈!·캣 벌로우', () => {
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

  it('캣 벌로우: 거리 상관없이 버리게 한다', () => {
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
  const jailed = (top) => {
    let s = scene(newGame(4, 1), { hands: { 0: ['eq-detention'] }, roles: { 0: 'leader', 1: 'outlaw', 2: 'outlaw', 3: 'renegade' }, top })
    s = play(s, 0, 'eq-detention', { target: 1 })
    return apply(s, { type: 'END_TURN', player: 0, discard: [] })
  }

  it('♥면 풀려나 정상 진행', () => {
    const s = jailed([HEART])
    expect(s.turn).toMatchObject({ player: 1, phase: 'draw' })
    expect(inPlayIds(s, 1)).toEqual([])
  })

  it('♥가 아니면 턴을 건너뛴다', () => {
    const s = jailed([CLUB])
    expect(s.turn).toMatchObject({ player: 2, phase: 'draw' })
    expect(inPlayIds(s, 1)).toEqual([])
  })

  it('보안관에게는 놓을 수 없다', () => {
    const s = scene(newGame(4, 1), { hands: { 1: ['eq-detention'] }, roles: { 0: 'leader' }, turn: 1 })
    expectRule(() => play(s, 1, 'eq-detention', { target: 0 }), '놓을 수 없습니다')
  })
})

describe('다이너마이트', () => {
  const armed = (top) => {
    let s = scene(newGame(4, 1), { hands: { 0: ['eq-bomb'] }, top })
    s = play(s, 0, 'eq-bomb')
    s = apply(s, { type: 'END_TURN', player: 0, discard: [] })
    // 한 바퀴 돌려 다시 0 의 턴으로
    for (let k = 0; k < 3; k++) {
      const i = s.turn.player
      s = apply(s, { type: 'DRAW', player: i })
      s = scene(s, { hands: { [i]: [] }, turn: i, top })
      s = apply(s, { type: 'END_TURN', player: i, discard: [] })
    }
    return s
  }

  it('♠2~9면 폭발: 생명력 −3', () => {
    const s = armed([SPADE5])
    const p = s.players[0]
    expect(p.maxHp - p.hp).toBe(3)
    expect(inPlayIds(s, 0)).not.toContain('eq-bomb')
  })

  it('아니면 왼쪽으로 넘어간다', () => {
    const s = armed([HEART])
    expect(inPlayIds(s, 0)).not.toContain('eq-bomb')
    expect(inPlayIds(s, 1)).toContain('eq-bomb')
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
    expect(s.turn).toMatchObject({ player: 2, phase: 'draw' })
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
      for (const p of s.players) {
        if (p.alive && (p.hp < 1 || p.hp > p.maxHp)) throw new Error(`생명력 이상: P${p.index} ${p.hp} (step ${step})`)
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
