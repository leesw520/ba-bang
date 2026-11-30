/**
 * 손패 부채꼴 배치 계산 (순수 함수, 화면 크기와 무관하게 테스트 가능).
 *
 * 카드가 적으면 넓게 벌리고 많이 기울이고, 많아지면 간격을 좁혀 겹치게 하고 한 장당 각도도 줄인다.
 * 전체 폭은 maxWidth 를 넘지 않는다.
 *
 * @param n          카드 장수
 * @param cardWidth  카드 한 장 폭(px)
 * @param maxWidth   부채꼴 전체가 차지할 수 있는 최대 폭(px)
 * @param focused    손패를 펼쳐 보는 중이면 true (간격 넓게, 덜 기울임)
 * @param hovered    마우스를 올린 카드 순번 (없으면 null). 양옆 카드를 살짝 밀어 낸다
 * @returns [{ x, y, rot, z }] — x: 가운데 기준 가로 위치, y: 아래로 내려가는 정도(px), rot: 기울기(도)
 */
export function fanLayout(n, { cardWidth, maxWidth, focused = false, hovered = null }) {
  if (n <= 0) return []
  const maxStep = cardWidth * (focused ? 0.82 : 0.5)
  const step = n > 1 ? Math.max(cardWidth * 0.12, Math.min(maxStep, (maxWidth - cardWidth) / (n - 1))) : 0
  const perCard = focused ? 4 : 6 // 한 장당 기울기(도)
  const maxSpread = focused ? 28 : 40 // 양 끝 카드 사이 최대 각도
  const angleStep = n > 1 ? Math.min(perCard, maxSpread / (n - 1)) : 0
  const push = focused && hovered != null ? cardWidth * 0.28 : 0

  return Array.from({ length: n }, (_, i) => {
    const t = i - (n - 1) / 2
    const rot = t * angleStep
    // 기울기에 비례해 바깥 카드가 아래로 처지게 (호 모양)
    const rad = (rot * Math.PI) / 180
    const y = (1 - Math.cos(rad)) * cardWidth * 4
    let x = t * step
    if (push && i !== hovered) x += Math.sign(i - hovered) * push
    return { x, y, rot, z: i }
  })
}
