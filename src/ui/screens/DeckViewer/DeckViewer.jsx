import { useMemo, useState, useCallback } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import { expandDeck, frontOf, backImageOf } from '../../../content/index.js'
import { TYPE_LABEL, suitRankOf, isRedSuit } from '../../labels.js'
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

const VIEWS = [
  { key: 'card', label: '카드별' },
  { key: 'serial', label: '시리얼별' },
]

export default function DeckViewer({ deck }) {
  const [tab, setTab] = useState('all')
  const [view, setView] = useState('card')
  const [openIndex, setOpenIndex] = useState(null)

  const { play, characters, roles } = useMemo(() => expandDeck(deck), [deck])

  const sectionOf = (key) => (key === 'character' ? characters : key === 'role' ? roles : play)
  const filterType = (key) => (key === 'action' || key === 'equipment' ? (e) => e.card.type === key : () => true)

  /**
   * 화면 항목: { key, card, print, prints }
   * - 카드별: 같은 카드를 묶고, prints 는 그 카드의 모든 시리얼
   * - 시리얼별: 실물 카드 1장씩, prints 는 상세 보기에서 다른 시리얼로 넘겨 볼 수 있게 같은 카드의 전체 시리얼
   */
  const entries = useMemo(() => {
    const section = sectionOf(tab)
    const groups = section.groups.filter(filterType(tab))
    if (view === 'card') return groups.map((g) => ({ key: g.card.id, card: g.card, print: g.prints[0], prints: g.prints }))
    const printsOf = new Map(groups.map((g) => [g.card.id, g.prints]))
    return section.items
      .filter(filterType(tab))
      .map(({ print, card }) => ({ key: print.serial, card, print, prints: printsOf.get(card.id) }))
  }, [tab, view, play, characters, roles])

  const tabCount = (key) => {
    const section = sectionOf(key)
    return view === 'card' ? section.groups.filter(filterType(key)).length : section.items.filter(filterType(key)).length
  }

  const totals = useMemo(() => {
    const t = { action: 0, equipment: 0 }
    for (const { card } of play.items) t[card.type] += 1
    return t
  }, [play])

  const changeTab = (key) => {
    setTab(key)
    setOpenIndex(null)
  }
  const changeView = (key) => {
    setView(key)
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
            <dd>{play.items.length}장</dd>
          </div>
          <div>
            <dt>행동 / 장비</dt>
            <dd>
              {totals.action} / {totals.equipment}
            </dd>
          </div>
          <div>
            <dt>캐릭터</dt>
            <dd>{characters.items.length}장</dd>
          </div>
          <div>
            <dt>역할</dt>
            <dd>{roles.items.length}장</dd>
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
            <button className="card-tile" onClick={() => setOpenIndex(i)} aria-label={`${e.card.name} 상세 보기`}>
              <Card3D preview previewScale={1} previewMaxEdge={190} frontImage={frontOf(e.print).url} backImage={backImageOf(e.card)} />
              {view === 'card' && e.prints.length > 1 && <span className="count-badge">×{e.prints.length}</span>}
              <span className="tile-name">{e.card.name}</span>
              {view === 'serial' ? (
                <span className="tile-serial">
                  {e.print.serial}
                  {e.print.suit && <b className={`suit ${isRedSuit(e.print.suit) ? 'red' : ''}`}>{suitRankOf(e.print)}</b>}
                </span>
              ) : (
                <span className={`type-chip type-${e.card.type}`}>{TYPE_LABEL[e.card.type]}</span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {open && (
        <CardDetail
          card={open.card}
          prints={open.prints}
          initialSerial={open.print.serial}
          onClose={close}
          onPrev={openIndex > 0 ? () => setOpenIndex(openIndex - 1) : undefined}
          onNext={openIndex < entries.length - 1 ? () => setOpenIndex(openIndex + 1) : undefined}
        />
      )}
    </div>
  )
}
