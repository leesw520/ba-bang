import { describe, expect, it } from 'vitest'
import { fanLayout } from './fanLayout.js'

const opts = { cardWidth: 120, maxWidth: 900 }
const width = (l) => (l.length ? l.at(-1).x - l[0].x + opts.cardWidth : 0)

describe('fanLayout', () => {
  it('0장이면 빈 배열, 1장이면 가운데 똑바로', () => {
    expect(fanLayout(0, opts)).toEqual([])
    expect(fanLayout(1, opts)).toEqual([{ x: 0, y: 0, rot: 0, z: 0 }])
  })

  it('가운데를 기준으로 좌우 대칭', () => {
    const l = fanLayout(5, opts)
    expect(l[0].x).toBeCloseTo(-l[4].x)
    expect(l[0].rot).toBeCloseTo(-l[4].rot)
    expect(l[0].y).toBeCloseTo(l[4].y)
    expect(l[2]).toMatchObject({ x: 0, rot: 0 })
  })

  it('장수가 늘면 간격과 한 장당 각도가 줄어든다', () => {
    const few = fanLayout(3, { ...opts, focused: true })
    const many = fanLayout(14, { ...opts, focused: true })
    expect(many[1].x - many[0].x).toBeLessThan(few[1].x - few[0].x)
    expect(many[1].rot - many[0].rot).toBeLessThan(few[1].rot - few[0].rot)
  })

  it('전체 폭이 maxWidth 를 넘지 않는다', () => {
    for (const n of [2, 5, 8, 12]) expect(width(fanLayout(n, { ...opts, focused: true }))).toBeLessThanOrEqual(opts.maxWidth + 0.001)
  })

  it('숨긴 상태는 펼친 상태보다 촘촘하다', () => {
    const shown = fanLayout(6, { ...opts, focused: true })
    const hidden = fanLayout(6, opts)
    expect(width(hidden)).toBeLessThan(width(shown))
  })

  it('마우스를 올린 카드의 양옆을 밀어 낸다', () => {
    const base = fanLayout(5, { ...opts, focused: true })
    const hov = fanLayout(5, { ...opts, focused: true, hovered: 2 })
    expect(hov[1].x).toBeLessThan(base[1].x)
    expect(hov[3].x).toBeGreaterThan(base[3].x)
    expect(hov[2].x).toBe(base[2].x)
  })
})
