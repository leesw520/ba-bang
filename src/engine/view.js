/**
 * 플레이어별로 보이는 정보만 남긴 상태. 멀티플레이에서 서버가 각 클라이언트에 보낼 형태.
 * - 다른 사람 손패: 장수(handCount)만
 * - 역할: 보안관·전투 불능·본인만 공개
 * - 덱: 장수(deckCount)만, 난수 상태 제거
 * viewer 가 null 이면 모든 정보를 보여준다 (테스트·관전용).
 */
export function viewFor(state, viewer = null) {
  const v = structuredClone(state)
  delete v.rng
  v.deckCount = v.deck.length
  for (const p of v.players) p.handCount = p.hand.length
  if (viewer == null) return v

  delete v.deck
  for (const item of v.pending) {
    if (item.type === 'choice' && (item.kind === 'yuuka_draw' || item.kind === 'yuuka_qed' || item.secret) && item.player !== viewer) {
      if (item.revealed == null) item.revealed = []
      item.revealed = item.revealed.map(() => null)
      if (item.top) item.top = item.top.map(() => null)
      item.options = item.options.map((o) => ({ ...o, label: '?', copyId: null }))
    }
  }
  for (const p of v.players) {
    if (p.index === viewer) continue
    p.hand = null
    if (p.stash) p.stash = p.stash.map((x) => ({ ...x, copyId: null }))
    if (!p.roleRevealed) {
      p.role = null
      p.roleCard = null
    }
  }
  return v
}

/** 지금 행동해야 하는 플레이어 (대응 대기 중이면 대응할 사람) */
export function actorOf(state) {
  if (state.winner) return null
  const top = state.pending.at(-1)
  if (!top) return state.turn.player
  if (top.type === 'attack') return top.target
  if (top.type === 'duel') return top.current
  if (top.type === 'store') return top.order[0]
  if (top.type === 'choice') return top.player
  return null
}
