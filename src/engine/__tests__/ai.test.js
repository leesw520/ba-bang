import { describe, it, expect } from 'vitest'
import { chooseAction, relations, aiPickCharacter, PROFILES, LEVELS } from '../ai.js'
import { engine, db, newGame, allCards, allPileCards, deck, scene } from './helpers.js'

/** 모든 자리를 AI 가 두어 끝까지 진행 */
export function aiGame(playerCount, seed, maxSteps = 6000) {
  let s = newGame(playerCount, seed)
  let steps = 0
  for (; steps < maxSteps && !s.winner; steps++) {
    const actor = engine.actorOf(s)
    const a = chooseAction(db, s, actor)
    if (!a) throw new Error(`행동 없음 (step ${steps})`)
    s = engine.apply(s, a)
    const cards = allCards(s)
    if (cards.length !== 80 || new Set(cards).size !== 80) throw new Error(`카드 수 이상: ${cards.length} (step ${steps})`)
    const pile = allPileCards(s)
    if (pile.length !== deck.bonds.length || new Set(pile).size !== pile.length) throw new Error(`결속 카드 수 이상 (step ${steps})`)
  }
  return { s, steps }
}

describe('AI', () => {
  it('4~7인 AI끼리 각 4판: 오류 없이 승패가 난다', () => {
    for (let n = 4; n <= 7; n++)
      for (let seed = 1; seed <= 4; seed++) {
        const { s } = aiGame(n, seed * 37 + n)
        expect(s.winner, `${n}인 시드 ${seed}`).not.toBeNull()
      }
  }, 120_000)
})

describe('AI 눈치 (숨은 역할 추측)', () => {
  const base = () => scene(newGame(5, 1), { roles: { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'outlaw', 4: 'renegade' } })

  const rel = (s, i, p = PROFILES.balanced) => relations(s, i, db, p)

  it('단서가 없으면 정체를 모르는 플레이어를 적으로 보지 않는다', () => {
    const s = base()
    for (const j of [2, 3, 4]) expect(rel(s, 1)[j]).toBeLessThanOrEqual(0)
    for (const j of [1, 3, 4]) expect(rel(s, 0)[j]).toBeLessThanOrEqual(0) // 보안관도 처음엔 눈치
  })

  it('무법자는 눈치를 보다가 보안관을 공격한다 (인내심 라운드가 지나거나 누가 먼저 치면)', () => {
    const s = base()
    s.round = 1
    expect(rel(s, 1)[0]).toBeLessThanOrEqual(0) // 균형형: 1라운드는 기다림
    expect(rel(s, 1, PROFILES.aggressive)[0]).toBeGreaterThan(0) // 공격형: 바로
    s.round = 2
    expect(rel(s, 1)[0]).toBeGreaterThan(0)
    s.round = 1
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 3, target: 0 })
    expect(rel(s, 1)[0]).toBeGreaterThan(0) // 누가 먼저 보안관을 쳤다
  })

  it('보안관을 공격한 플레이어는 보안관 편에게 적, 무법자에게 아군으로 보인다', () => {
    const s = base()
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 3, target: 0 })
    expect(rel(s, 0)[3]).toBeGreaterThan(0)
    expect(rel(s, 2)[3]).toBeGreaterThan(0)
    expect(rel(s, 1)[3]).toBeLessThan(0)
  })

  it('무법자가 모두 쓰러지면 배신자는 보안관 말고 다른 플레이어를 공격 대상으로 본다', () => {
    const s = base()
    for (const i of [1, 3]) Object.assign(s.players[i], { alive: false, roleRevealed: true })
    expect(rel(s, 4)[2]).toBeGreaterThan(0)
    expect(rel(s, 4)[0]).toBeLessThan(0)
  })

  it('배신자는 초반엔 중립, 무법자가 우세하면 반대편을, 보안관 편이 우세하면 부관 쪽을 친다', () => {
    const s = base()
    s.round = 1
    for (const j of [1, 2, 3]) expect(rel(s, 4)[j]).toBeLessThanOrEqual(0)
    s.round = 5
    s.players[0].hp = 1 // 보안관이 위험 → 무법자 우세
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 3, target: 0 })
    expect(rel(s, 4)[3]).toBeGreaterThan(0)
    expect(rel(s, 4)[0]).toBeLessThan(0)
  })

  it('컴퓨터는 역할과 궁합이 좋은 캐릭터를 고르는 편이다', () => {
    const ids = [...db.copiesById.values()].filter((c) => db.cardsById.get(c.card)?.type === 'character')
    const of = (id) => ids.find((c) => c.card === id).copyId
    const cands = [of('char-yuuka'), of('char-iori'), of('char-natsu')]
    expect(aiPickCharacter(db, 'outlaw', cands)).toBe(of('char-iori'))
    expect(aiPickCharacter(db, 'guard', cands)).toBe(of('char-natsu'))
  })
})

describe('AI 전략 레벨 (예전 레벨의 눈치 — 새 레벨은 ai-mind 로 판단)', () => {
  const base = () => scene(newGame(5, 1), { roles: { 0: 'leader', 1: 'outlaw', 2: 'guard', 3: 'outlaw', 4: 'renegade' } })
  const rel = (s, i, lv) => relations(s, i, db, PROFILES.balanced, LEVELS[lv])

  it('초급은 눈치를 보지 않는다: 무법자는 1라운드부터 보안관을, 배신자도 아무나 친다', () => {
    const s = base()
    s.round = 1
    expect(rel(s, 1, 'old_beginner')[0]).toBeGreaterThan(0)
    expect(rel(s, 1, 'old_intermediate')[0]).toBeLessThanOrEqual(0)
    for (const j of [1, 2, 3]) expect(rel(s, 4, 'old_beginner')[j]).toBeGreaterThan(0)
  })

  it('초급은 행동 단서로 추측하지 않는다 (보안관을 친 사람도 정체 모름 그대로)', () => {
    const s = base()
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 3, target: 0 })
    expect(rel(s, 1, 'old_beginner')[3]).toBeGreaterThan(0) // 같은 무법자인 줄 모르고 칠 수 있다
    expect(rel(s, 1, 'old_intermediate')[3]).toBeLessThan(0)
  })

  it('고급 보안관은 부관으로 보이는 사람을 치지 않는다', () => {
    const s = base()
    s.round = 4
    // 2번이 보안관을 친 3번을 공격 → 보안관 편으로 보인다
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 3, target: 0 })
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 2, target: 3 })
    expect(rel(s, 0, 'old_advanced')[2]).toBeLessThan(0)
  })

  it('고급 부관은 보안관을 친 사람을 더 미워한다', () => {
    const s = base()
    s.log.push({ n: s.log.length + 1, t: 'ex', player: 3, target: 0 })
    expect(rel(s, 2, 'old_advanced')[3]).toBeGreaterThan(rel(s, 2, 'old_intermediate')[3])
  })

  it('초급은 캐릭터를 역할 궁합으로 고르지 않는다', () => {
    const ids = [...db.copiesById.values()].filter((c) => db.cardsById.get(c.card)?.type === 'character')
    const of = (id) => ids.find((c) => c.card === id).copyId
    const cands = [of('char-yuuka'), of('char-iori'), of('char-natsu')]
    const picks = new Set(Array.from({ length: 12 }, (_, k) => aiPickCharacter(db, 'outlaw', cands, k + 1, 0, 'beginner')))
    expect(picks.size).toBeGreaterThan(1)
  })

  it('레벨별로 4~7인 AI끼리 오류 없이 진행된다', () => {
    for (const level of ['beginner', 'advanced'])
      for (const n of [4, 6]) {
        let s = newGame(n, 3)
        for (let k = 0; k < 400 && !s.winner; k++) s = engine.apply(s, chooseAction(db, s, engine.actorOf(s), undefined, { level }))
        expect(s.log.length).toBeGreaterThan(10)
      }
  }, 120_000)
})
