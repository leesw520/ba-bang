import { describe, expect, it } from 'vitest'
import { trackCards } from '../cardTracker.js'

const state = {
  deck: ['d1', 'd2', 'd3'],
  discard: ['x1', 'x2'],
  players: [
    { hand: ['h1', 'h2'], inPlay: ['p1'] },
    { hand: ['o1', 'o2', 'o3'], inPlay: ['p2', 'p3'] },
  ],
}

describe('trackCards (게임 중 카드 목록)', () => {
  it('버린 더미·앞에 놓인 카드·내 손패만 위치를 알려 준다', () => {
    const { loc, summary } = trackCards(state, 0)
    expect(loc.get('x1')).toBe('discard')
    expect(loc.get('p2')).toBe('play')
    expect(loc.get('h1')).toBe('hand')
    expect(loc.has('o1')).toBe(false) // 다른 사람 손패는 모름
    expect(loc.has('d1')).toBe(false) // 뽑을 더미도 모름
    expect(summary).toEqual({ deck: 3, discard: 2, play: 3, hand: 2, otherHands: 3 })
  })

  it('보는 자리가 없으면 손패는 모두 모르는 카드', () => {
    const { loc, summary } = trackCards(state, null)
    expect(loc.has('h1')).toBe(false)
    expect(summary.hand).toBe(0)
    expect(summary.otherHands).toBe(5)
  })

  it('덱의 플레이 카드가 아닌 것(결속 카드 등)은 세지 않는다', () => {
    const { loc, summary } = trackCards(state, 0, ['d1', 'd2', 'd3', 'x1', 'x2', 'h1', 'h2', 'p2', 'o1'])
    expect(loc.has('p1')).toBe(false)
    expect(summary).toEqual({ deck: 3, discard: 2, play: 1, hand: 2, otherHands: 1 })
  })
})
