import './CardFace.css'
/**
 * 카드 종류 귀퉁이 표시: 왼쪽 위 삼각형 (세력 엠블럼 뒤).
 * 일시적 = 녹색, 장착 = 파란색. 겹 띠 무늬. 장비 카드와 결속(전용) 카드 모두.
 */
export function kindMarkOf(card) {
  if (card?.type === 'equipment') return card.equip?.slot === 'temporary' ? 'temp' : 'equip'
  if (card?.type === 'bond') return card.use === 'temporary' ? 'temp' : 'equip'
  return null
}

/** 카드 그림 위에 얹는 층 (부모는 position: relative). 크기는 카드 폭(cqw) 기준 */
export default function KindMark({ card }) {
  const kind = kindMarkOf(card)
  if (!kind) return null
  return (
    <div className="kind-mark-layer" aria-hidden="true">
      <div className={`kind-mark kind-${kind}`} />
    </div>
  )
}
