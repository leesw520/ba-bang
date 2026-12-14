import { useEffect, useRef, useState } from 'react'
import GameCard from '../../components/GameCard/GameCard.jsx'
import { fanLayout } from './fanLayout.js'
import { isPhoneLayout, uiScale } from './uiScale.js'
import { isTouch } from '../../touch.js'

/** 화면 폭에 맞춘 손패 카드 폭(px) */
export const cardWidthFor = (w) => Math.round(Math.min(132, Math.max(isPhoneLayout() ? 104 : 84, w / 11)))

/** 손패를 펼친 뒤, 손패에서 이만큼(px) 넘게 떨어진 곳을 클릭해야 다시 내린다 */
const RELEASE_MARGIN = 90

/**
 * 부채꼴 손패. 마우스를 스치는 것만으로는 상태가 바뀌지 않게 클릭으로 펼치고 내린다.
 *   - 내린 상태: 판을 가리지 않게 아래로 내려가 있음. 사용할 수 있는 카드 표시(초록 테두리)도 끔
 *   - 마우스를 올리면 살짝만 떠오름 ("펼칠까요?" 하고 묻는 정도). 크게 하거나 카드를 고르지는 않음
 *   - 손패(또는 아래쪽 손패 자리)를 클릭하면 펼침. 펼친 상태에서 카드를 누르면 onCardClick
 *   - 펼친 상태는 손패에서 멀리(RELEASE_MARGIN) 떨어진 곳을 클릭해야 내려감 — 조금 벗어나는 건 괜찮음
 * 고른 카드(대상 고르는 중)는 손패가 내려가 있어도 위로 올라와 보인다.
 *
 *   cards   : [{ copyId, copy, card }]
 *   stateOf : copyId → 'playable' | 'selected' | 'disabled' | 'idle'
 *   pinned  : true 면 항상 펼친 상태 (버릴 카드 고르기 등)
 *   lowerSignal : 값이 바뀔 때마다 손패를 내림 (예: 카드를 쓰고 대상을 고르기 시작할 때)
 *   openSignal  : 값이 바뀌어 참이 되면 손패를 펼침 (예: 공격받아 응답할 카드를 골라야 할 때)
 */
export default function Hand({ cards, stateOf, onCardClick, pinned = false, lowerSignal, openSignal }) {
  const ref = useRef(null)
  const fanRef = useRef(null)
  const [width, setWidth] = useState(() => window.innerWidth)
  const [open, setOpen] = useState(false)
  const [peek, setPeek] = useState(false)
  const [hovered, setHovered] = useState(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    setOpen(false)
    setHovered(null)
  }, [lowerSignal])

  useEffect(() => {
    if (openSignal) setOpen(true)
  }, [openSignal])

  const active = open || pinned

  // 펼친 상태: 손패에서 멀리 떨어진 곳을 클릭하면 내림 (창·버튼 등 data-keep-hand 영역은 제외)
  useEffect(() => {
    if (!open || pinned) return
    const onDown = (e) => {
      if (e.target.closest?.('[data-keep-hand]')) return
      const cardsEls = fanRef.current?.querySelectorAll('.hand-card') ?? []
      let box = null
      for (const el of cardsEls) {
        const r = el.getBoundingClientRect()
        box = box
          ? { l: Math.min(box.l, r.left), t: Math.min(box.t, r.top), r: Math.max(box.r, r.right), b: Math.max(box.b, r.bottom) }
          : { l: r.left, t: r.top, r: r.right, b: r.bottom }
      }
      if (!box) return setOpen(false)
      const m = RELEASE_MARGIN
      const inside = e.clientX >= box.l - m && e.clientX <= box.r + m && e.clientY >= box.t - m && e.clientY <= box.b + m
      if (!inside) {
        setOpen(false)
        setHovered(null)
      }
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [open, pinned])

  const cardW = cardWidthFor(window.innerWidth / uiScale())
  const cardH = Math.round((cardW * 880) / 630)
  const layout = fanLayout(cards.length, {
    cardWidth: cardW,
    maxWidth: Math.min(width - 40, cardW * 9),
    focused: active,
    hovered: active ? hovered : null,
  })
  // 내린 상태에서 클릭을 받을 아래쪽 손패 자리 (부채꼴 폭 + 여유)
  const xs = layout.map((l) => l.x)
  const span = xs.length ? Math.max(...xs) - Math.min(...xs) + cardW + 60 : cardW * 2

  const visual = (st) => (active ? st : st === 'selected' ? 'selected' : 'idle')
  const status = active ? 'focused' : peek ? 'peek' : 'lowered'

  return (
    <div ref={ref} className={`hand ${status}`} style={{ '--card-w': `${cardW}px`, '--card-h': `${cardH}px` }}>
      {!active && (
        <button
          className="hand-hit"
          style={{ width: span }}
          onMouseEnter={() => !isTouch() && setPeek(true)}
          onMouseLeave={() => setPeek(false)}
          onClick={() => {
            setOpen(true)
            setPeek(false)
          }}
          aria-label="손패 펼치기"
        />
      )}
      <div className="hand-fan" ref={fanRef}>
        {cards.map(({ copyId, copy, card }, i) => {
          const st = visual(stateOf(copyId))
          const { x, y, rot, z } = layout[i]
          const isHover = active && hovered === i
          let lift = 0
          if (st === 'selected') lift = active ? -cardH * 0.22 : -cardH * 0.62
          // 터치로 크게 본 카드는 글씨를 읽을 수 있게 더 크게
          const big = isHover && isTouch()
          if (isHover) lift = Math.min(lift, big ? -cardH * 0.55 : -cardH * 0.3)
          const scale = isHover ? (big ? 1.7 : 1.16) : 1
          return (
            <button
              key={copyId}
              data-hand-copy={copyId}
              className={`hand-card hand-card-${st}`}
              style={{
                zIndex: isHover ? 100 : st === 'selected' ? 90 : z,
                transform: `translateX(calc(-50% + ${x}px)) translateY(${y + lift}px) rotate(${isHover ? 0 : rot}deg) scale(${scale})`,
              }}
              onMouseEnter={() => (isTouch() ? null : active ? setHovered(i) : setPeek(true))}
              onMouseLeave={() => !active && setPeek(false)}
              onFocus={() => active && !isTouch() && setHovered(i)}
              onClick={() => {
                if (!active) {
                  setOpen(true)
                  setPeek(false)
                  return
                }
                // 터치: 처음 누르면 크게 보기, 크게 본 카드를 다시 누르면 고르기
                if (isTouch() && hovered !== i) return setHovered(i)
                onCardClick(copyId)
              }}
              aria-label={active ? `${card.name}${st === 'disabled' ? ' (지금 쓸 수 없음)' : ''}` : '손패 펼치기'}
              aria-pressed={st === 'selected'}
            >
              <GameCard copy={copy} card={card} compact={!isHover} />
            </button>
          )
        })}
      </div>
      {cards.length === 0 && <p className="hand-empty">손패 없음</p>}
    </div>
  )
}
