import CardFace from '../CardFace/CardFace.jsx'
import { backImageOf, copySerialOf } from '../../../content/index.js'
import './GameCard.css'

/**
 * 게임 화면용 가벼운 카드 한 장 (Card3D 처럼 기울기·뒤집기 없음).
 * 크기는 부모가 정한 --card-w 를 따른다 (높이는 630×880 비율. 스킬 카드는 글 길이에 맞춰 높이가 정해짐).
 *   copy  : db.copiesById 의 값 { copyId, card, serial } (serial = 이 카드에 고른 일러스트)
 *   card  : 카드 정의
 *   faceDown : 뒷면으로
 *   compact  : 이름만 (작은 카드)
 */
export default function GameCard({ copy, card, faceDown = false, compact = true, className = '', ...rest }) {
  if (faceDown || !card) {
    const back = card ? backImageOf(card) : null
    return (
      <div className={`game-card face-down ${className}`} {...rest}>
        {back ? <img src={back} alt="" draggable={false} /> : <div className="game-card-blank" />}
      </div>
    )
  }
  const shown = copySerialOf(copy?.serial, card)
  const fluid = card.type === 'skill' && !compact
  return (
    <div className={`game-card ${fluid ? 'is-fluid' : ''} ${className}`} {...rest}>
      {shown ? <img src={shown.url} alt="" draggable={false} /> : <div className="game-card-blank" />}
      <CardFace card={card} line={compact ? undefined : shown?.line} faction={shown?.faction} club={shown?.club} compact={compact} />
    </div>
  )
}
