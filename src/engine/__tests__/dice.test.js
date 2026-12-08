import { describe, it, expect } from 'vitest'
import { describeDiceMatch, matchDice, successChance } from '../dice.js'
import { db } from './helpers.js'

const checkOf = (id) => db.cardsById.get(id).equip.check

describe('주사위 판정 조건', () => {
  it('allOf: 모든 주사위가 그 눈 중 하나', () => {
    expect(matchDice({ allOf: [2, 4, 6] }, [2, 6])).toBe(true)
    expect(matchDice({ allOf: [2, 4, 6] }, [2, 5])).toBe(false)
  })

  it('anyOf: 하나라도 그 눈', () => {
    expect(matchDice({ anyOf: [5, 6] }, [5])).toBe(true)
    expect(matchDice({ anyOf: [5, 6] }, [4])).toBe(false)
    expect(matchDice({ anyOf: [6] }, [1, 6])).toBe(true)
    expect(matchDice({ anyOf: [6] }, [1, 5])).toBe(false)
  })

  it('doubles: 모두 같은 눈', () => {
    expect(matchDice({ doubles: true }, [3, 3])).toBe(true)
    expect(matchDice({ doubles: true }, [3, 3, 2])).toBe(false)
  })

  it('조건이 여럿이면 모두 만족해야 성공', () => {
    expect(matchDice({ doubles: true, anyOf: [6] }, [6, 6])).toBe(true)
    expect(matchDice({ doubles: true, anyOf: [6] }, [3, 3])).toBe(false)
  })
})

describe('카드별 판정 확률 (README 표와 같아야 함)', () => {
  // 원작(기본 덱 80장)과 같은 확률: ♥ 20/80 = 25%, ♠2~9 10/80 = 12.5%
  it('술통: 주사위 2개 모두 짝수 = 9/36 = 25% (원작 ♥와 같음)', () => {
    expect(successChance(checkOf('eq-shield'))).toBe(0.25)
    expect(describeDiceMatch(checkOf('eq-shield'))).toBe('주사위 2개 모두 짝수')
  })

  it('감옥 탈출: 주사위 2개 합 9 이상 = 10/36 ≈ 28% (원작 ♥ 25%에 가장 가까운 합)', () => {
    expect(successChance(checkOf('eq-detention'))).toBeCloseTo(10 / 36)
    expect(describeDiceMatch(checkOf('eq-detention'))).toBe('주사위 2개 합 9 이상')
  })

  it('다이너마이트 폭발: 주사위 3개 모두 홀수 = 27/216 = 12.5% (원작 ♠2~9와 같음)', () => {
    expect(successChance(checkOf('eq-bomb'))).toBe(0.125)
    expect(describeDiceMatch(checkOf('eq-bomb'))).toBe('주사위 3개 모두 홀수')
  })
})
