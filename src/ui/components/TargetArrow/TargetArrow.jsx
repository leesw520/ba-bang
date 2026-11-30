import { useEffect, useState } from 'react'
import './TargetArrow.css'

/**
 * 대상 지정 화살표 (흐르는 점선 곡선).
 * 시작점(사용하려는 카드)에서 마우스 포인터까지 위로 휜 점선 화살표가 따라가고,
 * 대상으로 고를 수 있는 요소 위에 올라가면 그 요소의 테두리에 화살촉이 붙으며 빨간색으로 바뀐다.
 * (가운데가 아니라 테두리에 붙여서 대상의 정보를 가리지 않음)
 * 화면 전체를 덮는 SVG 이지만 클릭은 그대로 아래로 통과한다 (pointer-events: none).
 *
 *   fromSelector   : 시작점 요소 (위쪽 가운데에서 출발)
 *   targetSelector : 대상 요소 (예: ".seat.is-targetable")
 */
const qPoint = (a, c, b, t) => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
})
const qTangent = (a, c, b, t) => ({
  x: 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x),
  y: 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y),
})
const angleOf = (v) => (Math.atan2(v.y, v.x) * 180) / Math.PI

/** 곡선 조절점: 두 점의 가운데에서 위로 띄움 (거리에 비례) */
const controlOf = (a, b) => {
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.min(160, len * 0.32) }
}

/** 사각형 r 의 가운데에서 점 p 쪽으로 뻗은 선이 테두리와 만나는 점 */
function borderPoint(r, p) {
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const dx = p.x - cx
  const dy = p.y - cy
  if (!dx && !dy) return { x: cx, y: r.top }
  const t = Math.min(dx ? r.width / 2 / Math.abs(dx) : Infinity, dy ? r.height / 2 / Math.abs(dy) : Infinity)
  return { x: cx + dx * t, y: cy + dy * t }
}

export default function TargetArrow({ fromSelector, targetSelector }) {
  const [pointer, setPointer] = useState(null)
  const [targetEl, setTargetEl] = useState(null)

  useEffect(() => {
    const onMove = (e) => {
      setPointer({ x: e.clientX, y: e.clientY })
      const el = targetSelector ? document.elementFromPoint(e.clientX, e.clientY)?.closest(targetSelector) : null
      setTargetEl(el ?? null)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [targetSelector])

  const fromEl = fromSelector ? document.querySelector(fromSelector) : null
  if (!fromEl || !pointer) return null
  const fr = fromEl.getBoundingClientRect()
  const a = { x: fr.left + fr.width / 2, y: fr.top + 6 }

  let b = pointer
  if (targetEl) {
    // 대상: 조절점 쪽에서 들어오는 방향으로 테두리에 붙임
    const r = targetEl.getBoundingClientRect()
    const center = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    b = borderPoint(r, controlOf(a, center))
  }
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  if (len < 12) return null
  const c = controlOf(a, b)
  const tipAngle = angleOf(qTangent(a, c, b, 1))
  // 선은 화살촉 뒤에서 끝나게 살짝 짧게
  const lineEnd = qPoint(a, c, b, Math.max(0, 1 - 12 / len))
  const pathD = `M ${a.x} ${a.y} Q ${c.x} ${c.y} ${lineEnd.x} ${lineEnd.y}`

  return (
    <svg className={`target-arrow ${targetEl ? 'snapped' : ''}`} aria-hidden="true">
      <path className="ta-glow" d={pathD} />
      <path className="ta-line" d={pathD} />
      <polygon className="ta-head" points="0,0 -18,-11 -12,0 -18,11" transform={`translate(${b.x} ${b.y}) rotate(${tipAngle})`} />
    </svg>
  )
}
