import { TYPE_LABEL } from '../../labels.js'
import './CardFace.css'

/**
 * 왼쪽 위 임시 문양. 원작의 무늬(♠♥♦♣) 자리에 나중에 새 문양을 넣을 예정이라, 지금은 카드 종류별 아이콘만 표시.
 * 24×24 기준 SVG path.
 */
const EMBLEM = {
  action: 'M13 2 4 14h7l-1 8 9-12h-7l1-8z', // 번개
  equipment: 'M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5l-8-3z', // 방패
  character: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm-8 9c0-4 3.6-7 8-7s8 3 8 7H4z', // 사람
  role: 'M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7L12 2z', // 별
}

/**
 * 카드 앞면 위에 겹쳐 그리는 글자 층.
 * 이미지는 카드 전체를 덮는 풀 일러스트로 쓰고, 이름·메인 효과는 아래쪽 띠에만 넣어서 그림을 최대한 가리지 않는다.
 * 크기는 카드 폭 기준(cqw)이라 미리보기·상세 어디서든 같은 비율로 보인다.
 * serial: 지금 보여 주는 시리얼 번호, name: 개별 카드 이름 (없으면 카드 정의 이름). compact: 작은 미리보기용 (이름만 표시).
 */
export default function CardFace({ card, serial, name, compact = false }) {
  return (
    <div className={`card-face-overlay type-${card.type} ${compact ? 'compact' : ''}`} aria-hidden="true">
      <div className="cf-corner" title="임시 문양">
        <svg viewBox="0 0 24 24">
          <path d={EMBLEM[card.type] ?? EMBLEM.role} />
        </svg>
      </div>
      {card.type === 'character' && <div className="cf-hp">{'♥'.repeat(card.hp)}</div>}
      {card.equip?.range != null && <div className="cf-range">{card.equip.range}</div>}

      <div className="cf-band">
        <div className="cf-name">{name ?? card.name}</div>
        {!compact && (
          <>
            <div className="cf-rule" />
            <p className="cf-text">{card.text}</p>
            <div className="cf-foot">
              <span>{TYPE_LABEL[card.type]}</span>
              {serial && <span className="cf-serial">{serial}</span>}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
