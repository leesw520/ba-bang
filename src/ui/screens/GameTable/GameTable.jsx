import { useEffect, useMemo, useRef, useState } from 'react'
import { actorOf, viewFor } from '../../../engine/index.js'
import { backImageOf } from '../../../content/index.js'
import GameCard from '../../components/GameCard/GameCard.jsx'
import Hand, { cardWidthFor } from './Hand.jsx'
import Seat from './Seat.jsx'
import { cardOfCopy, describePending, distanceInfo, groupActions, playerName, seatPositions } from './gameView.js'
import './GameTable.css'

const PHASE_LABEL = { start: '턴 시작', draw: '뽑기 단계', play: '사용 단계', over: '게임 끝' }
const TEAM_LABEL = { leader: '보안관 팀 (보안관·부관)', outlaw: '무법자', renegade: '배신자' }

/**
 * 게임 테이블. 혼자서 모든 자리를 조작하는 시험용(핫시트) 화면.
 * 화면에는 viewFor 로 걸러진 정보만 그린다 — 시점 플레이어의 손패·역할, 다른 사람은 손패 장수·공개된 정보만.
 *   g : useGame() 결과
 */
export default function GameTable({ g, mains }) {
  const { state, db, actions, act, error, clearError } = g
  const n = state.players.length

  // ── 시점 ──
  const [viewMode, setViewMode] = useState('auto') // 'auto' | 'all' | 플레이어 번호
  const actor = actorOf(state)
  const me = typeof viewMode === 'number' ? viewMode : (actor ?? state.turn.player)
  const view = useMemo(() => viewFor(state, viewMode === 'all' ? null : me), [state, me, viewMode])
  const canAct = actor === me && !state.winner
  const ga = useMemo(() => groupActions(canAct ? actions : []), [actions, canAct])
  const top = state.pending.at(-1) ?? null
  const myView = view.players[me]

  // ── 조작 상태 (게임 상태가 바뀌면 초기화) ──
  const [selected, setSelected] = useState(null)
  const [discardMode, setDiscardMode] = useState(false)
  const [discardSel, setDiscardSel] = useState([])
  const [cardPick, setCardPick] = useState(null) // { copyId, target, options }
  const [showLog, setShowLog] = useState(true)
  const [zoom, setZoom] = useState(null) // 크게 볼 사본 id
  useEffect(() => {
    setSelected(null)
    setDiscardMode(false)
    setDiscardSel([])
    setCardPick(null)
  }, [state])

  // ── 판정·피해 알림 (새로 생긴 로그만) ──
  const [toast, setToast] = useState(null)
  const [flashes, setFlashes] = useState({})
  const prevLog = useRef(state.log.length)
  useEffect(() => {
    const fresh = state.log.length > prevLog.current ? state.log.slice(prevLog.current) : []
    prevLog.current = state.log.length
    const check = fresh.filter((e) => e.t === 'check').at(-1)
    if (check) setToast({ ...check, key: check.n })
    const hit = {}
    for (const e of fresh) {
      if (e.t === 'damage') hit[e.player] = 'hit'
      if (e.t === 'heal') hit[e.player] = hit[e.player] ?? 'heal'
    }
    if (Object.keys(hit).length) {
      setFlashes(hit)
      const t = setTimeout(() => setFlashes({}), 900)
      return () => clearTimeout(t)
    }
  }, [state])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const playBack = useMemo(() => {
    for (const c of db.copiesById.values()) {
      const card = db.cardsById.get(c.card)
      if (card && card.type !== 'character' && card.type !== 'role') return backImageOf(card)
    }
    return null
  }, [db])

  // ── 지금 할 일 ──
  const responding = canAct && top && top.type !== 'store'
  const storePick = canAct && top?.type === 'store'
  const phase = state.turn?.phase
  const drawing = canAct && !top && phase === 'draw'
  const playing = canAct && !top && phase === 'play'
  const excess = Math.max(0, (myView.hand?.length ?? 0) - myView.hp)

  const selOpts = (selected && ga.plays.get(selected)) || []
  const selNoTarget = selOpts.find((a) => a.target == null)
  const targetSet = new Set(selOpts.filter((a) => a.target != null).map((a) => a.target))

  const handCards = (myView.hand ?? []).map((copyId) => ({ copyId, copy: db.copiesById.get(copyId), card: cardOfCopy(db, copyId) }))

  const stateOf = (copyId) => {
    if (!canAct) return 'idle'
    if (discardMode) return discardSel.includes(copyId) ? 'selected' : 'playable'
    if (responding) return ga.responses.has(copyId) ? 'playable' : 'disabled'
    if (playing) return selected === copyId ? 'selected' : ga.plays.has(copyId) ? 'playable' : 'disabled'
    return 'idle'
  }

  const onCardClick = (copyId) => {
    clearError()
    if (!canAct) return setZoom(copyId)
    if (discardMode) {
      setDiscardSel((cur) => (cur.includes(copyId) ? cur.filter((x) => x !== copyId) : cur.length < excess ? [...cur, copyId] : cur))
      return
    }
    if (responding) {
      if (ga.responses.has(copyId)) act(ga.responses.get(copyId))
      return
    }
    if (playing) {
      if (!ga.plays.has(copyId)) return setZoom(copyId)
      if (selected === copyId) {
        if (selNoTarget) act(selNoTarget)
        else setSelected(null)
        return
      }
      setSelected(copyId)
      return
    }
    setZoom(copyId)
  }

  const onSeatPick = (idx) => {
    const opts = selOpts.filter((a) => a.target === idx)
    if (!opts.length) return
    if (opts.some((a) => a.targetCard != null)) setCardPick({ copyId: selected, target: idx, options: opts })
    else act(opts[0])
  }

  const endTurn = () => {
    clearError()
    if (excess > 0) {
      setSelected(null)
      setDiscardMode(true)
    } else act({ type: 'END_TURN', player: me, discard: [] })
  }

  // ── 안내 문구와 버튼 ──
  let prompt = null
  let buttons = []
  if (state.winner) {
    prompt = '게임이 끝났습니다.'
  } else if (!canAct) {
    prompt = `${playerName(db, state.players[actor])}의 행동을 기다리는 중 (시점 고정: P${me + 1})`
  } else if (storePick) {
    prompt = describePending(db, state, top)
  } else if (responding) {
    prompt = describePending(db, state, top)
    buttons = [{ label: top.type === 'duel' ? '포기 (생명력 −1)' : '막지 않음 (생명력 −1)', onClick: () => act(ga.pass), danger: true }]
  } else if (drawing) {
    prompt = '카드 2장을 뽑으세요 (가운데 덱을 눌러도 됩니다)'
    buttons = [{ label: '카드 2장 뽑기', onClick: () => act(ga.draw), primary: true }]
  } else if (discardMode) {
    prompt = `손패가 생명력보다 많습니다. 버릴 카드 ${excess}장을 고르세요 (${discardSel.length}/${excess})`
    buttons = [
      {
        label: '버리고 턴 종료',
        primary: true,
        disabled: discardSel.length !== excess,
        onClick: () => act({ type: 'END_TURN', player: me, discard: discardSel }),
      },
      { label: '취소', onClick: () => setDiscardMode(false) },
    ]
  } else if (playing && selected) {
    const card = cardOfCopy(db, selected)
    if (selNoTarget) {
      prompt = `${card.name}: ${card.text}`
      buttons = [
        { label: card.type === 'equipment' ? '앞에 놓기' : '사용', onClick: () => act(selNoTarget), primary: true },
        { label: '취소', onClick: () => setSelected(null) },
      ]
    } else {
      prompt = `${card.name} — 빛나는 플레이어 중 대상을 고르세요`
      buttons = [{ label: '취소', onClick: () => setSelected(null) }]
    }
  } else if (playing) {
    const shots = state.turn.shotsUsed
    prompt = `쓸 카드를 고르거나 턴을 끝내세요${shots ? ` (이번 턴 뱅! ${shots}장 사용)` : ''}`
    buttons = [{ label: excess ? `턴 종료 (${excess}장 버려야 함)` : '턴 종료', onClick: endTurn }]
  }

  const positions = seatPositions(n, me)
  const discardTop = view.discard.at(-1)

  const cardW = cardWidthFor(window.innerWidth)

  return (
    <div className="game-table" style={{ '--card-w': `${cardW}px`, '--card-h': `${Math.round((cardW * 880) / 630)}px` }}>
      <div className="table-toolbar">
        <label>
          시점
          <select
            value={String(viewMode)}
            onChange={(e) => {
              const v = e.target.value
              setViewMode(v === 'auto' || v === 'all' ? v : Number(v))
            }}
          >
            <option value="auto">자동 (행동할 플레이어)</option>
            {state.players.map((p) => (
              <option key={p.index} value={p.index}>
                {playerName(db, p)} 고정
              </option>
            ))}
            <option value="all">전체 공개 (디버그)</option>
          </select>
        </label>
        <button onClick={g.undo} disabled={!g.canUndo} title="바로 전 행동 취소">
          ↶ 되돌리기
        </button>
        <button onClick={g.restart} title="같은 덱·인원·시드로 처음부터">
          ⟳ 같은 시드로 다시
        </button>
        <button onClick={g.quit}>설정으로</button>
        <span className="toolbar-seed">시드 {state.seed}</span>
        <button className={showLog ? 'active' : ''} onClick={() => setShowLog((v) => !v)}>
          로그
        </button>
      </div>

      <div className={`table-area ${showLog ? 'with-log' : ''}`}>
        <div className="felt" />

        {state.players.map((sp) => {
          if (sp.index === me) return null
          const p = view.players[sp.index]
          const pos = positions[sp.index]
          const d = sp.alive && state.players[me].alive ? distanceInfo(state, db, me, sp.index) : null
          return (
            <Seat
              key={sp.index}
              p={p}
              db={db}
              mains={mains}
              back={playBack}
              isTurn={state.turn?.player === sp.index}
              isActor={actor === sp.index}
              distance={d?.distance}
              inRange={d && d.distance <= d.range}
              targetable={playing && targetSet.has(sp.index)}
              onPick={() => onSeatPick(sp.index)}
              flash={flashes[sp.index]}
              style={{ left: `clamp(115px, ${pos.left}%, calc(100% - 115px))`, top: `clamp(60px, ${pos.top}%, calc(100% - 60px))` }}
            />
          )
        })}

        <div className="table-center">
          <div className="turn-info">
            <strong>{state.turn?.number}턴</strong> · {playerName(db, state.players[state.turn.player])} · {PHASE_LABEL[phase] ?? phase}
          </div>
          <div className="piles">
            <button
              className={`pile deck-pile ${drawing ? 'can-draw' : ''}`}
              onClick={drawing ? () => act(ga.draw) : undefined}
              disabled={!drawing}
              title={drawing ? '카드 2장 뽑기' : '뽑을 더미'}
            >
              <span className="pile-stack">
                {view.deckCount === 0 && <div className="pile-empty">비었음</div>}
                {[3, 2, 1]
                  .filter((k) => view.deckCount >= k)
                  .map((k) => (
                    <div key={k} className={`game-card face-down stack-${k}`}>
                      {playBack ? <img src={playBack} alt="" draggable={false} /> : <div className="game-card-blank" />}
                    </div>
                  ))}
              </span>
              <span className="pile-label">덱 {view.deckCount}장</span>
            </button>
            <button className="pile discard-pile" onClick={discardTop ? () => setZoom(discardTop) : undefined} title="버림 더미 맨 위 카드">
              <span className="pile-stack">
                {discardTop ? (
                  <GameCard copy={db.copiesById.get(discardTop)} card={cardOfCopy(db, discardTop)} mains={mains} />
                ) : (
                  <div className="pile-empty">버림 더미</div>
                )}
              </span>
              <span className="pile-label">버림 {view.discard.length}장</span>
            </button>
          </div>
          {top && !canAct && <div className="pending-info">{describePending(db, state, top)}</div>}
        </div>

        <Seat
          p={myView}
          db={db}
          mains={mains}
          back={playBack}
          self
          isTurn={state.turn?.player === me}
          isActor={actor === me}
          flash={flashes[me]}
        />

        {toast && (
          <div key={toast.key} className={`check-toast ${toast.ok ? 'ok' : 'fail'}`}>
            {toast.copyId && <GameCard copy={db.copiesById.get(toast.copyId)} card={cardOfCopy(db, toast.copyId)} mains={mains} />}
            <p>{toast.msg}</p>
          </div>
        )}
      </div>

      {showLog && <LogPanel log={state.log} />}

      <div className="prompt-bar" role="status">
        {error && <p className="prompt-error">{error}</p>}
        {prompt && <p className="prompt-text">{prompt}</p>}
        {buttons.length > 0 && (
          <div className="prompt-buttons">
            {buttons.map((b) => (
              <button key={b.label} className={`${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`} disabled={b.disabled} onClick={b.onClick}>
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <Hand cards={handCards} stateOf={stateOf} onCardClick={onCardClick} pinned={discardMode} mains={mains} />

      {storePick && (
        <Modal title={`${top.label}: 가져갈 카드 1장`}>
          <div className="modal-cards">
            {top.revealed.map((copyId) => (
              <button key={copyId} className="modal-card" onClick={() => act({ type: 'RESPOND', player: me, copyId })}>
                <GameCard copy={db.copiesById.get(copyId)} card={cardOfCopy(db, copyId)} mains={mains} compact={false} />
              </button>
            ))}
          </div>
        </Modal>
      )}

      {cardPick && (
        <Modal title={`${cardOfCopy(db, cardPick.copyId).name} → ${playerName(db, state.players[cardPick.target])}: 카드 고르기`} onClose={() => setCardPick(null)}>
          <div className="modal-cards">
            {cardPick.options.map((a) =>
              a.targetCard === 'hand' ? (
                <button key="hand" className="modal-card" onClick={() => act(a)}>
                  <div className="game-card face-down">{playBack ? <img src={playBack} alt="" /> : <div className="game-card-blank" />}</div>
                  <span>손패에서 무작위 1장 ({view.players[cardPick.target].handCount}장)</span>
                </button>
              ) : (
                <button key={a.targetCard} className="modal-card" onClick={() => act(a)}>
                  <GameCard copy={db.copiesById.get(a.targetCard)} card={cardOfCopy(db, a.targetCard)} mains={mains} compact={false} />
                </button>
              ),
            )}
          </div>
        </Modal>
      )}

      {zoom && (
        <Modal onClose={() => setZoom(null)}>
          <div className="zoom-card">
            <GameCard copy={db.copiesById.get(zoom)} card={cardOfCopy(db, zoom)} mains={mains} compact={false} />
          </div>
        </Modal>
      )}

      {state.winner && (
        <Modal title={`${TEAM_LABEL[state.winner.team] ?? state.winner.team} 승리!`}>
          <ul className="result-list">
            {state.players.map((p) => (
              <li key={p.index} className={state.winner.players.includes(p.index) ? 'won' : ''}>
                <span>{playerName(db, p)}</span>
                <span>{cardOfCopy(db, p.roleCard)?.name}</span>
                <span>{p.alive ? `생존 (${p.hp}/${p.maxHp})` : '탈락'}</span>
              </li>
            ))}
          </ul>
          <div className="prompt-buttons">
            <button className="primary" onClick={g.restart}>
              같은 시드로 다시
            </button>
            <button onClick={g.quit}>새 게임 설정</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        {title && <h2>{title}</h2>}
        {children}
        {onClose && (
          <button className="modal-close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        )}
      </div>
    </div>
  )
}

function LogPanel({ log }) {
  const ref = useRef(null)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [log.length])
  return (
    <aside className="log-panel" ref={ref} aria-label="게임 로그">
      {log.map((e) => (
        <p key={e.n} className={`log-${e.t}`}>
          {e.msg}
        </p>
      ))}
    </aside>
  )
}
