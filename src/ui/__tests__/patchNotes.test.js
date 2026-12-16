import { describe, it, expect } from 'vitest'
import { parsePatchNotes, patchNotes } from '../patchNotes.js'

describe('패치 내역', () => {
  it('날짜 절만, 최신이 앞, 다음 업데이트는 빠진다', () => {
    const notes = parsePatchNotes(['# 패치 내역', '설명', '## 다음 업데이트', '- 아직', '## 2026-01-01', '- 첫', '## 2026-02-01', '### 카드', '- 둘', '## 2026-01-01 이전', '- 옛'].join('\n'))
    expect(notes.map((n) => n.date)).toEqual(['2026-02-01', '2026-01-01'])
    expect(notes[0].groups).toEqual([{ title: '카드', items: ['둘'] }])
    expect(notes[1].groups).toEqual([{ title: null, items: ['첫'] }])
  })
  it('PATCH_NOTES.md 를 읽는다', () => {
    expect(patchNotes.length).toBeGreaterThan(0)
  })
})
