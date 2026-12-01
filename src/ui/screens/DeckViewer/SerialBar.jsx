import { useEffect, useRef, useState } from 'react'

/**
 * 상세 창 오른쪽 아래에 고정되는 시리얼 줄.
 *   시리얼  [선택 n / 필요 m]                    [선택 목록]
 *   [ P01-001 #호시노               ▾ ] [✓ 덱]
 *   일러스트 [←] P01-001-02  2 / 3 [→]      [★]
 * - 콤보박스: 같은 카드군의 다른 시리얼(다른 버전)로 바꾸기. 짧은 드롭다운(약 7줄, 스크롤)
 * - 덱 버튼: 이 시리얼을 덱에 넣기/빼기
 * - ←/→: 같은 시리얼의 일러스트 후보 넘기기, ☆: 지금 일러스트를 대표 일러스트로 (다시 누르면 해제)
 * - 선택 목록: 덱에 넣은 시리얼만 작은 창으로 보여 주고, 누르면 그 시리얼로 이동
 * 열린 드롭다운·창은 Esc 로 먼저 닫히도록 onOverlayChange 로 알린다.
 */
export default function SerialBar({
  serials,
  current,
  selected,
  need,
  baseName,
  note,
  arts,
  shown,
  artIndex,
  isMain,
  onSelectSerial,
  onStepArt,
  onToggleMain,
  onToggleDeck,
  onOverlayChange,
}) {
  const [menu, setMenu] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const menuRef = useRef(null)
  const inDeck = current ? selected.includes(current.serial) : false
  const pick = selected.length === 0 ? 'none' : selected.length < need ? 'partial' : selected.length === need ? 'done' : 'over'
  const label = (s) => (s.name !== baseName ? s.name : '')
  // 덱에 필요한 장수를 넘는 시리얼의 추가 번호 (필요 장수 안이면 0)
  const extraNo = (s) => {
    const i = serials.findIndex((x) => x.serial === s.serial)
    return i >= need ? i - need + 1 : 0
  }

  useEffect(() => onOverlayChange?.(menu || listOpen), [menu, listOpen, onOverlayChange])

  // 드롭다운: 바깥 클릭으로 닫기, 열릴 때 지금 항목이 보이게 스크롤
  useEffect(() => {
    if (!menu) return
    menuRef.current?.querySelector('.active')?.scrollIntoView({ block: 'center' })
    const onDown = (e) => {
      if (!menuRef.current?.parentElement.contains(e.target)) setMenu(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [menu])

  useEffect(() => {
    if (!menu && !listOpen) return
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setMenu(false)
      setListOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [menu, listOpen])

  const serialText = (s) => (
    <span className="serial-combo-text">
      {s.serial}
      {extraNo(s) > 0 && <span className="extra-chip"> 추가 {extraNo(s)}</span>}
      {label(s) && <span className="serial-menu-name"> {label(s)}</span>}
      {s.tags.length > 0 && <span className="serial-menu-tags"> {s.tags.map((tg) => `#${tg}`).join(' ')}</span>}
    </span>
  )

  return (
    <footer className="serial-bar">
      <div className="serial-bar-head">
        <span className="serial-bar-title">시리얼</span>
        <span className={`pick-count ${pick}`} title="덱에 넣은 시리얼 / 덱에 필요한 장수">
          선택 {selected.length} / 필요 {need}
        </span>
        <button className="picked-list-btn" onClick={() => setListOpen(true)} disabled={selected.length === 0}>
          선택 목록
        </button>
      </div>

      <div className="serial-row">
        <div className="serial-combo">
          <button
            className="serial-combo-btn"
            onClick={() => setMenu((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={menu}
            title="다른 버전(시리얼)으로 바꾸기"
          >
            {current ? serialText(current) : <span>—</span>}
            <span className="serial-combo-caret">▾</span>
          </button>
          {menu && (
            <ul className="serial-menu" role="listbox" ref={menuRef}>
              {serials.map((s) => (
                <li key={s.serial} role="option" aria-selected={s.serial === current?.serial}>
                  <button
                    className={s.serial === current?.serial ? 'active' : ''}
                    onClick={() => {
                      onSelectSerial(s.serial)
                      setMenu(false)
                    }}
                  >
                    {serialText(s)}
                    {selected.includes(s.serial) && <span className="serial-indeck">★ 덱</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          className={`deck-btn ${inDeck ? 'on' : ''}`}
          onClick={() => current && onToggleDeck(current.serial)}
          disabled={!current}
          aria-pressed={inDeck}
          title={inDeck ? '덱에서 빼기' : '덱에 넣기'}
        >
          {inDeck ? '✓ 덱' : '+ 덱'}
        </button>
      </div>

      <div className="serial-row art-row">
        <span className="art-label">일러스트</span>
        <button onClick={() => onStepArt(-1)} disabled={arts.length < 2} aria-label="이전 일러스트">
          ←
        </button>
        <span className="art-name" title="일러스트 파일 이름">
          {shown?.art ?? '없음'}
        </span>
        <span className="serial-pos">
          {arts.length ? artIndex + 1 : 0} / {arts.length}
        </span>
        <button onClick={() => onStepArt(1)} disabled={arts.length < 2} aria-label="다음 일러스트">
          →
        </button>
        <button
          className={`star-btn ${isMain ? 'on' : ''}`}
          onClick={onToggleMain}
          disabled={!shown}
          aria-pressed={isMain}
          title={isMain ? '대표 일러스트 지정 해제' : '이 일러스트를 대표로'}
        >
          {isMain ? '★' : '☆'}
        </button>
      </div>
      {serials.length < need && <p className="serial-note">⚠ 시리얼이 덱에 필요한 장수({need}장)보다 적습니다.</p>}
      {note && <p className="serial-note">⚠ {note}</p>}

      {listOpen && (
        <div className="picked-backdrop" onClick={() => setListOpen(false)}>
          <div className="picked-window" role="dialog" aria-label="덱에 넣은 시리얼" onClick={(e) => e.stopPropagation()}>
            <div className="picked-head">
              <strong>덱에 넣은 시리얼</strong>
              <span className={`pick-count ${pick}`}>
                {selected.length} / {need}
              </span>
              <button className="detail-close" onClick={() => setListOpen(false)} aria-label="닫기">
                ×
              </button>
            </div>
            <ul className="picked-list">
              {selected.map((s) => {
                const info = serials.find((x) => x.serial === s)
                return (
                  <li key={s}>
                    <button
                      className={s === current?.serial ? 'active' : ''}
                      onClick={() => {
                        onSelectSerial(s)
                        setListOpen(false)
                      }}
                    >
                      {s}
                      {info && label(info) && <span className="picked-name">{label(info)}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      )}
    </footer>
  )
}
