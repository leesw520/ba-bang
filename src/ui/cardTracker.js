/**
 * 게임 중 카드 목록(덱 트래커)용: 지금 게임의 플레이 카드가 어디에 있는지, 보는 사람(me)이 알 수 있는 만큼만 센다.
 * - 버린 더미, 플레이어 앞에 놓인 카드, 내 손패 = 보이는 카드
 * - 뽑을 더미와 다른 사람 손패 = 보이지 않는 카드 (어느 쪽인지 알려 주지 않는다)
 *
 * @param state 엔진 상태
 * @param me 보는 사람 자리 번호 (null = 손패를 아무도 보지 않음)
 * @param playCards 이 게임 덱의 플레이 카드 copyId 목록 (결속·상태 카드는 세지 않는다). 없으면 모두 센다
 * @returns { loc: Map<copyId, 'discard'|'play'|'hand'>, summary: { deck, discard, play, hand, otherHands } }
 */
export function trackCards(state, me, playCards) {
  const loc = new Map()
  const inDeck = playCards ? new Set(playCards) : null
  const counts = (list) => (inDeck ? list.filter((c) => inDeck.has(c)) : list)
  if (!state) return { loc, summary: { deck: 0, discard: 0, play: 0, hand: 0, otherHands: 0 } }
  const discard = counts(state.discard ?? [])
  for (const c of discard) loc.set(c, 'discard')
  let hand = 0
  let play = 0
  let otherHands = 0
  state.players.forEach((p, i) => {
    for (const c of counts(p.inPlay ?? [])) {
      loc.set(c, 'play')
      play += 1
    }
    const h = counts(p.hand)
    if (i === me) {
      for (const c of h) loc.set(c, 'hand')
      hand = h.length
    } else otherHands += h.length
  })
  return {
    loc,
    summary: {
      deck: counts(state.deck ?? []).length,
      discard: discard.length,
      play,
      hand,
      otherHands,
    },
  }
}

export const LOC_LABEL = { discard: '버림', play: '앞', hand: '손패' }
