import { useCallback, useMemo, useState } from 'react'
import { createEngine, RuleError } from '../engine/index.js'
import { aiPickCharacter } from '../engine/ai.js'
import { gameSetupOf } from '../content/index.js'
import { secureRandomInt } from './random.js'

/**
 * 게임 한 판의 상태 보관 (화면 ↔ 엔진 연결).
 * - start({ deck, playerCount, seed, mode, humanSeat }) : 새 게임. seed 가 비면 무작위
 *     mode: 'single' = 나 + 컴퓨터, 'hotseat' = 모든 자리를 사람이 번갈아, 'watch' = 컴퓨터끼리 관전
 * - act(action) : 엔진에 행동 적용. 규칙 위반이면 error 에 메시지를 남기고 false
 * - 혼자 하기는 start 뒤 캐릭터 고르기(draft) 단계를 거친다 → pickCharacter(copyId) 로 게임 시작
 * - restart() : 같은 덱·인원·시드·캐릭터로 처음부터 (재현 테스트용)
 * - quit() : 게임 끝내고 설정 화면으로
 *
 * 되돌리기는 없다 (주사위·숨은 정보가 있어서 되돌리면 결과를 고를 수 있게 됨).
 * 대신 history 에 모든 상태를 남겨 두어 돌려보기(읽기 전용)로 지난 장면을 다시 볼 수 있다.
 */
export function useGame() {
  const [game, setGame] = useState(null) // { engine, db, options, seats: ['human'|'ai'], history: [state] }
  const [error, setError] = useState(null)

  // 캐릭터 고르기 단계 (혼자 하기): { engine, db, options, role, roleCard, candidates }
  const [draft, setDraft] = useState(null)

  const begin = useCallback((engine, db, options, picks) => {
    const { playerCount, mode, humanSeat } = options
    const first = engine.newGame({ deck: options.engineDeck, playerCount, seed: options.seed, picks })
    const seats = Array.from({ length: playerCount }, (_, i) =>
      mode === 'hotseat' ? 'human' : mode === 'watch' ? 'ai' : i === humanSeat ? 'human' : 'ai',
    )
    setGame({ engine, db, options, seats, history: [first] })
    setDraft(null)
    setError(null)
  }, [])

  const start = useCallback(
    ({ deck, playerCount, seed, mode = 'single', humanSeat = 0, level = 'intermediate', persona = 'mixed' }) => {
      const { db, deck: engineDeck } = gameSetupOf(deck)
      const engine = createEngine(db)
      const s = seed === '' || seed == null ? secureRandomInt(1_000_000_000) : Number(seed)
      const options = { deck, engineDeck, playerCount, seed: s, mode, humanSeat, level, persona }
      try {
        if (mode === 'single') {
          // 혼자 하기: 역할을 먼저 받고 후보 중에서 캐릭터를 고른다
          const c = engine.characterCandidates({ deck: engineDeck, playerCount, seed: s })
          setDraft({ engine, db, options, role: c.roles[humanSeat], roleCard: c.roleCards[humanSeat], candidates: c.candidates[humanSeat] })
          setError(null)
        } else {
          // 관전·핫시트: 모든 자리가 역할과 궁합이 좋은 후보를 고른다
          const c = engine.characterCandidates({ deck: engineDeck, playerCount, seed: s })
          begin(engine, db, options, Object.fromEntries(c.candidates.map((list, i) => [i, aiPickCharacter(db, c.roles[i], list, s, i, level)])))
        }
        return true
      } catch (e) {
        if (!(e instanceof RuleError)) throw e
        setError(e.message)
        return false
      }
    },
    [begin],
  )

  /** 캐릭터 고르기 확정 → 게임 시작. 컴퓨터 자리는 자기 후보의 첫 번째 */
  const pickCharacter = useCallback(
    (copyId) => {
      if (!draft) return
      try {
        // 컴퓨터 자리는 자기 역할과 궁합이 좋은 후보를 고른다
        const { playerCount, seed, engineDeck, humanSeat, level } = draft.options
        const c = draft.engine.characterCandidates({ deck: engineDeck, playerCount, seed })
        const picks = Object.fromEntries(c.candidates.map((list, i) => [i, aiPickCharacter(draft.db, c.roles[i], list, seed, i, level)]))
        begin(draft.engine, draft.db, draft.options, { ...picks, [humanSeat]: copyId })
      } catch (e) {
        if (!(e instanceof RuleError)) throw e
        setError(e.message)
      }
    },
    [draft, begin],
  )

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

  // 같은 덱·인원·시드·캐릭터로 처음부터
  const restart = useCallback(() => {
    if (!game) return
    const picks = Object.fromEntries(game.history[0].players.map((p) => [p.index, p.character]))
    begin(game.engine, game.db, game.options, game.options.mode === 'single' ? picks : {})
  }, [game, begin])

  const quit = useCallback(() => {
    setGame(null)
    setDraft(null)
    setError(null)
  }, [])

  const state = game?.history.at(-1) ?? null
  const actions = useMemo(() => (game && state ? game.engine.listActions(state) : []), [game, state])

  return {
    game,
    state,
    history: game?.history ?? [],
    seats: game?.seats ?? [],
    mode: game?.options.mode ?? 'single',
    level: game?.options.level ?? 'intermediate',
    persona: game?.options.persona ?? 'mixed',
    db: game?.db ?? null,
    engine: game?.engine ?? null,
    actions,
    error,
    clearError: () => setError(null),
    draft,
    pickCharacter,
    start,
    act,
    restart,
    quit,
  }
}
