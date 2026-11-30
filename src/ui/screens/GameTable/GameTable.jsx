import { useEffect, useMemo, useRef, useState } from 'react'
import { actorOf, viewFor } from '../../../engine/index.js'
import { backImageOf } from '../../../content/index.js'
import GameCard from '../../components/GameCard/GameCard.jsx'
import Hand, { cardWidthFor } from './Hand.jsx'
import Seat from './Seat.jsx'
import TargetArrow from '../../components/TargetArrow/TargetArrow.jsx'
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
  const [inspect, setInspect] = useState(null) // 손패에서 눌러 크게 보는 카드 (사용/취소 고르기)
  const [confirm, setConfirm] = useState(null) // 되돌릴 수 없는 행동 확인 { copyId, target?, detail?, action }
  const [lowerSignal, setLowerSignal] = useState(0) // 바뀔 때마다 손패를 내림
  useEffect(() => {
    setSelected(null)
    setDiscardMode(false)
    setDiscardSel([])
    setCardPick(null)
    setInspect(null)
    setConfirm(null)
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
  const targetSet = new Set(selOpts.filter((a) => a.target != null).map((a) => a.target))

  const handCards = (myView.hand ?? []).map((copyId) => ({ copyId, copy: db.copiesById.get(copyId), card: cardOfCopy(db, copyId) }))

  const stateOf = (copyId) => {
    if (!canAct) return 'idle'
    if (discardMode) return discardSel.includes(copyId) ? 'selected' : 'playable'
    if (responding) return ga.responses.has(copyId) ? 'playable' : 'disabled'
    if (playing) return selected === copyId ? 'selected' : ga.plays.has(copyId) ? 'playable' : 'disabled'
    return 'idle'
  }

  /** 손패 카드 누름: 바로 쓰지 않고 크게 보여 주고 사용/취소를 묻는다 */
  const onCardClick = (copyId) => {
    clearError()
    if (!canAct) return setZoom(copyId)
    if (discardMode) {
      setDiscardSel((cur) => (cur.includes(copyId) ? cur.filter((x) => x !== copyId) : cur.length < excess ? [...cur, copyId] : cur))
      return
    }
    if (responding || playing) {
      setSelected(null)
      setInspect(copyId)
      return
    }
    setZoom(copyId)
  }

  /** 크게 본 카드를 지금 쓸 수 있는지 */
  const inspectUsable = inspect != null && ((responding && ga.responses.has(inspect)) || (playing && ga.plays.has(inspect)))

  /** 크게 본 카드에서 "사용": 대상이 필요하면 대상 고르기로, 아니면 한 번 더 확인 */
  const useInspected = () => {
    const copyId = inspect
    setInspect(null)
    if (responding) return setConfirm({ copyId, detail: '대응으로 냅니다', action: ga.responses.get(copyId) })
    const opts = ga.plays.get(copyId) ?? []
    const noTarget = opts.find((a) => a.target == null)
    if (opts.some((a) => a.target != null)) {
      setSelected(copyId)
      setLowerSignal((n) => n + 1)
      return
    }
    if (noTarget) setConfirm({ copyId, action: noTarget })
  }

  const onSeatPick = (idx) => {
    const opts = selOpts.filter((a) => a.target === idx)
    if (!opts.length) return
    if (opts.some((a) => a.targetCard != null)) setCardPick({ copyId: selected, target: idx, options: opts })
    else setConfirm({ copyId: selected, target: idx, action: opts[0] })
  }

  /** 대상 카드까지 고른 뒤 (강탈!·캣 벌로우) 한 번 더 확인 */
  const onCardPickChoose = (a) => {
    const detail = a.targetCard === 'hand' ? '손패에서 무작위 1장' : cardOfCopy(db, a.targetCard)?.name
    setConfirm({ copyId: cardPick.copyId, target: cardPick.target, detail, action: a })
    setCardPick(null)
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
    prompt = `${describePending(db, state, top)} — 손패를 펼쳐 낼 카드를 고르세요`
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
    prompt = `${card.name} — 빛나는 플레이어 중 대상을 고르세요`
    buttons = [{ label: '취소', onClick: () => setSelected(null) }]
  } else if (playing) {
    const shots = state.turn.shotsUsed
    prompt = `쓸 카드를 고르거나 턴을 끝내세요${shots ? ` (이번 턴 뱅! ${shots}장 사용)` : ''}`
    buttons = [{ label: excess ? `턴 종료 (${excess}장 버려야 함)` : '턴 종료', onClick: endTurn }]
  }

  const positions = seatPositions(n, me)
  const discardTop = view.discard.at(-1)

  const cardW = cardWidthFor(window.innerWidth)
  // 대상 고르는 중: 쓰려는 카드를 손패 앞 가운데에 꺼내 놓고, 좌석 말고는 어둡게 가린다
  const targeting = playing && selected && targetSet.size > 0 && !confirm && !cardPick

  return (
    <div className={`game-table ${targeting ? 'targeting' : ''}`} style={{ '--card-w': `${cardW}px`, '--card-h': `${Math.round((cardW * 880) / 630)}px` }}>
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

      <div className="prompt-bar" role="status" data-keep-hand>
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

      <Hand
        cards={handCards.filter((c) => !(targeting && c.copyId === selected))}
        stateOf={stateOf}
        onCardClick={onCardClick}
        pinned={discardMode}
        lowerSignal={lowerSignal}
        mains={mains}
      />

      {targeting && (
        <>
          <div className="target-dim" aria-hidden="true" />
          <div className="staged-card" id="staged-card">
            <GameCard copy={db.copiesById.get(selected)} card={cardOfCopy(db, selected)} mains={mains} compact={false} />
          </div>
          <TargetArrow fromSelector="#staged-card" targetSelector=".seat.is-targetable" />
        </>
      )}

      {inspect && (
        <Modal onClose={() => setInspect(null)}>
          <div className="inspect">
            <div className="zoom-card">
              <GameCard copy={db.copiesById.get(inspect)} card={cardOfCopy(db, inspect)} mains={mains} compact={false} />
            </div>
            {!inspectUsable && <p className="inspect-note">지금은 쓸 수 없는 카드입니다.</p>}
            <div className="choice-buttons">
              {inspectUsable && (
                <button className="btn-confirm" onClick={useInspected}>
                  {cardOfCopy(db, inspect)?.type === 'equipment' && !responding ? '앞에 놓기' : '사용'}
                </button>
              )}
              <button className="btn-cancel" onClick={() => setInspect(null)}>
                {inspectUsable ? '취소' : '닫기'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal onClose={() => setConfirm(null)}>
          <div className="confirm">
            <div className="confirm-card">
              <GameCard copy={db.copiesById.get(confirm.copyId)} card={cardOfCopy(db, confirm.copyId)} mains={mains} compact={false} />
            </div>
            <div className="confirm-body">
              <h2>
                {cardOfCopy(db, confirm.copyId)?.name}
                {confirm.target != null && <> → {playerName(db, state.players[confirm.target])}</>}
              </h2>
              {confirm.detail && <p className="confirm-detail">{confirm.detail}</p>}
              <p className="confirm-warn">사용하면 되돌릴 수 없습니다. 정말 사용할까요?</p>
              <div className="choice-buttons">
                <button
                  className="btn-confirm"
                  onClick={() => {
                    const a = confirm.action
                    setConfirm(null)
                    act(a)
                  }}
                >
                  사용하기
                </button>
                <button className="btn-cancel" onClick={() => setConfirm(null)}>
                  취소
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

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
                <button key="hand" className="modal-card" onClick={() => onCardPickChoose(a)}>
                  <div className="game-card face-down">{playBack ? <img src={playBack} alt="" /> : <div className="game-card-blank" />}</div>
                  <span>손패에서 무작위 1장 ({view.players[cardPick.target].handCount}장)</span>
                </button>
              ) : (
                <button key={a.targetCard} className="modal-card" onClick={() => onCardPickChoose(a)}>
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
    <div className="modal-backdrop" onClick={onClose} data-keep-hand>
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
