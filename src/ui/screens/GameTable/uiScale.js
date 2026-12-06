import { useEffect, useState } from 'react'

/**
 * 게임 화면 배율: 기준 화면(1280×760)에 맞춰 만든 배치를 창 크기에 따라 통째로 키우거나 줄인다 (CSS zoom).
 * 전체 화면(예: 1920×1080)이면 약 1.4배, 작은 창이면 0.75배까지 줄어든다.
 * zoom 안의 요소를 getBoundingClientRect 로 재서 position:fixed 로 다시 놓을 때는 이 값으로 나눠야 한다.
 */
const BASE_W = 1280
const BASE_H = 760
const MIN = 0.75
const MAX = 1.8

export const scaleFor = (w, h) => Math.min(MAX, Math.max(MIN, Math.min(w / BASE_W, h / BASE_H)))

let current = typeof window === 'undefined' ? 1 : scaleFor(window.innerWidth, window.innerHeight)

/** 지금 배율 (게임 화면 밖에서 잴 때 쓰는 값) */
export const uiScale = () => current

/** 창 크기가 바뀌면 배율을 다시 계산해 다시 그린다 */
export function useUiScale() {
  const [scale, setScale] = useState(() => (current = scaleFor(window.innerWidth, window.innerHeight)))
  useEffect(() => {
    const onResize = () => setScale((current = scaleFor(window.innerWidth, window.innerHeight)))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}
