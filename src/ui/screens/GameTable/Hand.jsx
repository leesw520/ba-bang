import { useEffect, useRef, useState } from 'react'
import GameCard from '../../components/GameCard/GameCard.jsx'
import { fanLayout } from './fanLayout.js'

/** 화면 폭에 맞춘 손패 카드 폭(px) */
export const cardWidthFor =(w) => Math.round(Math.min(132, Math.max(84, w / 11)))

/**
 * 부채꼴 손패.
 * 마우스를 손패 위에 올리면(포커스) 펼쳐서 카드를 고를 수 있고, 벗어나면 아래로 내려가 판을 가리지 않는다.
 * 고른 카드는 손패가 내려가 있어도 위로 올라와 보인다 (대상을 고르는 동안 확인용).
 *
 *   cards   : [{ copyId, copy, card }]
 *   stateOf : copyId → 'playable' | 'selected' | 'disabled' | 'idle'
 *   pinned  : true 면 마우스와 상관없이 펼친 상태 유지 (버릴 카드 고르기 등)
 */
export default function Hand({ cards, stateOf, onCardClick, pinned = false, mains }) {
  const ref = useRef(null)
  const [width, setWidth] = useState(() => window.innerWidth)
  const [hover, setHover] = useState(false)
  const [hovered, setHovered] = useState(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const focused = hover || pinned
  const cardW = cardWidthFor(window.innerWidth)
  const cardH = Math.round((cardW * 880) / 630)
  const layout = fanLayout(cards.length, {
    cardWidth: cardW,
    maxWidth: Math.min(width - 40, cardW * 9),
    focused,
    hovered: focused ? hovered : null,
  })

  return (
    <div
      ref={ref}
      className={`hand ${focused ? 'focused' : 'lowered'}`}
      style={{ '--card-w': `${cardW}px`, '--card-h': `${cardH}px` }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false)
        setHovered(null)
      }}
    >
      <div className="hand-fan">
        {cards.map(({ copyId, copy, card }, i) => {
          const st = stateOf(copyId)
          const { x, y, rot, z } = layout[i]
          const isHover = focused && hovered === i
          let lift = 0
          if (st === 'selected') lift = focused ? -cardH * 0.22 : -cardH * 0.62
          if (isHover) lift = Math.min(lift, -cardH * 0.3)
          const scale = isHover ? 1.16 : 1
          return (
            <button
              key={copyId}
              className={`hand-card hand-card-${st}`}
              style={{
                zIndex: isHover ? 100 : st === 'selected' ? 90 : z,
                transform: `translateX(calc(-50% + ${x}px)) translateY(${y + lift}px) rotate(${isHover ? 0 : rot}deg) scale(${scale})`,
              }}
              onMouseEnter={() => setHovered(i)}
              onFocus={() => {
                setHover(true)
                setHovered(i)
              }}
              onClick={() => onCardClick(copyId)}
              aria-label={`${card.name}${st === 'disabled' ? ' (지금 쓸 수 없음)' : ''}`}
              aria-pressed={st === 'selected'}
            >
              <GameCard copy={copy} card={card} mains={mains} compact={!isHover} />
            </button>
          )
        })}
      </div>
      {cards.length === 0 && <p className="hand-empty">손패 없음</p>}
    </div>
  )
}
