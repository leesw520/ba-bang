import { useEffect, useState } from 'react'
import GameCard from '../GameCard/GameCard.jsx'
import { cardsById } from '../../../content/index.js'
import './Tooltip.css'

/**
 * 화면 어디서든 data-tip 이 붙은 요소에 마우스를 올리거나 포커스하면 설명을 띄운다.
 * (카드 앞면 안의 키워드처럼 overflow 로 잘리는 곳에서도 보이도록 화면 맨 위 층에 그림)
 *   data-tip       : 설명
 *   data-tip-title : 굵게 보일 제목 (없으면 생략)
 *   data-card      : 카드 id — 설명 대신 그 카드를 보여 준다
 */
export default function TooltipLayer() {
  const [tip, setTip] = useState(null) // { text, title, x, y, below }

  useEffect(() => {
    let current = null
    const show = (e) => {
      const el = e.target.closest?.('[data-tip], [data-card]')
      if (el === current) return
      current = el
      if (!el || !(el.dataset.tip || el.dataset.card)) return setTip(null)
      const r = el.getBoundingClientRect()
      const card = el.dataset.card ? cardsById.get(el.dataset.card) : null
      const below = r.top < (card ? 300 : 140)
      setTip({
        text: el.dataset.tip,
        card,
        title: el.dataset.tipTitle,
        x: Math.min(Math.max(r.left + r.width / 2, 170), window.innerWidth - 170),
        y: below ? r.bottom + 8 : r.top - 8,
        below,
      })
    }
    const hide = (e) => {
      if (current && !current.contains(e.relatedTarget)) {
        current = null
        setTip(null)
      }
    }
    // 누르면 닫는다 (화면이 바뀌어 기준 요소가 사라져도 남지 않게)
    const reset = () => {
      current = null
      setTip(null)
    }
    document.addEventListener('pointerdown', reset)
    document.addEventListener('mouseover', show)
    document.addEventListener('focusin', show)
    document.addEventListener('mouseout', hide)
    document.addEventListener('focusout', hide)
    window.addEventListener('scroll', () => setTip(null), true)
    return () => {
      document.removeEventListener('pointerdown', reset)
      document.removeEventListener('mouseover', show)
      document.removeEventListener('focusin', show)
      document.removeEventListener('mouseout', hide)
      document.removeEventListener('focusout', hide)
    }
  }, [])

  if (!tip) return null
  if (tip.card)
    return (
      <div className={`tooltip-layer tooltip-card ${tip.below ? 'below' : 'above'}`} style={{ left: tip.x, top: tip.y }} role="tooltip">
        <GameCard copy={null} card={tip.card} compact={false} />
      </div>
    )
  return (
    <div className={`tooltip-layer ${tip.below ? 'below' : 'above'}`} style={{ left: tip.x, top: tip.y }} role="tooltip">
      {tip.title && <b>{tip.title}</b>}
      <span>{tip.text}</span>
    </div>
  )
}
