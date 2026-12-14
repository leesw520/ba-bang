import { useCallback, useEffect, useRef, useState } from 'react'
import { actorOf } from '../../../engine/index.js'
import { chooseAction } from '../../../engine/ai.js'
import { PHASE_LABEL } from './gameView.js'

/** 진행 속도별 기본 지연(ms). 컴퓨터가 "생각하는" 시간은 이 값의 0.6~1.4배에서 무작위 */
export const SPEEDS = {
  slow: { label: '느리게', base: 1700 },
  normal: { label: '보통', base: 1050 },
  fast: { label: '빠르게', base: 450 },
}

/**
 * 게임 진행 연출 (화면 전용 — 엔진 결과에는 영향 없음).
 * - 컴퓨터 자리: 생각하는 시간처럼 무작위로 잠깐 기다린 뒤 AI 가 고른 행동을 한다
 * - 사람 자리: 고를 것이 없는 일(시작 페이즈 넘기기, 드로우)은 자동으로
 * - 단계마다 멈춤(싱글·관전): 페이즈를 끝내는 행동(다음 페이즈로, 컴퓨터의 차례 끝)은 "다음" 버튼을 기다린다
 * - busy(주사위·카드 연출 중)이거나 돌려보기 중이면 멈춰 있는다
 *
 * 돌려주는 값: { waitNext: { action, label } | null, next() }
 */
export function useDirector({ g, live, reviewing, speed, stepMode, busy, paused }) {
  const [waitNext, setWaitNext] = useState(null)
  const actRef = useRef(g.act)
  actRef.current = g.act

  useEffect(() => {
    setWaitNext(null)
    if (!live || live.winner || reviewing || paused) return
    const actor = actorOf(live)
    if (actor == null) return
    const human = g.seats[actor] === 'human'
    const stepping = g.mode !== 'hotseat' && stepMode
    const top = live.pending.at(-1)
    let action = null
    let think = true
    const t0 = performance.now()

    if (!human) action = chooseAction(g.db, live, actor, g.actions, { level: g.level, persona: g.persona })
    else if (top?.type === 'choice') {
      // 고를 수 있는 것이 하나뿐이면 묻지 않고 진행 (예: 일망타진 대상이 1명)
      const opts = g.actions.filter((a) => a.type === 'CHOOSE')
      if (opts.length === 1 && g.actions.length === 1) action = opts[0]
      think = false
    } else if (!top && live.turn.player === actor) {
      const phase = live.turn.phase
      const draws = g.actions.filter((a) => a.type === 'DRAW')
      if (phase === 'start' || (phase === 'draw' && live.turn.drawn)) action = { type: 'ADVANCE', player: actor }
      else if (phase === 'draw' && draws.length === 1) action = draws[0]
      think = false
    }
    if (!action) return

    const phaseEnd = action.type === 'ADVANCE' || (action.type === 'END_TURN' && !human)
    if (phaseEnd && stepping) {
      const name = g.db && live.players[actor] ? labelOf(live, action) : '다음'
      setWaitNext({ action, label: name })
      return
    }
    if (busy) return
    const base = SPEEDS[speed]?.base ?? 1000
    // 고급 오토마가 몇 수 앞을 굴려 본 시간만큼은 생각하는 시간에서 뺀다
    const spent = performance.now() - t0
    const delay = Math.max(0, (think && action.type !== 'ADVANCE' ? base * (0.6 + Math.random() * 0.8) : base * 0.55) - spent)
    const t = setTimeout(() => actRef.current(action), delay)
    return () => clearTimeout(t)
    // g.actions·g.seats 는 live 가 바뀔 때 함께 바뀐다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, reviewing, speed, stepMode, busy, paused])

  const next = useCallback(() => {
    if (!waitNext) return
    const a = waitNext.action
    setWaitNext(null)
    actRef.current(a)
  }, [waitNext])

  return { waitNext, next }
}

function labelOf(state, action) {
  if (action.type === 'END_TURN') return '차례 끝내기'
  const phase = state.turn.phase
  if (phase === 'start') return `${PHASE_LABEL.draw}로`
  if (phase === 'draw') return `${PHASE_LABEL.play}로`
  return '다음'
}
