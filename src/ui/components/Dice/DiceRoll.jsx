import { useEffect, useRef, useState } from 'react'
import './DiceRoll.css'

/**
 * 판정용 주사위 컷씬 (Lottie 애니메이션). 주사위 1~3개.
 * 결과는 밖(게임 엔진)에서 정해서 넘기고, 그 눈이 나오는 애니메이션을 재생한다.
 * 애니메이션: public/dice/dice-1.json ~ dice-6.json — LottieFiles "dice 6" (Himalay Diyora, Lottie Simple License)를
 * scripts/make-dice-variants.py 로 1~6 버전으로 만든 것. 실제 주사위 배치(마주 보는 면 합 7)를 지킴.
 * 플레이어(lottie-web light)와 애니메이션 파일은 처음 굴릴 때만 받아 온다.
 *
 * 여러 개는 원근감 있게 삼각형으로 배치: 뒤쪽 주사위는 작고 위에, 앞쪽은 크고 아래에.
 * 같은 애니메이션이 똑같이 보이지 않도록 주사위마다 시작 시간·속도·기울기를 조금씩 다르게 한다
 * (좌우 뒤집기는 주사위가 거울상이 되어 실제 배치와 달라지므로 쓰지 않음).
 *
 * props
 *   value    1~6 — 주사위 1개일 때 나올 눈
 *   values   [1~6, …] — 주사위 여러 개 (최대 3개). value 대신 사용
 *   label    위에 띄울 설명 (예: "술통 판정")
 *   result   눈이 나온 뒤 보여 줄 결과 문구 (예: "성공!")
 *   onDone   컷씬이 끝났을 때 (자동으로 끝나거나, 클릭해서 넘길 때)
 *   holdMs   눈이 나온 뒤 기다리는 시간 (기본 900ms, 0 이면 클릭할 때까지)
 *   speed    재생 속도 (기본 1.5 — 원본 3초 → 약 2초)
 */
const cache = new Map() // 눈 → 애니메이션 데이터
let playerPromise = null
const loadPlayer = () => (playerPromise ??= import('lottie-web/build/player/lottie_light').then((m) => m.default ?? m))
const loadData = (value) => {
  if (!cache.has(value)) cache.set(value, fetch(`${import.meta.env.BASE_URL}dice/dice-${value}.json`).then((r) => r.json()))
  return cache.get(value)
}

/** 개수별 배치: [왼쪽 %, 위 %, 크기(무대 폭 대비 %), 기울기 deg, 시작 지연 ms, 속도 배율, 뒤쪽 여부] */
const LAYOUTS = {
  1: [[50, 50, 58, 0, 0, 1, false]],
  2: [
    [36, 40, 44, -6, 0, 1, true],
    [62, 58, 52, 5, 140, 0.94, false],
  ],
  3: [
    [50, 34, 40, 3, 0, 1.04, true],
    [30, 62, 48, -7, 120, 0.95, false],
    [70, 62, 48, 6, 230, 1, false],
  ],
}

function Die({ value, delay, speed, onLanded }) {
  const boxRef = useRef(null)
  useEffect(() => {
    let anim
    let timer
    let cancelled = false
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    Promise.all([loadPlayer(), loadData(value)])
      .then(([lottie, data]) => {
        if (cancelled) return
        anim = lottie.loadAnimation({
          container: boxRef.current,
          renderer: 'svg',
          loop: false,
          autoplay: false,
          animationData: structuredClone(data),
        })
        anim.addEventListener('DOMLoaded', () => {
          if (reduce) {
            anim.goToAndStop(anim.totalFrames - 1, true)
            onLanded()
            return
          }
          anim.goToAndStop(0, true)
          anim.setSpeed(speed)
          timer = setTimeout(() => anim.play(), delay)
        })
        anim.addEventListener('complete', onLanded)
      })
      .catch((e) => onLanded(e))
    return () => {
      cancelled = true
      clearTimeout(timer)
      anim?.destroy()
    }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="dice-box" ref={boxRef} />
}

export default function DiceRoll({ value, values, label, result, onDone, holdMs = 900, speed = 1.5 }) {
  const list = (values ?? [value]).slice(0, 3)
  const layout = LAYOUTS[list.length] ?? LAYOUTS[1]
  const [landedCount, setLandedCount] = useState(0)
  const [error, setError] = useState(null)
  const landed = landedCount >= list.length
  const key = list.join(',')

  useEffect(() => {
    setLandedCount(0)
    setError(null)
  }, [key])

  useEffect(() => {
    if (!landed || holdMs <= 0) return
    const t = setTimeout(() => onDone?.(), holdMs)
    return () => clearTimeout(t)
  }, [landed]) // eslint-disable-line react-hooks/exhaustive-deps

  const onLanded = (e) => {
    if (e instanceof Error) setError(e.message)
    setLandedCount((n) => n + 1)
  }
  const sum = list.reduce((a, b) => a + b, 0)

  return (
    <div className={`dice-overlay ${landed ? 'landed' : ''}`} onClick={() => (landed || error) && onDone?.()} role="dialog" aria-label={label ?? '주사위'}>
      {label && <div className="dice-label">{label}</div>}
      <div className={`dice-stage dice-count-${list.length}`}>
        {list.map((v, i) => {
          const [x, y, size, tilt, delay, sp, back] = layout[i]
          return (
            <div
              key={`${key}-${i}`}
              className={`dice-slot ${back ? 'back' : ''}`}
              style={{ left: `${x}%`, top: `${y}%`, width: `${size}%`, transform: `translate(-50%, -50%) rotate(${tilt}deg)`, zIndex: back ? 1 : 2 }}
            >
              <Die value={v} delay={delay} speed={speed * sp} onLanded={onLanded} />
            </div>
          )
        })}
      </div>
      <div className="dice-result" aria-live="polite">
        {error && <span className="dice-result-text">주사위를 불러오지 못했습니다</span>}
        {landed && !error && (
          <>
            <span className="dice-number">{list.length > 1 ? `${list.join(' + ')} = ${sum}` : list[0]}</span>
            {result && <span className="dice-result-text">{result}</span>}
          </>
        )}
      </div>
    </div>
  )
}
