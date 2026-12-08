import GameCard from '../../components/GameCard/GameCard.jsx'
import { plainText } from '../../components/CardFace/CardEffect.jsx'
import { cardOfCopy, exhaustedInPlay, inactiveInPlay, playerBadges } from './gameView.js'
import { iconOf, portraitOf } from '../../../content/index.js'
import { GLOSSARY } from '../../glossary.js'

const ROLE_ICON = { leader: '★', guard: '☆', outlaw: '☠', renegade: '◆' }

/** AP 표시: 채운 칸 = 남은 AP, 빈 칸 = 최대 6까지 */
export function ApPips({ ap, max }) {
  return (
    <span className="ap-pips" title={`AP ${ap}/${max}`} data-tip={`남은 AP ${ap} / 최대 ${max}. 쓰지 않은 AP는 다음 차례로 남습니다.`} data-tip-title="AP">
      <b>AP</b>
      {Array.from({ length: Math.max(max, ap) }, (_, k) => (
        <i key={k} className={k < ap ? 'on' : ''} />
      ))}
    </span>
  )
}

/**
 * 테이블 위 플레이어 한 자리.
 *   p        : viewFor 로 걸러진 플레이어 (hand 는 본인만, 나머지는 handCount)
 *   state    : 화면에 그리는 상태 (보호막·뒤집힘 등 표시용)
 *   self     : 시점 플레이어 자리면 true (아래 가운데에 크게)
 *   distance : 시점 플레이어에서 본 거리 (self 면 null), inRange: 사거리 안인지
 *   targetable / onPick : 대상으로 고를 수 있으면 강조 + 클릭
 *   onOpen      : 자리를 누르면 (그 플레이어의 플레이 영역·상태 보기)
 *   onCharacter : 초상화를 누르면 (캐릭터 카드 + 스킬 카드 보기)
 *   spot        : 'source' | 'target' — 방금 행동한 / 대상이 된 자리 강조
 */
export default function Seat({ p, state, db, back, apMax, self = false, isTurn, isActor, distance, inRange, targetable, onPick, onOpen, onCharacter, style, flash, spot, isHuman, exUsable, fx }) {
  const char = cardOfCopy(db, p.character)
  const portrait = portraitOf(char)
  const role = p.roleCard ? cardOfCopy(db, p.roleCard) : null
  const badges = playerBadges(state, db, p.index)

  const cls = [
    'seat',
    self && 'seat-self',
    isTurn && 'is-turn',
    isActor && 'is-actor',
    !p.alive && 'is-dead',
    targetable && 'is-targetable',
    flash && `flash-${flash}`,
    spot && `spot-${spot}`,
    exUsable && 'ex-glow',
  ]
    .filter(Boolean)
    .join(' ')

  const onClick = targetable ? onPick : onOpen
  return (
    <div
      className={cls}
      style={style}
      data-seat={p.index}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick?.()}
      aria-label={targetable ? `${char?.name} 대상으로 고르기` : `${char?.name} 자세히 보기`}
    >
      {exUsable && <span className="ex-fire" aria-hidden="true" />}
      <button
        className="seat-portrait"
        onClick={(e) => {
          if (targetable) return
          e.stopPropagation()
          onCharacter?.()
        }}
        title="캐릭터 카드와 스킬 보기"
      >
        {portrait ? <img className="seat-face" src={portrait} alt="" draggable={false} /> : <GameCard copy={{ copyId: p.character }} card={char} compact />}
        {!p.alive && <span className="seat-dead">전투 불능</span>}
      </button>

      <div className="seat-info">
        <div className="seat-name">
          <span>{char?.name}</span>
          {isHuman && !self && <span className="seat-human" title="사람">👤</span>}
        </div>
        {/* 역할은 공개된 것만 (보안관·전투 불능·내 역할). 모르는 역할은 아무것도 표시하지 않는다 */}
        {role && (
          <div className="seat-role">
            <span className={`role-badge role-${p.role} ${!p.alive ? 'role-revealed' : ''}`} title={role.goal ?? role.text}>
              {ROLE_ICON[p.role]} {role.name}
              {self && !p.roleRevealed && <em> (비공개)</em>}
            </span>
          </div>
        )}
        <div className="seat-hp" aria-label={`생명력 ${p.hp}/${p.maxHp}`}>
          {Array.from({ length: Math.max(p.maxHp, p.hp) }, (_, k) => (
            <span key={k} className={k < p.hp ? (k >= p.maxHp ? 'hp-over' : 'hp-on') : 'hp-off'}>
              ♥
            </span>
          ))}
          <span className="hp-num">
            {p.hp}/{p.maxHp}
          </span>
        </div>
        {p.alive && <ApPips ap={p.ap ?? 0} max={apMax} />}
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
        {badges.length > 0 && (
          <div className="seat-badges">
            {badges.map((b) => (
              <span key={b.key} className={`seat-badge tone-${b.tone}`} data-tip={GLOSSARY[b.tip] ?? b.tip} data-tip-title={b.tip}>
                {b.icon && iconOf(b.icon) && <img src={iconOf(b.icon)} alt="" />}
                {b.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {p.inPlay.length > 0 && (
        <ul className="seat-inplay" aria-label="앞에 놓인 카드">
          {p.inPlay.map((copyId) => {
            const card = cardOfCopy(db, copyId)
            const off = inactiveInPlay(state, db, p.index, copyId)
            const spent = exhaustedInPlay(state, p.index, copyId)
            return (
              <li key={copyId} className={`inplay-chip slot-${card.equip?.slot ?? card.type} ${off ? 'is-off' : ''} ${spent ? 'is-spent' : ''}`} title={`${card.name}${spent ? ' (소진)' : off ? ' (효과 없음)' : ''}\n${plainText(card.text)}`}>
                {spent && <i className="spent-tag">소진</i>}
                {card.name}
                {card.equip?.range != null && <b>{card.equip.range}</b>}
              </li>
            )
          })}
        </ul>
      )}
      {isTurn && <span className="seat-turn-tag">차례</span>}
      {fx && (
        <span key={fx.key} className={`seat-fx fx-${fx.tone}`} aria-hidden>
          {fx.text}
        </span>
      )}
    </div>
  )
}

/** EX 불꽃 무늬를 일그러뜨리는 노이즈 필터 (게임 화면에 1번만 둔다). 움직이지 않는 노이즈 위로 무늬가 흘러 불길처럼 보인다 */
export function ExFireFilter() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="ex-fire-noise" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.09 0.04" numOctaves="2" seed="3" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="10" xChannelSelector="R" yChannelSelector="B" />
      </filter>
    </svg>
  )
}
