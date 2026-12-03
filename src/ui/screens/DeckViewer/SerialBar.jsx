import { useEffect, useMemo, useRef, useState } from 'react'
import { copySerialOf } from '../../../content/index.js'

/**
 * 상세 창 오른쪽 아래에 고정되는 일러스트 고르기 줄.
 *   카드 P01#01                      뱅! 1 / 25
 *   캐릭터   [ 나츠  "필살!"  3종                ▾ ]
 *   일러스트 [←] [ ▣ 나츠 01  P01-natsu-01     ▾ ] [→]
 * - 카드 번호(덱 카드 한 장, P01#01)와 일러스트 번호(P01-natsu-01)는 따로다. 카드마다 입힐 일러스트를 고른다.
 * - 캐릭터 콤보: 일러스트 묶음(캐릭터) 고르기 → 일러스트 콤보가 그 캐릭터의 일러스트 목록으로 바뀌어 열린다
 * - 일러스트 콤보·←/→: 고르면 개별 카드(copyIndex 있음)에서는 바로 그 카드에 저장
 * 열린 드롭다운은 Esc 로 먼저 닫히도록 onOverlayChange 로 알린다.
 */
export default function SerialBar({ card, serials, current, copies, selected, copyIndex, note, onSelectSerial, onOverlayChange }) {
  const [menu, setMenu] = useState(null) // 'group' | 'art' | null
  const [browseGroup, setBrowseGroup] = useState(current?.group) // 일러스트 콤보에 보일 캐릭터
  const barRef = useRef(null)
  const need = copies.length
  useEffect(() => setBrowseGroup(current?.group), [current?.group])

  // 덱의 카드마다 입힌 일러스트 (안 고른 카드는 첫 일러스트) → 일러스트별 사용 장수
  const usedCount = useMemo(() => {
    const m = new Map()
    copies.forEach((_, i) => {
      const s = copySerialOf(selected[i], card)?.serial
      m.set(s, (m.get(s) ?? 0) + 1)
    })
    return m
  }, [copies, selected, card])

  // 묶음(캐릭터) 목록
  const groups = useMemo(() => {
    const out = new Map()
    for (const s of serials) {
      if (!out.has(s.group)) out.set(s.group, { group: s.group, labelName: s.labelName, line: s.line, list: [], inDeck: 0 })
      const g = out.get(s.group)
      g.list.push(s)
      g.inDeck += usedCount.get(s.serial) ?? 0
    }
    return [...out.values()]
  }, [serials, usedCount])
  const browsing = groups.find((g) => g.group === browseGroup) ?? groups[0]
  const artList = browsing?.list ?? []
  const artIndex = artList.findIndex((s) => s.serial === current?.serial)

  useEffect(() => onOverlayChange?.(menu != null), [menu, onOverlayChange])

  // 드롭다운: 바깥 클릭·Esc 로 닫기, 열릴 때 지금 항목이 보이게 스크롤
  useEffect(() => {
    if (!menu) return
    barRef.current?.querySelector('.serial-menu .active')?.scrollIntoView({ block: 'center' })
    const onDown = (e) => {
      if (!e.target.closest?.('.serial-combo')) setMenu(null)
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setMenu(null)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [menu])

  const groupText = (g) => (
    <span className="serial-combo-text">
      {g.labelName}
      {g.line && <span className="serial-menu-name"> {g.line}</span>}
      <span className="serial-menu-tags"> {g.list.length}종</span>
    </span>
  )
  const artText = (s) => (
    <span className="serial-combo-text">
      {s.labelName} {s.serial.slice(-2)}
      <span className="serial-menu-tags"> {s.serial}</span>
    </span>
  )
  const stepArt = (d) => {
    if (!artList.length) return
    const base = artIndex < 0 ? (d > 0 ? -1 : 0) : artIndex
    onSelectSerial(artList[(base + d + artList.length) % artList.length].serial)
  }

  return (
    <footer className="serial-bar" ref={barRef}>
      <div className="serial-bar-head">
        <span className="serial-bar-title">{copyIndex != null ? `카드 ${copies[copyIndex].copyId}` : '일러스트 둘러보기'}</span>
        <span className="pick-count done" title="덱에 든 이 카드 중 몇 번째인지">
          {copyIndex != null ? `${card.name} ${copyIndex + 1} / ${need}` : `${card.name} ${need}장`}
        </span>
      </div>

      <div className="serial-row">
        <span className="art-label">캐릭터</span>
        <div className="serial-combo">
          <button className="serial-combo-btn" onClick={() => setMenu((m) => (m === 'group' ? null : 'group'))} aria-haspopup="listbox" aria-expanded={menu === 'group'} title="캐릭터(일러스트 묶음) 고르기">
            {browsing ? groupText(browsing) : <span>—</span>}
            <span className="serial-combo-caret">▾</span>
          </button>
          {menu === 'group' && (
            <ul className="serial-menu" role="listbox">
              {groups.map((g) => (
                <li key={g.group} role="option" aria-selected={g.group === browsing?.group}>
                  <button
                    className={g.group === browsing?.group ? 'active' : ''}
                    onClick={() => {
                      setBrowseGroup(g.group)
                      setMenu('art') // 이어서 그 캐릭터의 일러스트 목록
                    }}
                  >
                    {groupText(g)}
                    {g.inDeck > 0 && <span className="serial-indeck">덱 {g.inDeck}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="serial-row">
        <span className="art-label">일러스트</span>
        <button className="art-step" onClick={() => stepArt(-1)} disabled={artList.length < 2 && artIndex >= 0} aria-label="이 캐릭터의 이전 일러스트">
          ←
        </button>
        <div className="serial-combo">
          <button className="serial-combo-btn" onClick={() => setMenu((m) => (m === 'art' ? null : 'art'))} aria-haspopup="listbox" aria-expanded={menu === 'art'} title="이 캐릭터의 일러스트 고르기">
            {artIndex >= 0 ? artText(current) : <span className="serial-combo-text serial-menu-tags">일러스트를 고르세요 ({artList.length}종)</span>}
            <span className="serial-combo-caret">▾</span>
          </button>
          {menu === 'art' && (
            <ul className="serial-menu art-menu" role="listbox">
              {artList.map((s) => (
                <li key={s.serial} role="option" aria-selected={s.serial === current?.serial}>
                  <button
                    className={s.serial === current?.serial ? 'active' : ''}
                    onClick={() => {
                      onSelectSerial(s.serial)
                      setMenu(null)
                    }}
                  >
                    {artText(s)}
                    {usedCount.get(s.serial) > 0 && <span className="serial-indeck">덱 {usedCount.get(s.serial)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button className="art-step" onClick={() => stepArt(1)} disabled={artList.length < 2 && artIndex >= 0} aria-label="이 캐릭터의 다음 일러스트">
          →
        </button>
      </div>
      {note && <p className="serial-note">⚠ {note}</p>}
    </footer>
  )
}
