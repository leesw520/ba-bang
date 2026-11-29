/**
 * 게임 엔진 진입점. React·Vite 와 무관한 순수 JS.
 *
 *   const engine = createEngine({ cardsById, printsBySerial })
 *   let state = engine.newGame({ deck, playerCount: 5, seed: 42 })
 *   state = engine.apply(state, { type: 'DRAW', player: 0 })
 *
 * apply 는 원래 상태를 바꾸지 않고 새 상태를 돌려준다. 규칙 위반이면 RuleError 를 던진다.
 *
 * 행동(action) 종류
 *   DRAW     { player }                                   뽑기 단계: 2장 뽑기
 *   PLAY     { player, serial, target?, targetCard? }     손패의 카드 사용
 *   RESPOND  { player, serial | null }                    공격·결투·매점 대응 (null = 내지 않음)
 *   END_TURN { player, discard?: [serial] }               턴 종료 (손패가 체력보다 많으면 그만큼 버림)
 */
import { cardOf, fail, RuleError } from './helpers.js'
import { createGame } from './setup.js'
import { drawPhase, endTurn } from './turn.js'
import { playCard } from './effects/index.js'
import { respond, responderOf, settle } from './pending.js'
import { viewFor, actorOf } from './view.js'

export { RuleError, viewFor, actorOf }

function requireTurn(s, i, phase) {
  if (s.pending.length) fail('다른 플레이어의 대응을 기다리는 중입니다.')
  if (s.turn.player !== i) fail('지금은 그 플레이어의 차례가 아닙니다.')
  if (s.turn.phase !== phase) fail(phase === 'draw' ? '뽑기 단계가 아닙니다.' : '먼저 카드를 뽑아야 합니다.')
}

export function apply(db, state, action) {
  if (state.winner) fail('게임이 이미 끝났습니다.')
  const s = structuredClone(state)
  const ctx = { s, db }
  const i = action.player
  if (!s.players[i]?.alive) fail('행동할 수 없는 플레이어입니다.')

  switch (action.type) {
    case 'DRAW':
      requireTurn(s, i, 'draw')
      drawPhase(ctx, i)
      break
    case 'PLAY':
      requireTurn(s, i, 'play')
      playCard(ctx, i, action)
      break
    case 'RESPOND':
      respond(ctx, i, action)
      break
    case 'END_TURN':
      requireTurn(s, i, 'play')
      endTurn(ctx, i, action.discard ?? [])
      break
    default:
      fail(`알 수 없는 행동: ${action.type}`)
  }
  settle(ctx)
  return s
}

/** 실제로 적용해 보고 되는 것만 남긴다 */
function filterLegal(db, state, candidates) {
  return candidates.filter((a) => {
    try {
      apply(db, state, a)
      return true
    } catch (e) {
      if (e instanceof RuleError) return false
      throw e
    }
  })
}

/**
 * 지금 가능한 행동 목록 (화면의 버튼 활성화, 테스트, 나중의 AI 에 사용).
 * 대상이 여럿인 카드는 대상마다 하나씩 나열한다. 손패 대상은 targetCard: 'hand' 하나로 묶는다.
 */
export function listActions(db, state) {
  if (state.winner) return []
  const s = state
  const top = s.pending.at(-1)

  if (top) {
    const i = responderOf(top)
    const p = s.players[i]
    if (top.type === 'store') return top.revealed.map((serial) => ({ type: 'RESPOND', player: i, serial }))
    const options = [...new Set(p.hand)].map((serial) => ({ type: 'RESPOND', player: i, serial }))
    return [...filterLegal(db, s, options), { type: 'RESPOND', player: i, serial: null }]
  }

  const i = s.turn.player
  const p = s.players[i]
  if (s.turn.phase === 'draw') return [{ type: 'DRAW', player: i }]
  if (s.turn.phase !== 'play') return []

  const others = s.players.filter((q) => q.alive && q.index !== i)
  const candidates = []
  for (const serial of p.hand) {
    const card = cardOf(db, serial)
    candidates.push({ type: 'PLAY', player: i, serial })
    const needsCard = card.effects?.some((e) => e.kind === 'steal' || e.kind === 'force_discard')
    if (card.type === 'action' || card.equip?.placeOn === 'other_player') {
      for (const q of others) {
        if (!needsCard) candidates.push({ type: 'PLAY', player: i, serial, target: q.index })
        else
          for (const targetCard of ['hand', ...q.inPlay])
            candidates.push({ type: 'PLAY', player: i, serial, target: q.index, targetCard })
      }
    }
  }
  const excess = Math.max(0, p.hand.length - p.hp)
  candidates.push({ type: 'END_TURN', player: i, discard: p.hand.slice(0, excess) })
  return filterLegal(db, s, candidates)
}

export function createEngine(db) {
  return {
    newGame: (opts) => createGame(db, opts),
    apply: (state, action) => apply(db, state, action),
    listActions: (state) => listActions(db, state),
    viewFor,
    actorOf,
  }
}
