import { useCallback, useEffect, useState } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import CardFace from '../../components/CardFace/CardFace.jsx'
import KindMark from '../../components/CardFace/KindMark.jsx'
import CardEffect from '../../components/CardFace/CardEffect.jsx'
import SerialBar from './SerialBar.jsx'
import { backImageOf, factionsById, skillCardOf, bondCardsOf, cardsById, iconOf } from '../../../content/index.js'
import { SkillLine } from '../../components/CardFace/SkillFace.jsx'
import { KeywordText } from '../../components/CardFace/CardEffect.jsx'
import {
  typeLabelOf,
  IMAGE_SOURCE_LABEL,
  statsOf,
} from '../../labels.js'

const INFO_WIDTH = 400 // 오른쪽 정보 칸 폭(px)

/** 창 크기를 따라가는 값 */
function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight })
  const [vp, setVp] = useState(read)
  useEffect(() => {
    const onResize = () => setVp(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return vp
}

/** 세부 정보 창의 고정 일러스트 높이: 창 안에 여유 있게 들어가는 크기 */
function panelArtHeight({ w, h }) {
  const byHeight = h - 170
  const byWidth = w < 900 ? (w - 64) * 1.4 : (w - INFO_WIDTH - 160) * 1.4
  return Math.round(Math.max(320, Math.min(780, byHeight, byWidth)))
}

/** 3D 보기 카드 높이: 기울기·광택이 잘리지 않도록 화면 가장자리에서 여유를 둔다 */
function viewerCardHeight({ w, h }) {
  return Math.round(Math.max(320, Math.min(1000, h - 150, (w - 80) * 1.4)))
}

/**
 * 카드 상세 보기.
 * - 세부 정보 창: 왼쪽 고정 일러스트(글자 없음) + 오른쪽 설명(메인 효과·세부 효과 모두 표시)
 * - 일러스트를 클릭하면 창 없이 카드 목록 위에 3D 카드가 뜨는 보기 모드. 카드를 다시 클릭하면 세부 정보 창으로
 * - 개별 카드(copyIndex 있음): 이 덱 카드(예: P01#01) 한 장에 입힐 일러스트 고르기 — 캐릭터 콤보 → 그 캐릭터의 일러스트 콤보. 바로 저장
 * - 카드군(copyIndex = null): 일러스트 둘러보기만
 * - ↑/↓ 로 목록의 이전·다음 카드, Esc 로 닫기 (3D 보기 중이면 세부 정보 창으로)
 * group: { card, copies, selected, note }, serials: serialsOf(card)
 */
export default function CardDetail({ group, serials, copyIndex, initialSerial, onAssign, onClose, onPrevCard, onNextCard }) {
  const { card, copies, selected } = group
  const [serial, setSerial] = useState(initialSerial ?? serials[0]?.serial)
  const [viewing, setViewing] = useState(false)
  const [overlay, setOverlay] = useState(false) // 캐릭터 드롭다운이 열려 있으면 키 입력은 그쪽 몫
  useEffect(() => setSerial(initialSerial ?? serials[0]?.serial), [initialSerial, serials])
  const current = serials.find((s) => s.serial === serial) ?? serials[0]
  const shown = current
  // ←/→ 로 넘겨 볼 같은 묶음(캐릭터)의 일러스트
  const groupSerials = current ? serials.filter((s) => s.group === current.group) : []
  const groupIndex = Math.max(0, groupSerials.findIndex((s) => s.serial === current?.serial))
  const vp = useViewport()
  const details = card.details ?? []

  /** 다른 일러스트로: 개별 카드면 그 카드에 바로 저장 */
  const selectSerial = useCallback(
    (s) => {
      setSerial(s)
      if (copyIndex != null && s !== initialSerial) onAssign?.(copyIndex, s)
    },
    [copyIndex, initialSerial, onAssign],
  )

  /** 같은 묶음 안에서 일러스트 넘기기 */
  const step = useCallback(
    (d) => {
      if (groupSerials.length < 2) return
      selectSerial(groupSerials[(groupIndex + d + groupSerials.length) % groupSerials.length].serial)
    },
    [groupSerials, groupIndex, selectSerial],
  )

  useEffect(() => {
    const onKey = (e) => {
      if (overlay) return
      if (e.key === 'Escape') (viewing ? setViewing(false) : onClose())
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowUp') onPrevCard?.()
      else if (e.key === 'ArrowDown') onNextCard?.()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onPrevCard, onNextCard, viewing, step, overlay])

  if (viewing) {
    return (
      <div className="viewer-backdrop" onClick={() => setViewing(false)} role="dialog" aria-modal="true" aria-label={`${card.name} 3D 보기`}>
        <div onClick={(e) => e.stopPropagation()}>
          <Card3D
            key={shown?.serial}
            size={viewerCardHeight(vp)}
            frontImage={shown?.url}
            backImage={backImageOf(card)}
            overlay={<CardFace card={card} serial={current?.serial} line={current?.line} faction={current?.faction} club={current?.club} />}
            onSingleClick={() => setViewing(false)}
            doubleClickFlips
          />
        </div>
        <p className="viewer-hint">
          클릭: 돌아가기 · 더블클릭: 뒤집기 · ←/→: 같은 캐릭터의 이전·다음 일러스트
          {shown?.credit && ` · 출처: ${shown.credit}`}
        </p>
      </div>
    )
  }

  const artH = panelArtHeight(vp)
  return (
    <div className="detail-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={card.name}>
      <div className="detail-panel tips-on" onClick={(e) => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} aria-label="닫기">
          ×
        </button>

        <div className="detail-card">
          <button className="detail-art" onClick={() => setViewing(true)} title="3D로 보기" style={{ height: artH, width: Math.round((artH * 5) / 7) }}>
            {shown ? <img src={shown.url} alt={`${current.name} ${shown.serial}`} draggable={false} /> : <span className="detail-noimg">이미지 없음</span>}
            {card.type === 'skill' && <CardFace card={card} />}
            <KindMark card={card} />
          </button>
          <p className="detail-hint">클릭: 3D로 보기</p>
        </div>

        <div className="detail-info" style={{ height: artH + 30 }}>
          <div className="detail-scroll">
          <div className="detail-tags">
            <span className={`type-chip type-${card.type}`}>{typeLabelOf(card)}</span>
            <span className="tag">{copyIndex != null ? `카드 ${copies[copyIndex].copyId} (${copyIndex + 1} / ${copies.length})` : `덱에 ${copies.length}장`}</span>
            {shown && <span className={`tag ${shown.source === 'sample' ? 'tag-muted' : ''}`}>{IMAGE_SOURCE_LABEL[shown.source]}</span>}
            {current?.faction && factionsById.get(current.faction) && !factionsById.get(current.faction).neutral && (
              <span className="tag faction-tag" title="세력 · 동아리">
                {factionsById.get(current.faction).name}
                {current.club && ` · ${current.club}`}
              </span>
            )}
            {current?.allTags.map((tg) => (
              <span key={tg} className={`tag serial-tag ${tg === card.name ? 'base' : ''}`} title={tg === card.name ? '카드군' : '태그'}>
                #{tg}
              </span>
            ))}
          </div>
          <h2>{card.name}</h2>
          {current?.line && (
            <p className="detail-line" title="대사">
              “{current.line}”
            </p>
          )}
          {current?.flavor && <p className="detail-flavor" title="플레이버 텍스트">{current.flavor}</p>}

          {card.type === 'character' ? (
            <CharacterInfo card={card} faction={current?.faction} club={current?.club} />
          ) : card.type === 'skill' ? (
            <SkillInfo card={card} />
          ) : (
            <>
              <section className="main-effect">
                <h3>메인 효과 <small>카드에 표시</small></h3>
                <div className="detail-text detail-effect">
                  <CardEffect card={card} layout="side" />
                </div>
              </section>

              <section>
                <h3>세부 효과</h3>
                {details.length > 0 ? (
                  <ul className="detail-details">
                    {details.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="detail-empty">추가 설명이 없습니다.</p>
                )}
              </section>
              {card.type === 'bond' && (
                <section>
                  <h3>결속 <small>{cardsById.get(card.owner)?.name} 전용</small></h3>
                  <p className="detail-text">소유권을 다른 플레이어에게 넘길 수 없다 (강탈 등). 플레이 영역을 벗어나면 결속 더미로 돌아간다.</p>
                </section>
              )}
            </>
          )}

          {card.type === 'role' && (
            <section>
              <h3>승리 조건</h3>
              <p>{card.goal}</p>
            </section>
          )}

          {card.type !== 'character' && statsOf(card).length > 0 && (
            <dl className="detail-stats">
              {statsOf(card).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}

          <p className="detail-id">
            카드 코드 {card.code}
            {copyIndex != null && ` · 카드 번호 ${copies[copyIndex].copyId}`}
            {current && ` · 일러스트 ${current.serial}`} · id {card.id}
          </p>
          </div>

          {shown?.credit && (
            <p className="art-credit">
              출처: <span>{shown.credit}</span>
            </p>
          )}

          <SerialBar
            card={card}
            serials={serials}
            current={current}
            copies={copies}
            selected={selected}
            copyIndex={copyIndex}
            note={group.note}
            groupSerials={groupSerials}
            groupIndex={groupIndex}
            onSelectSerial={selectSerial}
            onStep={step}
            onOverlayChange={setOverlay}
          />
        </div>
      </div>
    </div>
  )
}

/**
 * 캐릭터 카드 상세: 세력 → 동아리 → 생명력 → 캐릭터 능력 → EX 스킬.
 * 능력·EX 스킬은 카드 데이터의 ability / exSkill (없으면 "미정" 자리만). 나중에 별도의 작은 카드로 만든다.
 */
function CharacterInfo({ card, faction, club }) {
  const f = faction ? factionsById.get(faction) : null
  const skill = skillCardOf(card.id)
  const bonds = bondCardsOf(card.id)
  const slot = (label, value) => (
    <section className="main-effect">
      <h3>{label}</h3>
      <p className={`detail-text ${value ? '' : 'is-empty'}`}>{value ?? '미정'}</p>
    </section>
  )
  return (
    <>
      <dl className="detail-stats char-stats">
        <div>
          <dt>세력</dt>
          <dd>{f && !f.neutral ? f.name : '없음'}</dd>
        </div>
        <div>
          <dt>동아리</dt>
          <dd>{club ?? '없음'}</dd>
        </div>
        <div>
          <dt>생명력</dt>
          <dd>{'♥'.repeat(card.hp)} {card.hp}</dd>
        </div>
      </dl>
      {skill ? (
        <SkillInfo card={skill} />
      ) : (
        <>
          {slot('캐릭터 능력', card.ability)}
          {slot('EX 스킬', card.exSkill)}
        </>
      )}
      {bonds.length > 0 && slot('결속 카드', bonds.map((b) => b.name).join(', '))}
    </>
  )
}

/** 스킬 카드 상세: 고유 능력과 EX를 블록마다 (타이밍·적용 단계·효과·제한) */
function SkillInfo({ card }) {
  // key: 칸 이름(E1·E1′)은 구분용으로만 쓰고 화면에는 "능력"/"EX"만
  const block = (key, b, ex, head = key) => (
    <section className="main-effect" key={key}>
      <h3>
        {head} {b.icon && <img className="detail-skill-icon" src={iconOf(b.icon)} alt="" draggable={false} />}
        {b.name} {ex && <small>AP {b.ap}</small>}
      </h3>
      <div className="detail-text detail-skill">
        {b.lines.map((l) => (
          <SkillLine key={l} text={l} />
        ))}
      </div>
      {b.limits?.length > 0 && (
        <ul className="detail-details">
          {b.limits.map((l) => (
            <li key={l}>
              제한: <KeywordText text={l} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
  return (
    <>
      {card.pending && <p className="detail-empty">미정: {card.pending}</p>}
      {card.ability ? block('능력', card.ability) : <p className="detail-empty">고유 능력 미정</p>}
      {card.ex ? card.ex.map((e) => block(`EX ${e.slot}`, e, true, 'EX 스킬')) : <p className="detail-empty">EX 스킬 미정</p>}
    </>
  )
}
