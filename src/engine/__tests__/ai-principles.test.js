/**
 * 오토마 행동 원리: 카드 세기·손패 유추·결정화·성향 패턴 (숨은 정보를 보지 않는지)
 */
import { describe, it, expect } from 'vitest'
import { testKit, engine, db, newGame, scene } from './helpers.js'
import { knowledgeOf, pNoDodge, determinize, evaluate, PRINCIPLES } from '../ai-principles.js'
import { traitsOf, personaOf, PERSONAS } from '../ai-mind.js'
import { chooseAction, LEVELS, LEVEL_KEYS } from '../ai.js'

const lv = (key) => ({ think: 0, count: 0, ...LEVELS[key] })

describe('레벨', () => {
  it('화면에 내는 레벨은 초급·중급·고급 3단계', () => {
    expect(LEVEL_KEYS).toEqual(['beginner', 'intermediate', 'advanced'])
  })
  it('행동 원리는 공통·상황·특수 세 단계로 나뉜다', () => {
    expect(new Set(PRINCIPLES.map((p) => p.tier))).toEqual(new Set(['공통', '상황', '특수']))
  })
})

describe('카드 세기·손패 유추', () => {
  const base = () => scene(newGame(5, 1), { roles: { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'outlaw', 4: 'renegade' }, hands: { 1: ['act-shot', 'act-shot'], 2: ['act-dodge', 'act-shot'] } })

  it('막을 카드가 없다고 드러난 뒤로는 새로 받은 카드만 빗나감!일 수 있다', () => {
    const s = base()
    const before = pNoDodge(db, s, 0, 1, lv('intermediate'))
    s.log.push({ n: s.log.length + 1, t: 'nohit', player: 1, msg: '1 막을 카드가 없습니다.' })
    expect(knowledgeOf(db, s, 0, 1).fresh[1]).toBe(0)
    expect(pNoDodge(db, s, 0, 1, lv('intermediate'))).toBe(1)
    expect(before).toBeLessThan(1)
    s.log.push({ n: s.log.length + 1, t: 'draw', player: 1, count: 1 })
    expect(knowledgeOf(db, s, 0, 1).fresh[1]).toBe(1)
  })

  it('남의 손패는 보지 않는다: 실제 손패가 달라도 같은 정보면 같은 확률', () => {
    const a = base()
    const b = scene(newGame(5, 1), { roles: { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'outlaw', 4: 'renegade' }, hands: { 1: ['act-dodge', 'act-dodge'], 2: ['act-shot', 'act-shot'] } })
    expect(pNoDodge(db, a, 0, 1, lv('intermediate'))).toBeCloseTo(pNoDodge(db, b, 0, 1, lv('intermediate')), 1)
  })

  it('결정화: 남의 손패 수와 덱 수는 그대로, 내 손패는 그대로, 카드 수는 보존', () => {
    const s = base()
    const d = determinize(db, s, 0, 7, lv('advanced'))
    expect(d.players.map((p) => p.hand.length)).toEqual(s.players.map((p) => p.hand.length))
    expect(d.players[0].hand).toEqual(s.players[0].hand)
    expect(d.deck.length).toBe(s.deck.length)
    const all = (x) => [...x.deck, ...x.players.flatMap((p) => p.hand)].sort()
    expect(all(d)).toEqual(all(s))
  })

  it('판의 가치: 적이 다치면 오르고, 내가 다치면 내린다', () => {
    const s = base()
    const rel = { 1: 3, 2: -3, 3: 3, 4: 0 }
    const v = evaluate(db, s, 0, rel)
    const hurtEnemy = structuredClone(s)
    hurtEnemy.players[1].hp -= 1
    const hurtMe = structuredClone(s)
    hurtMe.players[0].hp -= 1
    expect(evaluate(db, hurtEnemy, 0, rel)).toBeGreaterThan(v)
    expect(evaluate(db, hurtMe, 0, rel)).toBeLessThan(v)
  })
})

describe('성향 패턴', () => {
  it('패턴을 주면 그 패턴 근처 값, 섞어서면 자리마다 패턴 하나', () => {
    const s = newGame(5, 3)
    const t = traitsOf(s, 1, { persona: 'aggressive' })
    expect(Math.abs(t.initiative - PERSONAS.aggressive.initiative)).toBeLessThanOrEqual(0.1)
    const keys = s.players.map((_, i) => personaOf(s, i, { persona: 'mixed' }))
    keys.forEach((k) => expect(PERSONAS[k]).toBeTruthy())
    expect(personaOf(s, 0, {})).toBe(null)
  })
})

describe('고급 오토마', () => {
  it('몇 수 앞을 굴려 봐도 오류 없이 진행되고 같은 상태면 같은 행동', () => {
    const kit = testKit('base-deck', ['dodge-city'])
    let s = kit.newGame(5, 11)
    for (let k = 0; k < 120 && !s.winner; k++) {
      const actor = kit.engine.actorOf(s)
      const a = chooseAction(kit.db, s, actor, undefined, { level: 'advanced' })
      const again = chooseAction(kit.db, s, actor, undefined, { level: 'advanced' })
      expect(again).toEqual(a)
      s = kit.engine.apply(s, a)
    }
    expect(s.log.length).toBeGreaterThan(20)
  }, 300_000)
})

void engine

describe('복합 성향 · 확률 선택', () => {
  it('자리마다 여러 패턴을 섞은 비율(합 1)로 성향을 정한다', async () => {
    const { blendOf } = await import('../ai-mind.js')
    const s = newGame(5, 21)
    const w = blendOf(s, 2)
    expect(Object.values(w).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 2)
    expect(personaOf(s, 2, { persona: 'blend' })).toBe('blend')
    const t = traitsOf(s, 2, { persona: 'blend' })
    Object.values(t).forEach((v) => expect(v >= 0 && v <= 1).toBe(true))
    expect(blendOf(s, 1)).not.toEqual(blendOf(s, 2))
  })

  it('점수를 확률로: 좋은 수일수록 확률이 높고, 많이 나쁜 수는 고르지 않는다', async () => {
    const { choiceOdds } = await import('../ai.js')
    const odds = choiceOdds([['a', 10], ['b', 9], ['c', 2]], 0.7)
    expect(odds.map(([a]) => a)).toEqual(['a', 'b'])
    expect(odds[0][2]).toBeGreaterThan(odds[1][2])
    expect(odds[0][2] + odds[1][2]).toBeCloseTo(1, 5)
    const hot = choiceOdds([['a', 10], ['b', 9]], 1.5)
    expect(hot[1][2]).toBeGreaterThan(odds[1][2]) // 초급(온도 높음)은 차선을 더 자주
  })
})
