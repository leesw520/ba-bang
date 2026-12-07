import { useEffect, useMemo, useRef, useState } from 'react'
import GameCard from '../../components/GameCard/GameCard.jsx'
import { TYPE_LABEL } from '../../labels.js'
import { cardOfCopy, playerName } from './gameView.js'

/**
 * 버림 더미 보기. 두 가지 보기:
 *   종류별 — 카드 종류(행동·장비…)마다 같은 카드끼리 묶어 장수와 함께
 *   순서대로 — 버려진 순서(1 = 가장 먼저), 마지막이 맨 위 카드. 알 수 있으면 누가 썼는지도
 * 버림 더미는 공개 정보라 그대로 보여 준다. 덱을 다시 섞으면 그 전까지의 카드는 덱으로 들어가 여기서 사라진다.
 *   discard : 버림 더미 copyId 목록 (먼저 버린 것부터)
 *   log     : 게임 로그 (누가 썼는지 찾는 데만 씀)
 *   onZoom(copyId) : 카드를 크게 보기
 */
export default function DiscardView({ db, discard, log, players, onZoom }) {
  const [mode, setMode] = useState('summary') // 'summary' | 'order'

  // 마지막으로 덱을 섞은 뒤의 로그에서 카드마다 마지막으로 그 카드를 다룬 플레이어
  const { who, reshuffles } = useMemo(() => {
    let from = 0
    let reshuffles = 0
    log.forEach((e, k) => {
      if (e.t === 'reshuffle') {
        from = k + 1
        reshuffles++
      }
    })
    const who = new Map()
    for (const e of log.slice(from)) {
      if (!Number.isInteger(e.player)) continue
      if (e.copyId) who.set(e.copyId, e.player)
      for (const c of e.copyIds ?? []) who.set(c, e.player)
    }
    return { who, reshuffles }
  }, [log])

  const groups = useMemo(() => {
    const byType = new Map()
    for (const copyId of discard) {
      const card = cardOfCopy(db, copyId)
      if (!card) continue
      if (!byType.has(card.type)) byType.set(card.type, new Map())
      const byCard = byType.get(card.type)
      if (!byCard.has(card.id)) byCard.set(card.id, { card, copies: [] })
      byCard.get(card.id).copies.push(copyId)
    }
    return [...byType.entries()].map(([type, byCard]) => ({
      type,
      total: [...byCard.values()].reduce((n, g) => n + g.copies.length, 0),
      cards: [...byCard.values()].sort((a, b) => b.copies.length - a.copies.length || a.card.name.localeCompare(b.card.name, 'ko')),
    }))
  }, [db, discard])

  const listRef = useRef(null)
  useEffect(() => {
    // 순서대로 보기는 가장 최근(맨 위) 카드가 보이게 끝으로
    if (mode === 'order') listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [mode])

  return (
    <div className="discard-view">
      <div className="discard-head">
        <div className="discard-tabs" role="tablist">
          {[
            ['summary', '종류별'],
            ['order', '순서대로'],
          ].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} className={mode === k ? 'active' : ''} onClick={() => setMode(k)}>
              {label}
            </button>
          ))}
        </div>
        <span className="discard-note">
          {discard.length}장{reshuffles > 0 && ` · 덱을 ${reshuffles}번 다시 섞음 (그 전 카드는 덱으로 들어감)`}
        </span>
      </div>

      {discard.length === 0 ? (
        <p className="discard-empty">버림 더미가 비어 있습니다.</p>
      ) : mode === 'summary' ? (
        <div className="discard-scroll">
          {groups.map((g) => (
            <section key={g.type} className="discard-group">
              <h3>
                {TYPE_LABEL[g.type] ?? g.type} <small>{g.total}장</small>
              </h3>
              <div className="discard-grid">
                {g.cards.map(({ card, copies }) => (
                  <button key={card.id} type="button" className="discard-item" onClick={() => onZoom(copies.at(-1))}>
                    <GameCard copy={db.copiesById.get(copies.at(-1))} card={card} />
                    <span className="discard-caption">
                      {card.name} <b>×{copies.length}</b>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="discard-scroll" ref={listRef}>
          <div className="discard-grid">
            {discard.map((copyId, k) => {
              const card = cardOfCopy(db, copyId)
              const p = who.get(copyId)
              const top = k === discard.length - 1
              return (
                <button key={copyId} type="button" className={`discard-item ${top ? 'is-top' : ''}`} onClick={() => onZoom(copyId)}>
                  <span className="discard-num">{top ? `${k + 1} · 맨 위` : k + 1}</span>
                  <GameCard copy={db.copiesById.get(copyId)} card={card} />
                  <span className="discard-caption">
                    {card?.name}
                    {p != null && players[p] && <small>{playerName(db, players[p])}</small>}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
