import { useCallback, useMemo, useState } from 'react'
import { expandDeck, serialsOf, copySerialOf } from '../../../content/index.js'
import { cardTagOf } from '../../labels.js'
import CardDetail from './CardDetail.jsx'
import './GameCardList.css'

const FILTERS = [
  { key: 'all', label: '전체' },
  { key: 'action', label: '행동' },
  { key: 'equipment', label: '장비' },
]
/** 종류 태그 색: 행동 = 갈색, 장착 = 파란색, 일시적 = 녹색 (뱅! 카드 색) */
const TAG_CLASS = { 행동: 'tag-action', 장착: 'tag-equip', 일시적: 'tag-temp' }

/**
 * 게임 중 카드 목록: 카드 종류마다 한 줄. 줄을 누르면 그 카드의 개별 카드(사본마다 지정한 일러스트)를 펼친다.
 * 개별 카드를 누르면 크게 본다. 이 게임의 덱 구성만 보여 준다 (카드가 지금 어디 있는지는 표시하지 않음).
 */
export default function GameCardList({ deck }) {
  const [filter, setFilter] = useState('all')
  const [expanded, setExpanded] = useState(() => new Set())
  const [open, setOpen] = useState(null) // { key, copyIndex }
  const { play } = useMemo(() => expandDeck(deck), [deck])

  const rows = useMemo(
    () =>
      play.groups
        .map((group) => {
          const copies = group.copies.map((c, i) => ({ copyId: c.copyId, index: i, serial: copySerialOf(group.selected[i], group.card) }))
          const serials = serialsOf(group.card)
          return { key: group.card.id, group, serials, art: copies[0]?.serial ?? serials[0], copies, total: copies.length }
        })
        .sort((a, b) => (a.group.card.type === b.group.card.type ? (a.group.card.code ?? '').localeCompare(b.group.card.code ?? '') : a.group.card.type === 'action' ? -1 : 1)),
    [play],
  )
  const shown = rows.filter((r) => filter === 'all' || r.group.card.type === filter)
  const toggle = (key) =>
    setExpanded((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const allOpen = shown.length > 0 && shown.every((r) => expanded.has(r.key))
  const toggleAll = () => setExpanded(allOpen ? new Set() : new Set(shown.map((r) => r.key)))

  // 크게 보기: 펼친 순서대로 이전·다음 카드
  const flat = shown.flatMap((r) => r.copies.map((c) => ({ row: r, copy: c })))
  const openAt = open ? flat.findIndex((x) => x.row.key === open.key && x.copy.index === open.copyIndex) : -1
  const cur = openAt >= 0 ? flat[openAt] : null
  const close = useCallback(() => setOpen(null), [])
  const go = (k) => setOpen({ key: flat[k].row.key, copyIndex: flat[k].copy.index })

  return (
    <div className="deck-tracker">
      <header className="dt-head">
        <h1>카드 목록</h1>
        <span className="dt-total">{rows.reduce((n, r) => n + r.total, 0)}장</span>
      </header>

      <div className="dt-tools">
        <div className="dt-filters" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} className={filter === f.key ? 'is-on' : ''} onClick={() => setFilter(f.key)}>
              {f.label}
              <small>{rows.filter((r) => f.key === 'all' || r.group.card.type === f.key).reduce((n, r) => n + r.total, 0)}</small>
            </button>
          ))}
        </div>
        <div className="dt-right">
          <button className="dt-all" onClick={toggleAll}>
            {allOpen ? '모두 접기' : '모두 펼치기'}
          </button>
        </div>
      </div>

      <ol className="dt-list">
        {shown.map((r) => {
          const tag = cardTagOf(r.group.card)
          const isOpen = expanded.has(r.key)
          return (
            <li key={r.key} className={`dt-group ${isOpen ? 'is-open' : ''}`}>
              <button className="dt-row" onClick={() => toggle(r.key)} aria-expanded={isOpen}>
                <span className="dt-art" style={r.art?.url ? { backgroundImage: `url("${r.art.url}")` } : undefined} />
                <span className={`dt-tag ${TAG_CLASS[tag] ?? ''}`}>{tag}</span>
                <span className="dt-name">{r.group.card.name}</span>
                <span className="dt-count">
                  <b>{r.total}</b>
                  <small>장</small>
                </span>
                <span className="dt-caret" aria-hidden="true" />
              </button>
              {isOpen && (
                <ol className="dt-copies">
                  {r.copies.map((c) => (
                    <li key={c.copyId}>
                      <button className="dt-copy" onClick={() => setOpen({ key: r.key, copyIndex: c.index })} aria-label={`${r.group.card.name} ${c.index + 1}번 크게 보기`}>
                        <span className="dt-art" style={c.serial?.url ? { backgroundImage: `url("${c.serial.url}")` } : undefined} />
                        <span className="dt-no">#{String(c.index + 1).padStart(2, '0')}</span>
                        <span className="dt-line">
                          {c.serial?.labelName ?? r.group.card.name}
                          {c.serial?.serial && <small>{c.serial.serial}</small>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          )
        })}
      </ol>

      {cur && (
        <CardDetail
          key={`${cur.row.key}${cur.copy.index}`}
          group={cur.row.group}
          serials={cur.row.serials}
          copyIndex={cur.copy.index}
          initialSerial={cur.copy.serial?.serial}
          onClose={close}
          onPrevCard={openAt > 0 ? () => go(openAt - 1) : undefined}
          onNextCard={openAt < flat.length - 1 ? () => go(openAt + 1) : undefined}
        />
      )}
    </div>
  )
}
