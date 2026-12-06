import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './TargetArrow.css'

/**
 * 대상 지정 화살표 (흐르는 점선 곡선).
 * 시작점(사용하려는 카드)에서 마우스 포인터까지 위로 휜 점선 화살표가 따라가고,
 * 대상으로 고를 수 있는 자리에 가까워지면 자석처럼 그 자리의 캐릭터 초상화 테두리에 붙으며 빨간색으로 바뀐다.
 * 붙은 상태에서 누르면 (포인터가 자리 밖이어도) 그 자리를 고른 것으로 한다.
 *
 * 화면 배율(zoom) 안에 그려지므로, 잰 화면 좌표는 배율로 나눠서 쓴다.
 *
 *   fromSelector   : 시작점 요소 (위쪽 가운데에서 출발)
 *   targetSelector : 대상 요소 (예: ".seat.is-targetable")
 *   snapPx         : 이만큼(화면 px) 가까우면 붙는다
 */
export const qPoint = (a, c, b, t) => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
})
const qTangent = (a, c, b, t) => ({
  x: 2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x),
  y: 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y),
})
const angleOf = (v) => (Math.atan2(v.y, v.x) * 180) / Math.PI

/** 곡선 조절점: 두 점의 가운데에서 위로 띄움 (거리에 비례) */
export const controlOf = (a, b) => {
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.min(160, len * 0.32) }
}

/** 사각형 r 의 가운데에서 점 p 쪽으로 뻗은 선이 테두리와 만나는 점 */
export function borderPoint(r, p) {
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const dx = p.x - cx
  const dy = p.y - cy
  if (!dx && !dy) return { x: cx, y: r.top }
  const t = Math.min(dx ? r.width / 2 / Math.abs(dx) : Infinity, dy ? r.height / 2 / Math.abs(dy) : Infinity)
  return { x: cx + dx * t, y: cy + dy * t }
}

/** 화면 배율 (게임 화면의 --zoom) */
const zoomOf = (el) => parseFloat(getComputedStyle(el ?? document.documentElement).getPropertyValue('--zoom')) || 1

/** 화면 좌표 사각형 → 배율 안 좌표 */
export const scaleRect = (r, k) => ({ left: r.left / k, top: r.top / k, width: r.width / k, height: r.height / k })

/** 자리에서 화살표가 붙을 곳: 캐릭터 초상화 (없으면 자리 전체) */
export const anchorOf = (seat) => seat?.querySelector('.seat-portrait') ?? seat

/** 점과 사각형 사이 거리 (안이면 0) */
function rectDistance(r, p) {
  const dx = Math.max(r.left - p.x, 0, p.x - (r.left + r.width))
  const dy = Math.max(r.top - p.y, 0, p.y - (r.top + r.height))
  return Math.hypot(dx, dy)
}

/** a→b 곡선 화살표의 경로·화살촉 (b 는 화살촉 끝) */
export function arrowGeometry(a, b) {
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  const c = controlOf(a, b)
  const lineEnd = qPoint(a, c, b, Math.max(0, 1 - 12 / Math.max(len, 1)))
  return {
    len,
    pathD: `M ${a.x} ${a.y} Q ${c.x} ${c.y} ${lineEnd.x} ${lineEnd.y}`,
    head: `translate(${b.x} ${b.y}) rotate(${angleOf(qTangent(a, c, b, 1))})`,
  }
}

export default function TargetArrow({ fromSelector, targetSelector, snapPx = 90 }) {
  const [pointer, setPointer] = useState(null) // 화면 좌표
  const [targetEl, setTargetEl] = useState(null)
  const svgRef = useRef(null)
  const snapRef = useRef(null)
  snapRef.current = targetEl

  useEffect(() => {
    const onMove = (e) => {
      const p = { x: e.clientX, y: e.clientY }
      setPointer(p)
      if (!targetSelector) return setTargetEl(null)
      // 포인터 아래 대상이 있으면 그것, 아니면 가장 가까운 대상의 초상화가 snapPx 안이면 그것
      const under = document.elementFromPoint(p.x, p.y)?.closest(targetSelector)
      if (under) return setTargetEl(under)
      let best = null
      let bestD = snapPx
      for (const el of document.querySelectorAll(targetSelector)) {
        const d = rectDistance(anchorOf(el).getBoundingClientRect(), p)
        if (d < bestD) {
          bestD = d
          best = el
        }
      }
      setTargetEl(best)
    }
    // 붙은 상태에서 자리 밖을 눌러도 그 자리를 고른다 (버튼·창·손패를 누른 것은 제외)
    const onClick = (e) => {
      const el = snapRef.current
      if (!el || el.contains(e.target)) return
      if (e.target.closest?.('button, [role="dialog"], .hand, .prompt-bar, input, select')) return
      e.preventDefault()
      e.stopPropagation()
      el.click()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('click', onClick, true)
    }
  }, [targetSelector, snapPx])

  // 붙은 자리 강조
  useEffect(() => {
    targetEl?.classList.add('is-snapped')
    return () => targetEl?.classList.remove('is-snapped')
  }, [targetEl])

  // 배율은 그리는 곳(svg)에서 읽는다
  const [k, setK] = useState(1)
  useLayoutEffect(() => setK(zoomOf(svgRef.current)), [pointer])

  const fromEl = fromSelector ? document.querySelector(fromSelector) : null
  const fr = fromEl ? scaleRect(fromEl.getBoundingClientRect(), k) : null
  let geo = null
  if (fr && pointer) {
    const a = { x: fr.left + fr.width / 2, y: fr.top + 6 }
    let b = { x: pointer.x / k, y: pointer.y / k }
    if (targetEl) {
      const r = scaleRect(anchorOf(targetEl).getBoundingClientRect(), k)
      b = borderPoint(r, controlOf(a, { x: r.left + r.width / 2, y: r.top + r.height / 2 }))
    }
    geo = arrowGeometry(a, b)
    if (geo.len < 12) geo = null
  }

  return (
    <svg ref={svgRef} className={`target-arrow ${targetEl ? 'snapped' : ''}`} aria-hidden="true">
      {geo && (
        <>
          <path className="ta-glow" d={geo.pathD} />
          <path className="ta-line" d={geo.pathD} />
          <polygon className="ta-head" points="0,0 -18,-11 -12,0 -18,11" transform={geo.head} />
        </>
      )}
    </svg>
  )
}
