import { describe, it, expect } from 'vitest'
import { randomInt, rollDie, shuffleInPlace } from '../rng.js'
import { secureRandomInt, secureRollDie } from '../../ui/random.js'

/** 카이제곱 값 (기대 빈도가 모두 같을 때) */
function chiSquare(counts) {
  const total = counts.reduce((a, b) => a + b, 0)
  const expected = total / counts.length
  return counts.reduce((a, c) => a + (c - expected) ** 2 / expected, 0)
}
// 자유도 5 (주사위 6면)에서 p = 0.001 기준값. 이보다 크면 "고르지 않다"고 볼 수 있음
const CHI2_5_P001 = 20.52

describe('치우침 없는 정수 난수', () => {
  it('주사위 60만 번: 1~6이 고르게 나온다 (각 면 ±1% 이내, 카이제곱 검정 통과)', () => {
    const s = { rng: 12345 }
    const counts = [0, 0, 0, 0, 0, 0]
    const N = 600000
    for (let i = 0; i < N; i++) counts[rollDie(s) - 1]++
    for (const c of counts) expect(Math.abs(c - N / 6) / (N / 6)).toBeLessThan(0.01)
    expect(chiSquare(counts)).toBeLessThan(CHI2_5_P001)
  })

  it('양 끝 눈(1, 6)이 가운데 눈보다 덜 나오지 않는다', () => {
    const s = { rng: 777 }
    const counts = [0, 0, 0, 0, 0, 0]
    const N = 600000
    for (let i = 0; i < N; i++) counts[rollDie(s) - 1]++
    const ends = (counts[0] + counts[5]) / 2
    const middle = (counts[1] + counts[2] + counts[3] + counts[4]) / 4
    expect(Math.abs(ends - middle) / middle).toBeLessThan(0.01)
  })

  it('같은 시드면 같은 눈이 나온다 (재현 가능)', () => {
    const a = { rng: 42 }
    const b = { rng: 42 }
    const seqA = Array.from({ length: 50 }, () => rollDie(a))
    const seqB = Array.from({ length: 50 }, () => rollDie(b))
    expect(seqA).toEqual(seqB)
  })

  it('randomInt 범위와 잘못된 인자', () => {
    const s = { rng: 1 }
    for (let i = 0; i < 1000; i++) {
      const v = randomInt(s, 7)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(7)
    }
    expect(() => randomInt(s, 0)).toThrow()
    expect(() => randomInt(s, 2.5)).toThrow()
  })

  it('섞기: 각 자리에 각 카드가 고르게 온다', () => {
    const s = { rng: 99 }
    const pos = Array.from({ length: 4 }, () => [0, 0, 0, 0])
    for (let i = 0; i < 40000; i++) {
      const arr = shuffleInPlace(s, [0, 1, 2, 3])
      arr.forEach((card, p) => pos[p][card]++)
    }
    for (const row of pos) for (const c of row) expect(Math.abs(c - 10000) / 10000).toBeLessThan(0.03)
  })

  it('화면용 암호 난수 주사위도 고르게 나온다', () => {
    const counts = [0, 0, 0, 0, 0, 0]
    const N = 120000
    for (let i = 0; i < N; i++) counts[secureRollDie() - 1]++
    expect(chiSquare(counts)).toBeLessThan(CHI2_5_P001)
    expect(secureRandomInt(1)).toBe(0)
  })
})
