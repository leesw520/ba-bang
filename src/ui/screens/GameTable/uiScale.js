import { useEffect, useState } from 'react'

/**
 * 게임 화면 배율: 기준 화면에 맞춰 만든 배치를 창 크기에 따라 통째로 키우거나 줄인다 (CSS zoom).
 * zoom 안의 요소를 getBoundingClientRect 로 재서 position:fixed 로 다시 놓을 때는 이 값으로 나눠야 한다.
 *
 * 화면 종류 (layout)
 *   desktop   : 기준 1280×760. 전체 화면(1920×1080)이면 약 1.4배, 작은 창이면 0.75배까지
 *   portrait  : 세로로 든 폰. 기준 520×960 — 상대 자리는 위, 테이블은 가운데, 내 자리·손패는 아래
 *   landscape : 가로로 눕힌 폰. 기준 1080×600 — 데스크톱 배치를 낮은 높이에 맞춰 줄임
 * 폰: 짧은 변이 600px 이하
 */
const LAYOUTS = {
  desktop: { w: 1280, h: 760, min: 0.75, max: 1.8 },
  portrait: { w: 520, h: 960, min: 0.4, max: 1.2 },
  landscape: { w: 1080, h: 600, min: 0.4, max: 1.2 },
}

export const layoutOf = (w, h) => (Math.min(w, h) > 600 ? 'desktop' : h > w ? 'portrait' : 'landscape')

export const scaleFor = (w, h, layout = layoutOf(w, h)) => {
  const L = LAYOUTS[layout]
  return Math.min(L.max, Math.max(L.min, Math.min(w / L.w, h / L.h)))
}

const measure = () => {
  const w = window.innerWidth
  const h = window.innerHeight
  const layout = layoutOf(w, h)
  return { layout, scale: scaleFor(w, h, layout) }
}

let current = typeof window === 'undefined' ? { layout: 'desktop', scale: 1 } : measure()

/** 지금 배율 (게임 화면 밖에서 잴 때 쓰는 값) */
export const uiScale = () => current.scale
/** 지금 화면 종류 */
export const uiLayout = () => current.layout
export const isPhoneLayout = () => current.layout !== 'desktop'

/** 창 크기·방향이 바뀌면 배율과 화면 종류를 다시 계산해 다시 그린다. 돌려주는 값: { scale, layout } */
export function useUiLayout() {
  const [v, setV] = useState(() => (current = measure()))
  useEffect(() => {
    const onResize = () => setV((current = measure()))
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])
  return v
}

/** 배율만 (예전 이름) */
export const useUiScale = () => useUiLayout().scale
