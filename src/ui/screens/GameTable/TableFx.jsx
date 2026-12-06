import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import GameCard from '../../components/GameCard/GameCard.jsx'
import { anchorOf, arrowGeometry, borderPoint, controlOf, scaleRect } from '../../components/TargetArrow/TargetArrow.jsx'
import { portraitOf } from '../../../content/index.js'
import { uiScale } from './uiScale.js'


const rectOf = (sel) => {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel
  return el ? scaleRect(el.getBoundingClientRect(), uiScale()) : null
}
const centerOf = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

/**
 * 카드 사용 연출: 쓴 플레이어 자리에서 작게 나와 테이블 가운데에 크게 머문 뒤, 작아지며 갈 곳(버림 더미 등)으로 들어간다.
 *   copyId : 보여 줄 카드
 *   from   : 쓴 플레이어 번호
 *   to     : 'discard' | 플레이어 번호 (장착·놓기는 그 플레이어 앞으로)
 *   ms     : 전체 시간, inFrac·outFrac: 가운데에 도착하는 때·떠나기 시작하는 때 (0~1)
 */
export function CardFlight({ db, copyId, from, to, ms, inFrac = 0.2, outFrac = 0.82 }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const k = uiScale()
    const vh = window.innerHeight / k
    const w = Math.min(300, vh * 0.48 * (630 / 880))
    el.style.setProperty('--card-w', `${w}px`)
    const mid = rectOf('.table-center')
    const c = mid ? centerOf(mid) : { x: window.innerWidth / k / 2, y: vh / 2 }
    el.style.left = `${c.x}px`
    el.style.top = `${c.y}px`
    const seat = (i) => rectOf(anchorOf(document.querySelector(`[data-seat="${i}"]`)))
    const src = seat(from)
    const dst = to === 'discard' ? rectOf('.discard-pile .pile-stack') ?? rectOf('.discard-pile') : seat(to)
    const off = (r) => (r ? { x: centerOf(r).x - c.x, y: centerOf(r).y - c.y, s: Math.max(0.12, r.width / w) } : { x: 0, y: 40, s: 0.6 })
    const a = off(src)
    const b = off(dst)
    const anim = el.animate(
      [
        { offset: 0, transform: `translate(-50%, -50%) translate(${a.x}px, ${a.y}px) scale(${a.s})`, opacity: 0.2, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { offset: inFrac, transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { offset: outFrac, transform: 'translate(-50%, -50%) scale(1)', opacity: 1, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
        { offset: 1, transform: `translate(-50%, -50%) translate(${b.x}px, ${b.y}px) scale(${b.s})`, opacity: 0.5 },
      ],
      { duration: ms, fill: 'forwards' }, // 전체는 일정하게, 구간마다 따로 가속
    )
    return () => anim.cancel()
  }, [copyId, from, to, ms, inFrac, outFrac])
  const card = db.cardsById.get(db.copiesById.get(copyId)?.card)
  if (!card) return null
  return (
    <div className="fx-layer" aria-hidden>
      <div ref={ref} className="card-flight">
        <GameCard copy={db.copiesById.get(copyId)} card={card} compact={false} />
      </div>
    </div>
  )
}

/**
 * 드로우 연출: 덱에서 뒷면 카드가 1장씩 날아가 그 플레이어 자리(내 것이면 손패)로 들어간다.
 *   to    : 'hand' | 플레이어 번호
 *   cards : 내 드로우면 들어오는 카드 id (1장 들어갈 때마다 onLand(id) — 그때 손패에 보인다)
 */
export function DrawFlight({ back, to, count, step, cards = [], onLand }) {
  const refs = useRef([])
  const landRef = useRef(onLand)
  landRef.current = onLand
  useLayoutEffect(() => {
    const k = uiScale()
    const deck = rectOf('.deck-pile .pile-stack') ?? rectOf('.deck-pile')
    const dst = to === 'hand' ? rectOf('.game-table .hand') : rectOf(anchorOf(document.querySelector(`[data-seat="${to}"]`)))
    if (!deck || !dst) return
    const a = centerOf(deck)
    const b = to === 'hand' ? { x: centerOf(dst).x, y: window.innerHeight / k - 60 } : centerOf(dst)
    const anims = refs.current.filter(Boolean).map((el, i) => {
      el.style.left = `${a.x}px`
      el.style.top = `${a.y}px`
      el.style.width = `${deck.width}px`
      return el.animate(
        [
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
          { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 1, offset: 0.15 },
          { transform: `translate(-50%, -50%) translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${to === 'hand' ? 1.2 : 0.55})`, opacity: 0.9, offset: 0.9 },
          { transform: `translate(-50%, -50%) translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${to === 'hand' ? 1.2 : 0.55})`, opacity: 0 },
        ],
        { duration: Math.max(380, step * 1.6), delay: i * step, fill: 'both', easing: 'cubic-bezier(0.3, 0.6, 0.3, 1)' },
      )
    })
    return () => anims.forEach((x) => x.cancel())
  }, [to, count, step])
  // 1장씩 손패에 넣기
  useEffect(() => {
    const ts = cards.map((c, i) => setTimeout(() => landRef.current?.(c), i * step + Math.max(380, step * 1.6) * 0.9))
    return () => ts.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="fx-layer" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} ref={(el) => (refs.current[i] = el)} className="draw-flight">
          {back ? <img src={back} alt="" draggable={false} /> : <div className="game-card-blank" />}
        </div>
      ))}
    </div>
  )
}

/**
 * 공격·대상 화살표: 쓴 플레이어 → 대상 플레이어 (캐릭터 초상화끼리). delay 뒤에 그려지고, 끝에 맞는 효과.
 */
export function PlayArrow({ from, to, delay = 0, hold = 900 }) {
  const [geo, setGeo] = useState(null)
  useLayoutEffect(() => {
    const seat = (i) => document.querySelector(`[data-seat="${i}"]`)
    const fa = seat(from)
    const ta = seat(to)
    if (!fa || !ta) return
    const k = uiScale()
    const r1 = scaleRect(anchorOf(fa).getBoundingClientRect(), k)
    const r2 = scaleRect(anchorOf(ta).getBoundingClientRect(), k)
    const c1 = centerOf(r1)
    const c2 = centerOf(r2)
    const a = borderPoint(r1, controlOf(c1, c2))
    const b = borderPoint(r2, controlOf(a, c2))
    setGeo({ ...arrowGeometry(a, b), b })
  }, [from, to])
  if (!geo) return null
  const style = { '--pa-delay': `${delay}ms`, '--pa-hold': `${hold}ms`, '--pa-len': `${Math.ceil(geo.len * 1.3)}` }
  return (
    <svg className="play-arrow" style={style} aria-hidden="true">
      <path className="pa-glow" d={geo.pathD} />
      <path className="pa-line" d={geo.pathD} />
      <polygon className="pa-head" points="0,0 -20,-12 -13,0 -20,12" transform={geo.head} />
      <circle className="pa-impact" cx={geo.b.x} cy={geo.b.y} r="10" />
    </svg>
  )
}

/** 차례가 넘어갈 때: 가운데에서 도는 화살표 고리 + 새 차례 플레이어의 초상화와 이름 */
export function TurnBanner({ db, player, name, ms = 1200 }) {
  const char = db.cardsById.get(db.copiesById.get(player?.character)?.card)
  const portrait = char ? portraitOf(char) : null
  return (
    <div className="turn-banner" style={{ '--tb-ms': `${ms}ms` }} aria-live="polite">
      <div className="tb-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <marker id="tb-head" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" fill="#fde68a" />
            </marker>
          </defs>
          <path d="M60 8 A52 52 0 0 1 112 60" markerEnd="url(#tb-head)" />
          <path d="M60 112 A52 52 0 0 1 8 60" markerEnd="url(#tb-head)" />
        </svg>
        {portrait && <img src={portrait} alt="" draggable={false} />}
      </div>
      <p>
        <b>{name}</b>의 차례
      </p>
    </div>
  )
}
