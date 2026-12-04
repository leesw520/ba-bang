import GameCard from '../../components/GameCard/GameCard.jsx'
import { plainText } from '../../components/CardFace/CardEffect.jsx'
import { cardOfCopy } from './gameView.js'
import { portraitOf } from '../../../content/index.js'

const ROLE_ICON = { leader: '★', guard: '☆', outlaw: '☠', renegade: '◆' }

/**
 * 테이블 위 플레이어 한 자리.
 *   p        : viewFor 로 걸러진 플레이어 (hand 는 본인만, 나머지는 handCount)
 *   self     : 지금 시점의 플레이어 자리면 true (아래 가운데에 크게)
 *   distance : 시점 플레이어에서 본 거리 (self 면 null), inRange: 사거리 안인지
 *   targetable / onPick : 대상으로 고를 수 있으면 강조 + 클릭
 *   onCardPick : 앞에 놓인 카드를 직접 고를 수 있을 때 (강탈·캣 벌로우) copyId → void
 */
export default function Seat({ p, db, back, self = false, isTurn, isActor, distance, inRange, targetable, onPick, style, flash }) {
  const char = cardOfCopy(db, p.character)
  const portrait = portraitOf(char) // 학생 초상화 (없으면 캐릭터 카드를 작게)
  const role = p.roleCard ? cardOfCopy(db, p.roleCard) : null

  const cls = [
    'seat',
    self && 'seat-self',
    isTurn && 'is-turn',
    isActor && 'is-actor',
    !p.alive && 'is-dead',
    targetable && 'is-targetable',
    flash && `flash-${flash}`,
  ]
    .filter(Boolean)
    .join(' ')

  const Tag = targetable ? 'button' : 'div'
  return (
    <Tag className={cls} style={style} onClick={targetable ? onPick : undefined} aria-label={targetable ? `P${p.index + 1} 대상으로 고르기` : undefined}>
      <div className="seat-portrait">
        {portrait ? (
          <img className="seat-face" src={portrait} alt="" draggable={false} />
        ) : (
          <GameCard copy={{ copyId: p.character }} card={char} compact />
        )}
        {!p.alive && <span className="seat-dead">탈락</span>}
      </div>

      <div className="seat-info">
        <div className="seat-name">
          <span className="seat-no">P{p.index + 1}</span>
          <span>{char?.name}</span>
        </div>
        <div className="seat-role">
          {role ? (
            <span className={`role-badge role-${p.role}`} title={role.goal ?? role.text}>
              {ROLE_ICON[p.role]} {role.name}
              {self && !p.roleRevealed && <em> (비공개)</em>}
            </span>
          ) : (
            <span className="role-badge role-hidden">? 역할 비공개</span>
          )}
        </div>
        <div className="seat-hp" aria-label={`생명력 ${p.hp}/${p.maxHp}`}>
          {Array.from({ length: p.maxHp }, (_, k) => (
            <span key={k} className={k < p.hp ? 'hp-on' : 'hp-off'}>
              ♥
            </span>
          ))}
          <span className="hp-num">
            {p.hp}/{p.maxHp}
          </span>
        </div>
        {!self && (
          <div className="seat-meta">
            <span className="seat-handcount" title="손패 장수">
              {back ? <img src={back} alt="" /> : <span className="mini-back" />}×{p.handCount}
            </span>
            {distance != null && p.alive && (
              <span className={`seat-dist ${inRange ? 'in-range' : ''}`} title={inRange ? '내 사거리 안' : '내 사거리 밖'}>
                거리 {distance}
              </span>
            )}
          </div>
        )}
      </div>

      {p.inPlay.length > 0 && (
        <ul className="seat-inplay" aria-label="앞에 놓인 카드">
          {p.inPlay.map((copyId) => {
            const card = cardOfCopy(db, copyId)
            return (
              <li key={copyId} className={`inplay-chip slot-${card.equip?.slot ?? 'x'}`} title={plainText(card.text)}>
                {card.name}
                {card.equip?.range != null && <b>{card.equip.range}</b>}
              </li>
            )
          })}
        </ul>
      )}
      {isTurn && <span className="seat-turn-tag">차례</span>}
    </Tag>
  )
}
