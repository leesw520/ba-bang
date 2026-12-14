import { describe, it, expect } from 'vitest'
import { sfxCues, READY, READY_GAP, SHOT, STRUCK, STRUCK_GAP, VOLLEY, BOMB, BEAM } from './sfx.js'
import { testKit } from '../engine/__tests__/helpers.js'
import { chooseAction } from '../engine/ai.js'

const SHOWN = new Set(['play', 'ex', 'respond', 'ability', 'damage', 'heal', 'shield', 'draw'])
const isShown = (e) => SHOWN.has(e.t)
const mem = () => ({ volley: 0, seen: new Set() })
const ids = (cues, n) => (cues.get(n) ?? []).map((c) => c.id)

describe('효과음', () => {
  it('뱅!: 쓸 때 장전 → 빗나감!이면 발사 + 피격음', () => {
    const m = mem()
    const a = sfxCues([{ n: 1, t: 'play', player: 0, target: 1 }], { isShown, pending: [{ type: 'attack', id: 7, source: 0, bang: true }], mem: m })
    expect(READY).toContain(ids(a.cues, 1)[0])
    expect(ids(a.cues, 1)).toHaveLength(1)
    const b = sfxCues([{ n: 2, t: 'respond', player: 1, atk: 'bang' }], { isShown, pending: [], mem: m })
    expect(b.cues.get(2)).toEqual([{ id: SHOT, at: 0 }, { id: STRUCK, at: STRUCK_GAP }])
  })

  it('뱅!: 막지 않으면 맞는 장면에 발사, 막을 카드가 없으면 장전 뒤 곧바로 발사', () => {
    const later = sfxCues(
      [
        { n: 3, t: 'nohit', player: 1, atk: 'bang' },
        { n: 4, t: 'damage', player: 1, amount: 1 },
      ],
      { isShown, pending: [], mem: mem() },
    )
    expect(ids(later.cues, 4)).toEqual([SHOT])
    const same = sfxCues(
      [
        { n: 5, t: 'play', player: 0, target: 1 },
        { n: 6, t: 'nohit', player: 1, atk: 'bang' },
        { n: 7, t: 'damage', player: 1, amount: 1 },
      ],
      { isShown, pending: [], mem: mem() },
    )
    const c = same.cues.get(5)
    expect(READY).toContain(c[0].id)
    expect(c[1]).toEqual({ id: SHOT, at: READY_GAP })
    expect(same.cues.get(7)).toBeUndefined()
  })

  it('기관총은 두 소리를 번갈아, 빔!·다이너마이트', () => {
    const m = mem()
    const v = (n) => sfxCues([{ n, t: 'play', player: 0 }], { isShown, pending: [{ type: 'attack', id: n, source: 0, volley: true }], mem: m })
    expect(ids(v(1).cues, 1)).toEqual([VOLLEY[0]])
    expect(ids(v(2).cues, 2)).toEqual([VOLLEY[1]])
    expect(ids(v(3).cues, 3)).toEqual([VOLLEY[0]])
    const beam = sfxCues([{ n: 9, t: 'ex', player: 0, target: 2 }], { isShown, pending: [{ type: 'attack', id: 99, source: 0, beam: true }], mem: m })
    expect(ids(beam.cues, 9)).toEqual([BEAM])
    const bomb = sfxCues([{ n: 10, t: 'damage', player: 2, amount: 3, cause: 'eq-bomb' }], { isShown, mem: m })
    expect(BOMB).toContain(ids(bomb.cues, 10)[0])
  })

  it('막는 쪽의 능력 사용이나 이미 소리를 낸 공격에는 장전 소리를 다시 내지 않는다', () => {
    const m = mem()
    const atk = { type: 'attack', id: 5, source: 0, bang: true }
    sfxCues([{ n: 1, t: 'play', player: 0, target: 1 }], { isShown, pending: [atk], mem: m })
    const r = sfxCues(
      [
        { n: 2, t: 'ability', player: 1 },
        { n: 3, t: 'respond', player: 1, atk: 'bang' },
      ],
      { isShown, pending: [atk], mem: m },
    )
    expect(r.cues.get(2)).toBeUndefined()
    expect(ids(r.cues, 3)).toEqual([SHOT, STRUCK])
  })

  it('실제 게임 로그: 막음·못 막음에 공격 종류가 붙는다', () => {
    const kit = testKit('base-deck', ['dodge-city'])
    const kinds = new Set()
    for (const seed of [3, 5, 8]) {
      let s = kit.newGame(5, seed)
      for (let k = 0; k < 400 && !s.winner; k++) s = kit.engine.apply(s, chooseAction(kit.db, s, kit.engine.actorOf(s), undefined, { level: 'beginner' }))
      for (const e of s.log) if (e.t === 'nohit' || (e.t === 'respond' && e.atk)) kinds.add(e.atk)
      for (const e of s.log) if (e.t === 'nohit') expect(e.atk).toBeTruthy()
    }
    expect(kinds.has('bang')).toBe(true)
  }, 60_000)
})

describe('효과음 — 조준', () => {
  it('빗나감!이 더 필요한 첫 응답에는 공격 종류가 없어 발사음이 한 번만', () => {
    const r = sfxCues(
      [
        { n: 1, t: 'respond', player: 1 },
        { n: 2, t: 'respond', player: 1, atk: 'bang' },
      ],
      { isShown, pending: [], mem: mem() },
    )
    expect(r.cues.get(1)).toBeUndefined()
    expect(ids(r.cues, 2)).toEqual([SHOT, STRUCK])
  })
})
