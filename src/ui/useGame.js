import { useCallback, useMemo, useState } from 'react'
import { createEngine, RuleError } from '../engine/index.js'
import { gameSetupOf } from '../content/index.js'
import { secureRandomInt } from './random.js'

/**
 * 게임 한 판의 상태 보관 (화면 ↔ 엔진 연결).
 * - start({ deck, playerCount, seed }) : 새 게임. seed 가 비면 무작위
 * - act(action) : 엔진에 행동 적용. 규칙 위반이면 error 에 메시지를 남기고 false
 * - undo() : 바로 전 상태로 (상태 기록을 통째로 보관)
 * - restart() : 같은 덱·인원·시드로 처음부터 (재현 테스트용)
 * - quit() : 게임 끝내고 설정 화면으로
 */
export function useGame() {
  const [game, setGame] = useState(null) // { engine, db, options, history: [state] }
  const [error, setError] = useState(null)

  const start = useCallback(({ deck, playerCount, seed }) => {
    const { db, deck: engineDeck } = gameSetupOf(deck)
    const engine = createEngine(db)
    const s = seed === '' || seed == null ? secureRandomInt(1_000_000_000) : Number(seed)
    try {
      const first = engine.newGame({ deck: engineDeck, playerCount, seed: s })
      setGame({ engine, db, options: { deck, playerCount, seed: s }, history: [first] })
      setError(null)
      return true
    } catch (e) {
      if (!(e instanceof RuleError)) throw e
      setError(e.message)
      return false
    }
  }, [])

  const act = useCallback(
    (action) => {
      if (!game) return false
      try {
        const next = game.engine.apply(game.history.at(-1), action)
        setGame((g) => ({ ...g, history: [...g.history, next] }))
        setError(null)
        return true
      } catch (e) {
        if (!(e instanceof RuleError)) throw e
        setError(e.message)
        return false
      }
    },
    [game],
  )

  const undo = useCallback(() => {
    setGame((g) => (g && g.history.length > 1 ? { ...g, history: g.history.slice(0, -1) } : g))
    setError(null)
  }, [])

  const restart = useCallback(() => {
    if (game) start(game.options)
  }, [game, start])

  const quit = useCallback(() => {
    setGame(null)
    setError(null)
  }, [])

  const state = game?.history.at(-1) ?? null
  const actions = useMemo(() => (game && state ? game.engine.listActions(state) : []), [game, state])

  return {
    game,
    state,
    db: game?.db ?? null,
    engine: game?.engine ?? null,
    actions,
    error,
    clearError: () => setError(null),
    canUndo: (game?.history.length ?? 0) > 1,
    start,
    act,
    undo,
    restart,
    quit,
  }
}
