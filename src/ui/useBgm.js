import { useCallback, useEffect, useRef, useState } from 'react'

// 대기 화면 배경음: src/assets/audio/title-bgm.(mp3|ogg|m4a|wav) 하나. 파일이 없으면 아무 소리도 내지 않는다
const files = import.meta.glob('../assets/audio/title-bgm.{mp3,ogg,m4a,wav}', { eager: true, query: '?url', import: 'default' })
export const TITLE_BGM = Object.values(files)[0] ?? null

const MUTE_KEY = 'ba-bang-bgm-muted'
const VOLUME = 0.5
const FADE_MS = 800

/**
 * 배경음 재생. active 인 동안 반복 재생하고, 꺼지면 서서히 줄여 멈춘 뒤 처음으로 되감는다.
 * 브라우저는 사용자가 화면을 누르기 전에는 소리를 막으므로, 막히면 첫 클릭·키 입력 때 다시 시도한다.
 * @returns { available, muted, toggleMute }
 */
export function useBgm(active, src = TITLE_BGM) {
  const audioRef = useRef(null)
  const fadeRef = useRef(null)
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (!src) return
    const a = new Audio(src)
    a.loop = true
    a.preload = 'auto'
    a.volume = 0
    audioRef.current = a
    return () => {
      a.pause()
      audioRef.current = null
    }
  }, [src])

  const playing = active && !muted
  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    clearInterval(fadeRef.current)
    const fadeTo = (target, done) => {
      const step = (VOLUME / FADE_MS) * 50
      fadeRef.current = setInterval(() => {
        const next = a.volume + Math.sign(target - a.volume) * step
        const finished = Math.abs(target - a.volume) <= step
        a.volume = finished ? target : Math.min(1, Math.max(0, next))
        if (finished) {
          clearInterval(fadeRef.current)
          done?.()
        }
      }, 50)
    }

    if (!playing) {
      fadeTo(0, () => {
        a.pause()
        if (!active) a.currentTime = 0 // 게임이 시작되면 다음에 처음부터
      })
      return
    }

    let cancelled = false
    const start = () =>
      a
        .play()
        .then(() => !cancelled && fadeTo(VOLUME))
        .catch(() => false)
    let retry = null
    start().then((ok) => {
      if (ok !== false || cancelled) return
      // 자동 재생이 막힘 → 첫 입력 때 다시
      retry = () => {
        start()
        window.removeEventListener('pointerdown', retry)
        window.removeEventListener('keydown', retry)
      }
      window.addEventListener('pointerdown', retry)
      window.addEventListener('keydown', retry)
    })
    return () => {
      cancelled = true
      if (retry) {
        window.removeEventListener('pointerdown', retry)
        window.removeEventListener('keydown', retry)
      }
    }
  }, [playing, active])

  useEffect(() => () => clearInterval(fadeRef.current), [])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      try {
        localStorage.setItem(MUTE_KEY, m ? '0' : '1')
      } catch {
        // 저장 못 해도 이번 화면에서는 적용
      }
      return !m
    })
  }, [])

  return { available: !!src, muted, toggleMute }
}
