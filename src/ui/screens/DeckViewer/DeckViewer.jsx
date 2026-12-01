import { useMemo, useState, useCallback } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import CardFace from '../../components/CardFace/CardFace.jsx'
import { expandDeck, serialsOf, backImageOf, mainArtOf } from '../../../content/index.js'
import CardDetail from './CardDetail.jsx'
import './DeckViewer.css'

/** 'deck' 그룹 = 뽑을 더미에 들어가는 플레이 카드, 'extra' 그룹 = 덱 밖에서 따로 쓰는 카드 */
const TABS = [
  { key: 'all', label: '전체', group: 'deck' },
  { key: 'action', label: '행동', group: 'deck' },
  { key: 'equipment', label: '장비', group: 'deck' },
  { key: 'character', label: '캐릭터', group: 'extra' },
  { key: 'role', label: '역할', group: 'extra' },
]

/** 개별 카드 = 시리얼 1개당 1칸 (그림·이름이 다른 카드), 카드군 = 같은 효과의 카드 종류 1개당 1칸 */
const VIEWS = [
  { key: 'serial', label: '개별 카드' },
  { key: 'card', label: '카드군' },
]

export default function DeckViewer({ deck, onToggleSerial, mains = {}, onSetMain }) {
  const [tab, setTab] = useState('all')
  const [view, setView] = useState('serial')
  const [tag, setTag] = useState(null) // 태그 필터 (null = 전체)
  const [openIndex, setOpenIndex] = useState(null)
  const [editing, setEditing] = useState(false) // 덱 편집: 카드를 누르면 상세 대신 덱에 넣기/빼기

  const { play, characters, roles } = useMemo(() => expandDeck(deck), [deck])

  const sectionOf = (key) => (key === 'character' ? characters : key === 'role' ? roles : play)
  const filterType = (key) => (key === 'action' || key === 'equipment' ? (g) => g.card.type === key : () => true)

  const hasTag = (s) => !tag || s.allTags.includes(tag)

  /** 탭의 항목 목록. tag 가 있으면 그 태그가 붙은 개별 카드(시리얼)만 */
  const entriesFor = (tabKey) => {
    const groups = sectionOf(tabKey).groups.filter(filterType(tabKey))
    return groups.flatMap((group) => {
      const serials = serialsOf(group.card)
      const matched = serials.filter(hasTag)
      if (matched.length === 0) return []
      if (view === 'card') return [{ key: group.card.id, group, serials, serial: matched[0] }]
      return matched.map((s) => ({ key: s.serial, group, serials, serial: s }))
    })
  }

  /**
   * 화면 항목: { key, group, serials, serial }
   * - 개별 카드: 시리얼 1개당 1칸 (시리얼마다 이름·그림이 다를 수 있음)
   * - 카드군: 카드 종류 1개당 1칸
   * serials 는 상세 보기에서 이전/다음으로 넘겨 볼 같은 카드군의 전체 시리얼.
   */
  const entries = useMemo(() => entriesFor(tab), [tab, view, tag, play, characters, roles]) // eslint-disable-line react-hooks/exhaustive-deps
  const tabCount = (key) => entriesFor(key).length

  /** 지금 탭에서 고를 수 있는 태그: 시리얼에 직접 단 태그(앞) + 카드군 이름(뒤) */
  const tagOptions = useMemo(() => {
    const custom = new Map()
    const base = []
    for (const g of sectionOf(tab).groups.filter(filterType(tab))) {
      base.push(g.card.name)
      for (const s of serialsOf(g.card)) for (const x of s.tags) custom.set(x, (custom.get(x) ?? 0) + 1)
    }
    return { custom: [...custom.entries()], base: [...new Set(base)].filter((b) => !custom.has(b)) }
  }, [tab, play, characters, roles]) // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => {
    const t = { action: 0, equipment: 0 }
    for (const { card } of play.copies) t[card.type] += 1
    return t
  }, [play])

  const changeTab = (key) => {
    setTab(key)
    setTag(null)
    setOpenIndex(null)
  }
  const changeView = (key) => {
    setView(key)
    setOpenIndex(null)
    if (key !== 'serial') setEditing(false)
  }
  // 덱 편집은 시리얼(개별 카드) 단위로 고르므로 개별 카드 보기로 바꾼다
  const toggleEditing = () => {
    setEditing((v) => !v)
    setView('serial')
    setOpenIndex(null)
  }
  const changeTag = (next) => {
    setTag((cur) => (cur === next ? null : next))
    setOpenIndex(null)
  }

  const close = useCallback(() => setOpenIndex(null), [])
  const open = openIndex != null ? entries[openIndex] : null
  const { min, max } = deck.playerCount
  return (
    <div className="deck-viewer">
      <header className="deck-header">
        <div>
          <h1>{deck.name}</h1>
          {deck.description && <p className="deck-desc">{deck.description}</p>}
        </div>
        <dl className="deck-summary">
          <div>
            <dt>플레이 카드</dt>
            <dd>{play.copies.length}장</dd>
          </div>
          <div>
            <dt>행동 / 장비</dt>
            <dd>
              {totals.action} / {totals.equipment}
            </dd>
          </div>
          <div>
            <dt>캐릭터</dt>
            <dd>{characters.copies.length}장</dd>
          </div>
          <div>
            <dt>역할</dt>
            <dd>{roles.copies.length}장</dd>
          </div>
          <div>
            <dt>인원</dt>
            <dd>{min === max ? `${min}명` : `${min}~${max}명`}</dd>
          </div>
        </dl>
      </header>

      <div className="deck-toolbar">
        <nav className="deck-tabs" role="tablist">
          {TABS.map((t, i) => [
            i > 0 && TABS[i - 1].group !== t.group && <span key={`sep-${t.key}`} className="tab-sep" aria-hidden="true" />,
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? 'active' : ''}
              onClick={() => changeTab(t.key)}
            >
              {t.label} <span className="tab-count">{tabCount(t.key)}</span>
            </button>,
          ])}
        </nav>
        <div className="view-toggle" role="group" aria-label="보기 방식">
          {VIEWS.map((v) => (
            <button key={v.key} className={view === v.key ? 'active' : ''} aria-pressed={view === v.key} onClick={() => changeView(v.key)}>
              {v.label}
            </button>
          ))}
        </div>
        <button className={`edit-toggle ${editing ? 'active' : ''}`} aria-pressed={editing} onClick={toggleEditing} title="카드를 눌러 덱에 넣거나 빼기">
          {editing ? '✓ 편집 끝내기' : '★ 덱 편집'}
        </button>
      </div>
      {editing && (
        <p className="edit-hint">
          덱 편집 중 — 카드를 누르면 덱에 넣거나 뺍니다. <span className="star">★</span> = 덱에 들어감. 필요한 장수보다 많은 시리얼은 <span className="extra-chip">추가</span> 번호로 표시합니다.
        </p>
      )}

      <div className="tag-bar" role="group" aria-label="태그로 거르기">
        <span className="tag-bar-label">태그</span>
        <button className={`tag-chip ${tag === null ? 'active' : ''}`} onClick={() => changeTag(null)}>
          전체
        </button>
        {tagOptions.custom.map(([x, n]) => (
          <button key={x} className={`tag-chip custom ${tag === x ? 'active' : ''}`} onClick={() => changeTag(x)}>
            #{x} <span className="tag-chip-count">{n}</span>
          </button>
        ))}
        {tagOptions.base.map((x) => (
          <button key={x} className={`tag-chip base ${tag === x ? 'active' : ''}`} onClick={() => changeTag(x)}>
            #{x}
          </button>
        ))}
      </div>

      {tab === 'character' && <p className="deck-note">캐릭터 카드는 뽑을 더미에 넣지 않고, 게임 시작 시 플레이어마다 1장씩 배정합니다.</p>}
      {tab === 'role' && (
        <p className="deck-note">
          역할 카드는 덱에 넣지 않고, 게임 시작 시 인원 수에 맞게 나눠 줍니다.
          {deck.roleSetup &&
            ` (${Object.entries(deck.roleSetup)
              .map(([n, r]) => `${n}인: ${r.length}장`)
              .join(' · ')})`}
        </p>
      )}

      <ul className="card-grid">
        {entries.map((e, i) => (
          <li key={e.key}>
            <button
              className={`card-tile ${editing ? (inDeck(e) ? 'picked' : 'unpicked') : ''}`}
              onClick={() => (editing ? onToggleSerial(e.group.card.id, e.serial.serial) : setOpenIndex(i))}
              aria-pressed={editing ? inDeck(e) : undefined}
              aria-label={editing ? `${e.serial.name} ${inDeck(e) ? '덱에서 빼기' : '덱에 넣기'}` : `${view === 'serial' ? e.serial.name : e.group.card.name} 상세 보기`}
            >
              <Card3D
                preview
                previewScale={1}
                previewMaxEdge={190}
                frontImage={e.serial ? mainArtOf(e.serial, mains)?.url : undefined}
                backImage={backImageOf(e.group.card)}
                overlay={<CardFace card={e.group.card} name={view === 'serial' ? e.serial?.name : undefined} faction={e.serial?.faction} compact />}
              />
              {view === 'card' && e.group.copies.length > 1 && <span className="count-badge">×{e.group.copies.length}</span>}
              {view === 'serial' && inDeck(e) && <span className="pick-badge" title="덱에 들어감">★</span>}
              <span className="tile-name">{view === 'serial' ? e.serial.name : e.group.card.name}</span>
              {view === 'serial' ? (
                <span className="tile-serial">
                  {e.serial.serial}
                  {extraNo(e) > 0 && <span className="extra-chip" title="덱에 필요한 장수를 넘는 시리얼">추가 {extraNo(e)}</span>}
                  {e.serial.name !== e.group.card.name && <span className="tile-base">#{e.group.card.name}</span>}
                </span>
              ) : null}
              {(view === 'card' || editing) && (
                <span className={`pick-count ${pickState(e.group)}`} title="선택한 시리얼 / 덱에 필요한 장수">
                  {view === 'card' ? '선택' : e.group.card.name} {e.group.selected.length}/{e.group.copies.length}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {open && (
        <CardDetail
          key={open.group.card.id}
          group={open.group}
          serials={open.serials}
          onToggleSerial={onToggleSerial}
          mains={mains}
          onSetMain={onSetMain}
          initialSerial={open.serial?.serial}
          onClose={close}
          onPrevCard={openIndex > 0 ? () => setOpenIndex(openIndex - 1) : undefined}
          onNextCard={openIndex < entries.length - 1 ? () => setOpenIndex(openIndex + 1) : undefined}
        />
      )}
    </div>
  )
}

/** 이 시리얼이 덱에 들어가는지 */
function inDeck(e) {
  return !!e.serial && e.group.selected.includes(e.serial.serial)
}

/** 덱에 필요한 장수를 넘는 시리얼의 추가 번호 (카드군 시리얼 순서 기준, 필요 장수 안이면 0) */
function extraNo(e) {
  const i = e.serials.findIndex((s) => s.serial === e.serial?.serial)
  return i >= e.group.copies.length ? i - e.group.copies.length + 1 : 0
}

/** 선택 진행 상태: none(0장) / partial(모자람) / done(딱 맞음) / over(넘침) */
function pickState(group) {
  const n = group.selected.length
  const need = group.copies.length
  if (n === 0) return 'none'
  if (n < need) return 'partial'
  return n === need ? 'done' : 'over'
}
