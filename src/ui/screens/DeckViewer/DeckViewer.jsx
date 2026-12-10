import { useMemo, useState, useCallback } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import CardFace from '../../components/CardFace/CardFace.jsx'
import { useEffectLayout, setEffectLayout } from '../../components/CardFace/CardEffect.jsx'
import { expandDeck, serialsOf, copySerialOf, backImageOf } from '../../../content/index.js'
import CardDetail from './CardDetail.jsx'
import { LOC_LABEL } from '../../cardTracker.js'
import './DeckViewer.css'

/** 'deck' 그룹 = 뽑을 더미에 들어가는 플레이 카드, 'extra' 그룹 = 덱 밖에서 따로 쓰는 카드 */
const TABS = [
  { key: 'all', label: '전체', group: 'deck' },
  { key: 'action', label: '행동', group: 'deck' },
  { key: 'equipment', label: '장비', group: 'deck' },
  { key: 'character', label: '캐릭터', group: 'extra' },
  { key: 'role', label: '역할', group: 'extra' },
  { key: 'skill', label: '스킬', group: 'extra' },
  { key: 'bond', label: '결속', group: 'extra' },
  { key: 'status', label: '상태', group: 'extra' },
]
const EXTRA_TABS = ['skill', 'bond', 'status']

/** 개별 카드 = 덱 카드(사본) 1장당 1칸 (뱅! 25장이면 25칸), 카드군 = 같은 효과의 카드 종류 1개당 1칸 */
const VIEWS = [
  { key: 'serial', label: '개별 카드' },
  { key: 'card', label: '카드군' },
]

/**
 * 덱 뷰어.
 *   onAssignSerial 이 없으면 읽기 전용 (일러스트는 넘겨 볼 수 있지만 덱에 저장하지 않음)
 *   track = 게임 중 카드 목록: { loc: Map<copyId, 'discard'|'play'|'hand'>, summary } (cardTracker.js)
 *     → 플레이 카드 탭만, 보이는 곳에 있는 카드는 흐리게 표시하고 카드군마다 남은 장수를 센다
 */
export default function DeckViewer({ deck, onAssignSerial, track }) {
  const effectLayout = useEffectLayout() // 카드 효과 설명을 아이콘 아래/옆에 (정하는 중)
  const [tab, setTab] = useState('all')
  const [view, setView] = useState(track ? 'card' : 'serial')
  const tabs = track ? TABS.filter((t) => t.group === 'deck') : TABS
  /** 카드군에서 아직 보이지 않은(뽑을 더미·남의 손패) 장수 */
  const unseenOf = (group) => group.copies.filter((c) => !track.loc.has(c.copyId)).length
  const [tag, setTag] = useState(null) // 태그 필터 (null = 전체)
  const [openIndex, setOpenIndex] = useState(null)

  const { play, characters, roles, extras } = useMemo(() => expandDeck(deck), [deck])

  const sectionOf = (key) => (key === 'character' ? characters : key === 'role' ? roles : EXTRA_TABS.includes(key) ? extras : play)
  const filterType = (key) => (key === 'action' || key === 'equipment' || EXTRA_TABS.includes(key) ? (g) => g.card.type === key : () => true)

  const hasTag = (s) => !tag || s.allTags.includes(tag)

  /** 탭의 항목 목록. tag 가 있으면 그 태그가 붙은 일러스트를 쓰는 카드만 */
  const entriesFor = (tabKey) => {
    const groups = sectionOf(tabKey).groups.filter(filterType(tabKey))
    return groups.flatMap((group) => {
      const serials = serialsOf(group.card)
      if (view === 'card') {
        const matched = serials.filter(hasTag)
        if (matched.length === 0) return []
        // 카드군 칸의 그림: 첫 사본의 일러스트 (태그로 거르면 그 태그의 첫 일러스트)
        const first = copySerialOf(group.selected[0], group.card)
        return [{ key: group.card.id, group, serials, serial: hasTag(first) ? first : matched[0], copyIndex: null }]
      }
      return group.copies
        .map((copy, i) => ({ key: copy.copyId, copyId: copy.copyId, group, serials, serial: copySerialOf(group.selected[i], group.card), copyIndex: i }))
        .filter((e) => e.serial && hasTag(e.serial))
    })
  }

  /**
   * 화면 항목: { key, group, serials, serial, copyIndex }
   * - 개별 카드: 덱 카드(사본) 1장당 1칸. serial = 그 사본이 쓰는 일러스트 (안 골랐으면 첫 일러스트)
   * - 카드군: 카드 종류 1개당 1칸 (copyIndex = null)
   * serials 는 같은 카드의 전체 일러스트 목록.
   */
  const entries = useMemo(() => entriesFor(tab), [tab, view, tag, play, characters, roles, extras]) // eslint-disable-line react-hooks/exhaustive-deps
  const tabCount = (key) => entriesFor(key).length

  /** 지금 탭에서 고를 수 있는 태그: 묶음 태그(앞, 숫자 = 그 태그 일러스트를 쓰는 덱 카드 수) + 카드군 이름(뒤) */
  const tagOptions = useMemo(() => {
    const custom = new Map()
    const base = []
    for (const g of sectionOf(tab).groups.filter(filterType(tab))) {
      base.push(g.card.name)
      for (const s of serialsOf(g.card)) for (const x of s.tags) if (!custom.has(x)) custom.set(x, 0)
      g.copies.forEach((_, i) => {
        for (const x of copySerialOf(g.selected[i], g.card)?.tags ?? []) custom.set(x, custom.get(x) + 1)
      })
    }
    return { custom: [...custom.entries()], base: [...new Set(base)].filter((b) => !custom.has(b)) }
  }, [tab, play, characters, roles, extras]) // eslint-disable-line react-hooks/exhaustive-deps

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
        {track ? (
          <dl className="deck-summary">
            {[
              ['남은 카드', track.summary.deck + track.summary.otherHands, '뽑을 더미 + 다른 플레이어 손패'],
              ['뽑을 더미', track.summary.deck],
              ['버린 더미', track.summary.discard],
              ['앞에 놓인 카드', track.summary.play],
              ['내 손패', track.summary.hand],
            ].map(([k, v, tip]) => (
              <div key={k} title={tip}>
                <dt>{k}</dt>
                <dd>{v}장</dd>
              </div>
            ))}
          </dl>
        ) : (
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
        )}
      </header>

      <div className="deck-toolbar">
        <nav className="deck-tabs" role="tablist">
          {tabs.map((t, i) => [
            i > 0 && tabs[i - 1].group !== t.group && <span key={`sep-${t.key}`} className="tab-sep" aria-hidden="true" />,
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
        <div className="view-toggle" role="group" aria-label="효과 설명 위치" title="카드 효과 설명을 아이콘 아래 또는 옆에">
          {[
            ['side', '설명 옆'],
            ['below', '설명 아래'],
          ].map(([k, label]) => (
            <button key={k} className={effectLayout === k ? 'active' : ''} aria-pressed={effectLayout === k} onClick={() => setEffectLayout(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="view-toggle" role="group" aria-label="보기 방식">
          {VIEWS.map((v) => (
            <button key={v.key} className={view === v.key ? 'active' : ''} aria-pressed={view === v.key} onClick={() => changeView(v.key)}>
              {v.label}
            </button>
          ))}
        </div>
      </div>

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
      {tab === 'skill' && (
        <p className="deck-note">스킬 카드는 캐릭터마다 1장. 고유 능력과 EX 스킬이 적혀 있고, EX를 쓰면 이 카드를 꺾어 소진합니다 (게임은 소진 상태로 시작하고, 내 차례가 끝날 때 준비 상태로).</p>
      )}
      {tab === 'bond' && (
        <p className="deck-note">결속 카드는 캐릭터 전용 카드입니다. 소유권을 다른 플레이어에게 넘길 수 없고(강탈 등), 플레이 영역을 벗어나면 그 캐릭터의 결속 더미로 돌아갑니다.</p>
      )}
      {tab === 'status' && <p className="deck-note">상태 카드는 공용 상태 카드 더미에 두고, 효과로 플레이어 앞에 놓습니다. 색·태그는 나중에 정합니다.</p>}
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
        {entries.map((e, i) => {
          const where = track && e.copyId ? track.loc.get(e.copyId) : null
          const unseen = track && view === 'card' ? unseenOf(e.group) : null
          return (
          <li key={e.key} className={where || unseen === 0 ? 'is-out' : undefined}>
            <button className="card-tile" onClick={() => setOpenIndex(i)} aria-label={`${e.group.card.name} 상세 보기`}>
              <Card3D
                preview
                previewScale={1}
                previewMaxEdge={190}
                frontImage={e.serial?.url}
                backImage={backImageOf(e.group.card)}
                overlay={<CardFace card={e.group.card} line={view === 'serial' ? e.serial?.line : undefined} faction={e.serial?.faction} compact />}
              />
              {unseen != null ? (
                <span className="count-badge track-badge">
                  {unseen} / {e.group.copies.length}
                </span>
              ) : (
                view === 'card' && e.group.copies.length > 1 && <span className="count-badge">×{e.group.copies.length}</span>
              )}
              {where && <span className="count-badge loc-badge">{LOC_LABEL[where]}</span>}
              {e.serial && (
                <span className="tile-name">{view === 'serial' ? e.group.card.name : `${e.group.card.name} · 일러스트 ${e.serials.length}종`}</span>
              )}
            </button>
          </li>
          )
        })}
      </ul>

      {open && (
        <CardDetail
          key={`${open.group.card.id}${open.copyIndex ?? ''}`}
          group={open.group}
          serials={open.serials}
          copyIndex={open.copyIndex}
          initialSerial={open.serial?.serial}
          onAssign={onAssignSerial && ((index, serial) => onAssignSerial(open.group.card.id, index, serial, open.group.copies.length, open.serials[0]?.serial))}
          onClose={close}
          onPrevCard={openIndex > 0 ? () => setOpenIndex(openIndex - 1) : undefined}
          onNextCard={openIndex < entries.length - 1 ? () => setOpenIndex(openIndex + 1) : undefined}
        />
      )}
    </div>
  )
}
