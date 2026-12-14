import { useEffect, useRef, useState } from 'react'
import GameCard from '../../components/GameCard/GameCard.jsx'
import { skillCardOf, iconOf } from '../../../content/index.js'
import { GLOSSARY } from '../../glossary.js'
import { ApPips } from './Seat.jsx'
import { cardOfCopy, exhaustedInPlay, inactiveInPlay, playerBadges, playerName } from './gameView.js'
import { uiScale } from './uiScale.js'
import { isTouch } from '../../touch.js'

const ROLE_ICON = { leader: '★', guard: '☆', outlaw: '☠', renegade: '◆' }

/** 플레이 영역 정렬 순서: 무기(고정 슬롯) → 장비 → 판정 카드(감옥·다이너마이트) → 결속 → 상태 */
const GROUPS = [
  ['weapon', '무기'],
  ['gear', '장비'],
  ['judge', '판정'],
  ['bond', '결속'],
  ['status', '상태'],
]
function groupOf(card) {
  const slot = card?.equip?.slot
  if (slot === 'weapon') return 'weapon'
  if (slot === 'status') return 'judge'
  if (card?.type === 'status') return 'status'
  if (card?.type === 'bond') return 'bond'
  return 'gear'
}

/**
 * 플레이 영역: 플레이어 앞에 놓인 카드를 종류별로 정렬해 실제 카드로 보여 준다. 무기 자리는 비어 있어도 잡아 둔다.
 *   usable      : copyId → 지금 쓸 수 있으면 true (공격 드론 등)
 *   onCard      : 카드를 눌렀을 때 copyId → void
 *   collapsible : true 면 축소 모드(작은 카드)로 시작, 누르면 확대 모드. 확대 모드에서 카드에 마우스를 올리면 크게 보기
 */
export function PlayArea({ state, db, player, onCard, usable, collapsible = false }) {
  const p = state.players[player]
  const [open, setOpen] = useState(!collapsible)
  const [peek, setPeek] = useState(null) // { copyId, x, y } 크게 보기
  const ref = useRef(null)
  const expanded = open || !collapsible

  // 확대 모드: 바깥을 누르면 축소
  useEffect(() => {
    if (!collapsible || !open) return
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || e.target.closest?.('.pa-peek, .modal-backdrop')) return
      setOpen(false)
      setPeek(null)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [collapsible, open])

  const items = p.inPlay.map((copyId) => ({ copyId, card: cardOfCopy(db, copyId) }))
  const groups = GROUPS.map(([id, label]) => ({ id, label, items: items.filter((x) => groupOf(x.card) === id) })).filter(
    (g) => g.id === 'weapon' || g.items.length,
  )

  const showPeek = (copyId, el) => {
    if (!expanded) return
    const r = el.getBoundingClientRect()
    const k = uiScale() // 화면 좌표 → 배율(zoom) 안 좌표
    setPeek({ copyId, x: (r.left + r.width / 2) / k, y: r.top / k })
  }

  return (
    <div
      ref={ref}
      className={`play-area ${collapsible ? 'is-collapsible' : ''} ${expanded ? 'is-open' : 'is-closed'}`}
      onClick={!expanded ? () => setOpen(true) : undefined}
      role={!expanded ? 'button' : undefined}
      aria-label={!expanded ? '플레이 영역 펼치기' : undefined}
    >
      {groups.map((g) => (
        <section key={g.id} className={`pa-group pa-${g.id}`}>
          <h4>{g.label}</h4>
          <ul>
            {g.id === 'weapon' && !g.items.length && (
              <li className="pa-slot-empty" title="무기가 없으면 사정거리 1">
                <span>맨손</span>
                <small>사정거리 1</small>
              </li>
            )}
            {g.items.map(({ copyId, card }) => {
              const off = inactiveInPlay(state, db, player, copyId)
              const can = usable?.(copyId)
              const timed = (p.timed ?? []).some((x) => x.copyId === copyId)
              const spent = exhaustedInPlay(state, player, copyId)
              return (
                <li key={copyId} className={`play-area-card ${off ? 'is-off' : ''} ${spent ? 'is-spent' : ''} ${can ? 'is-usable' : ''}`}>
                  <button
                    onClick={(e) => {
                      if (!expanded) return
                      e.stopPropagation()
                      onCard?.(copyId)
                    }}
                    onMouseEnter={(e) => !isTouch() && showPeek(copyId, e.currentTarget)}
                    onMouseLeave={() => setPeek((pk) => (pk?.copyId === copyId ? { ...pk, leaving: true } : pk))}
                    aria-label={card.name}
                  >
                    <GameCard copy={db.copiesById.get(copyId)} card={card} compact={!expanded} />
                    {spent && <span className="spent-stamp">소진</span>}
                  </button>
                  {expanded && (off || timed || can) && (
                    <div className="play-area-tags">
                      {off && <span className="tag-off" data-tip={GLOSSARY['없는 것처럼']} data-tip-title="효과 없음">효과 없음</span>}
                      {timed && <span className="tag-timed">다음 차례 끝에 버림</span>}
                      {can && <span className="tag-use">사용 가능</span>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {expanded && peek && <PeekCard db={db} peek={peek} onLeave={() => setPeek(null)} onKeep={() => setPeek((pk) => pk && { ...pk, leaving: false })} />}
    </div>
  )
}

/** 확대 모드에서 마우스를 올린 카드를 크게 (키워드 툴팁 켬). 크게 본 카드 위로 마우스를 옮겨도 유지 */
function PeekCard({ db, peek, onLeave, onKeep }) {
  useEffect(() => {
    if (!peek.leaving) return
    const t = setTimeout(onLeave, 180)
    return () => clearTimeout(t)
  }, [peek, onLeave])
  const vw = window.innerWidth / uiScale()
  const w = Math.min(280, vw * 0.3)
  const h = (w * 880) / 630
  const left = Math.max(w / 2 + 8, Math.min(vw - w / 2 - 8, peek.x))
  const top = Math.max(8, peek.y - h - 12)
  return (
    <div className="pa-peek tips-on" style={{ left, top, '--card-w': `${w}px` }} onMouseEnter={onKeep} onMouseLeave={onLeave}>
      <GameCard copy={db.copiesById.get(peek.copyId)} card={cardOfCopy(db, peek.copyId)} compact={false} />
    </div>
  )
}

/** 플레이어 한 명의 상태 요약 (현황판·플레이어 창 머리): 이름 / 역할 / 생명력 / AP / 손패 / 앞에 놓인 카드를 줄마다 */
export function PlayerSummary({ state, view, db, player, apMax, onCharacter }) {
  const p = view.players[player]
  const role = p.roleCard ? cardOfCopy(db, p.roleCard) : null
  const badges = playerBadges(state, db, player)
  return (
    <div className={`player-summary ${p.alive ? '' : 'is-dead'}`}>
      <button className="pi-char" onClick={onCharacter} title="캐릭터 카드와 스킬 보기">
        <GameCard copy={db.copiesById.get(p.character)} card={cardOfCopy(db, p.character)} />
      </button>
      <div className="pi-body">
        <h3 className="pi-name">
          {playerName(db, p)}
          {state.turn?.player === player && <span className="pi-turn">차례</span>}
          {!p.alive && <span className="pi-dead">전투 불능</span>}
        </h3>
        <dl className="pi-stats">
          <dt>역할</dt>
          <dd>{role ? <span className={`pi-role role-${p.role}`}>{`${ROLE_ICON[p.role]} ${role.name}`}</span> : <span className="pi-unknown">비공개</span>}</dd>
          <dt>생명력</dt>
          <dd className="pi-hp">
            {Array.from({ length: Math.max(p.maxHp, p.hp) }, (_, k) => (
              <span key={k} className={k < p.hp ? 'on' : ''}>♥</span>
            ))}
            <b>{p.hp}/{p.maxHp}</b>
          </dd>
          {p.alive && (
            <>
              <dt>AP</dt>
              <dd><ApPips ap={p.ap ?? 0} max={apMax} /></dd>
            </>
          )}
          <dt>손패</dt>
          <dd>{p.handCount}장</dd>
          <dt>앞에 놓인 카드</dt>
          <dd>{p.inPlay.length}장</dd>
          {badges.length > 0 && (
            <>
              <dt>상태</dt>
              <dd className="seat-badges">
                {badges.map((b) => (
                  <span key={b.key} className={`seat-badge tone-${b.tone}`} data-tip={GLOSSARY[b.tip] ?? b.tip} data-tip-title={b.tip}>
                    {b.icon && iconOf(b.icon) && <img src={iconOf(b.icon)} alt="" />}
                    {b.label}
                  </span>
                ))}
              </dd>
            </>
          )}
        </dl>
      </div>
    </div>
  )
}

/** 모든 플레이어 현황 */
export function StatusBoard({ state, view, db, apMax, onOpen, onCharacter }) {
  return (
    <div className="status-board">
      {state.players.map((sp) => (
        <div key={sp.index} className="status-row">
          <PlayerSummary state={state} view={view} db={db} player={sp.index} apMax={apMax} onCharacter={() => onCharacter(sp.index)} />
          <button className="status-open" onClick={() => onOpen(sp.index)}>
            플레이 영역 보기 →
          </button>
        </div>
      ))}
    </div>
  )
}

/**
 * 캐릭터 카드(덱에서 고른 일러스트) + 스킬 카드(능력·EX 스킬). 글자 속 키워드에 마우스를 올리면 설명이 뜬다.
 */
export function CharacterSheet({ db, characterCopy, player, state }) {
  const char = cardOfCopy(db, characterCopy)
  const skill = char ? skillCardOf(char.id) : null
  const p = player != null ? state?.players[player] : null
  const dead = p && !p.alive
  // 쓰러진 플레이어는 역할이 공개된다
  const role = dead && p.roleCard ? cardOfCopy(db, p.roleCard) : null
  return (
    <div className="character-sheet tips-on">
      <div className={`cs-card ${dead ? 'is-dead' : ''}`}>
        <GameCard copy={db.copiesById.get(characterCopy)} card={char} compact={false} />
        {dead && <span className="cs-dead">전투 불능</span>}
        {role && (
          <span className={`cs-role role-${p.role}`}>
            {ROLE_ICON[p.role]} {role.name}
          </span>
        )}
      </div>
      {skill && (
        <div className="cs-card cs-skill">
          <GameCard copy={null} card={skill} compact={false} />
        </div>
      )}
    </div>
  )
}

/**
 * 내 플레이 영역 띠: 내 캐릭터 카드 옆으로 앞에 놓인 카드를 한 줄로 늘어놓는다 (무기 → 장비 → 판정 → 결속 → 상태).
 * 화살표 버튼으로 접고 편다. 카드가 많아 넘치면 끌어서 좌우로 밀거나, 양옆 버튼으로 한 칸씩 민다 (스크롤바는 숨김).
 * 카드에 마우스를 올리면 크게 보기, 누르면 onCard.
 *   open / onToggle : 펼침 상태 (GameTable 이 가짐 — 내 자리를 눌러도 접고 편다)
 */
export function PlayStrip({ state, db, player, onCard, usable, open, onToggle }) {
  const p = state.players[player]
  const viewRef = useRef(null)
  const rootRef = useRef(null)
  const drag = useRef(null) // { x, left, moved }

  // 띠 폭을 게임 화면에 알려 손패가 띠 오른쪽 남은 자리 가운데에 놓이게 한다 (--strip-w)
  useEffect(() => {
    const el = rootRef.current
    const host = el?.parentElement
    if (!el || !host) return
    // 띠 높이는 내 자리(캐릭터 칸)와 같게 (--seat-h)
    const seat = host.querySelector('.my-dock .seat-self')
    const ro = new ResizeObserver(() => {
      host.style.setProperty('--strip-w', `${el.offsetWidth}px`)
      if (seat) el.style.setProperty('--seat-h', `${seat.offsetHeight}px`)
    })
    ro.observe(el)
    if (seat) ro.observe(seat)
    return () => {
      ro.disconnect()
      host.style.removeProperty('--strip-w')
    }
  }, [])
  const [peek, setPeek] = useState(null)
  const [edge, setEdge] = useState({ left: false, right: false }) // 양옆으로 더 밀 수 있는지

  const items = p.inPlay
    .map((copyId) => ({ copyId, card: cardOfCopy(db, copyId) }))
    .sort((a, b) => GROUPS.findIndex(([g]) => g === groupOf(a.card)) - GROUPS.findIndex(([g]) => g === groupOf(b.card)))
  const hasWeapon = items.some((x) => groupOf(x.card) === 'weapon')

  // 넘치는지 다시 잰다 (카드 수·창 크기가 바뀔 때, 밀 때)
  const measure = () => {
    const el = viewRef.current
    if (!el) return
    setEdge({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 })
  }
  useEffect(() => {
    measure()
    const el = viewRef.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [items.length, open])

  const step = (dir) => {
    const el = viewRef.current
    const card = el?.querySelector('.ps-card')
    if (!el || !card) return
    el.scrollBy({ left: dir * (card.offsetWidth + 8), behavior: 'smooth' })
  }

  // 끌어서 밀기: 조금이라도 움직였으면 그 클릭은 카드 누르기로 치지 않는다
  const onPointerDown = (e) => {
    if (e.button !== 0) return
    drag.current = { x: e.clientX, left: viewRef.current.scrollLeft, moved: false }
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    const dx = (e.clientX - d.x) / uiScale()
    if (Math.abs(dx) > 4) {
      d.moved = true
      setPeek(null)
    }
    if (d.moved) viewRef.current.scrollLeft = d.left - dx
  }
  const endDrag = () => {
    setTimeout(() => (drag.current = null), 0)
  }

  const showPeek = (copyId, el) => {
    if (drag.current?.moved) return
    const r = el.getBoundingClientRect()
    const k = uiScale()
    setPeek({ copyId, x: (r.left + r.width / 2) / k, y: r.top / k })
  }

  return (
    <div ref={rootRef} className={`play-strip ${open ? 'is-open' : 'is-closed'}`} data-keep-hand>
      <button className="ps-toggle" onClick={onToggle} aria-label={open ? '플레이 영역 접기' : '플레이 영역 펼치기'} aria-expanded={open}>
        {open ? '‹' : '›'}
        {!open && <span className="ps-count">{p.inPlay.length}</span>}
      </button>
      {open && (
        <div className="ps-body">
          {edge.left && (
            <button className="ps-step left" onClick={() => step(-1)} aria-label="왼쪽으로">
              ‹
            </button>
          )}
          <ul
            ref={viewRef}
            className="ps-view"
            onScroll={measure}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerLeave={endDrag}
          >
            {!hasWeapon && (
              <li className="ps-card ps-empty" title="무기가 없으면 사정거리 1">
                <span>맨손</span>
                <small>사정거리 1</small>
              </li>
            )}
            {items.map(({ copyId, card }) => {
              const off = inactiveInPlay(state, db, player, copyId)
              const can = usable?.(copyId)
              return (
                <li key={copyId} className={`ps-card ${off ? 'is-off' : ''} ${exhaustedInPlay(state, player, copyId) ? 'is-spent' : ''} ${can ? 'is-usable' : ''}`}>
                  <button
                    onClick={() => !drag.current?.moved && onCard?.(copyId)}
                    onMouseEnter={(e) => !isTouch() && showPeek(copyId, e.currentTarget)}
                    onMouseLeave={() => setPeek((pk) => (pk?.copyId === copyId ? { ...pk, leaving: true } : pk))}
                    aria-label={card.name}
                    draggable={false}
                  >
                    <GameCard copy={db.copiesById.get(copyId)} card={card} compact />
                    {exhaustedInPlay(state, player, copyId) && <span className="spent-stamp">소진</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          {edge.right && (
            <button className="ps-step right" onClick={() => step(1)} aria-label="오른쪽으로">
              ›
            </button>
          )}
        </div>
      )}
      {open && peek && <PeekCard db={db} peek={peek} onLeave={() => setPeek(null)} onKeep={() => setPeek((pk) => pk && { ...pk, leaving: false })} />}
    </div>
  )
}
