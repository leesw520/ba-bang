import CardFace from '../CardFace/CardFace.jsx'
import { backImageOf, copyArtOf } from '../../../content/index.js'
import { suitRankOf, isRedSuit } from '../../labels.js'
import './GameCard.css'

/**
 * 게임 화면용 가벼운 카드 한 장 (Card3D 처럼 기울기·뒤집기 없음).
 * 크기는 부모가 정한 --card-w 를 따른다 (높이는 630×880 비율).
 *   copy  : db.copiesById 의 값 { copyId, card, suit, rank }
 *   card  : 카드 정의
 *   faceDown : 뒷면으로
 *   compact  : 이름만 (작은 카드)
 */
export default function GameCard({ copy, card, faceDown = false, compact = true, mains, className = '', ...rest }) {
  if (faceDown || !card) {
    const back = card ? backImageOf(card) : null
    return (
      <div className={`game-card face-down ${className}`} {...rest}>
        {back ? <img src={back} alt="" draggable={false} /> : <div className="game-card-blank" />}
      </div>
    )
  }
  const art = copyArtOf(copy?.copyId, card, mains)
  const sr = suitRankOf(copy)
  return (
    <div className={`game-card ${className}`} {...rest}>
      {art ? <img src={art.url} alt="" draggable={false} /> : <div className="game-card-blank" />}
      <CardFace card={card} compact={compact} />
      {sr && <span className={`game-card-suit ${isRedSuit(copy.suit) ? 'red' : ''}`}>{sr}</span>}
    </div>
  )
}
