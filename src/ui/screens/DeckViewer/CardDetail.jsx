import { useCallback, useEffect, useState } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import CardFace from '../../components/CardFace/CardFace.jsx'
import SerialBar from './SerialBar.jsx'
import { backImageOf, mainArtOf, factionsById } from '../../../content/index.js'
import {
  TYPE_LABEL,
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
 * - 콤보박스: 같은 카드군의 다른 시리얼(다른 버전, 예: 시로코 버전 뱅!)로 바꾸기
 * - ←/→: 같은 시리얼 안에서 일러스트 후보 넘기기, ☆: 지금 일러스트를 대표 일러스트로
 * - ↑/↓ 로 목록의 이전·다음 카드, Esc 로 닫기 (3D 보기 중이면 세부 정보 창으로)
 * - "덱" 버튼으로 이 시리얼을 덱에 넣기/빼기 (덱 필요 장수만큼 고름)
 * group: { card, copies, selected, note }, serials: [{ serial, url, source }]
 */
export default function CardDetail({ group, serials, initialSerial, mains = {}, onSetMain, onClose, onPrevCard, onNextCard, onToggleSerial }) {
  const { card, copies, selected, note } = group
  const need = copies.length
  const [serial, setSerial] = useState(initialSerial ?? serials[0]?.serial)
  const [art, setArt] = useState(null) // 지금 보는 일러스트 (null = 대표 일러스트)
  const [viewing, setViewing] = useState(false)
  const [overlay, setOverlay] = useState(false) // 시리얼 드롭다운·선택 목록 창이 열려 있으면 키 입력은 그쪽 몫
  // 덱이 바뀌면 serials 배열이 새로 만들어지므로, 내용(시리얼 목록)이 바뀔 때만 처음 위치로 되돌린다
  const serialsKey = serials.map((s) => s.serial).join()
  useEffect(() => setSerial(initialSerial ?? serials[0]?.serial), [initialSerial, serialsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const index = Math.max(0, serials.findIndex((s) => s.serial === serial))
  const current = serials[index]
  const arts = current?.arts ?? []
  const mainArt = current ? mainArtOf(current, mains) : undefined
  const shown = arts.find((a) => a.art === art) ?? mainArt
  const artIndex = Math.max(0, arts.findIndex((a) => a.art === shown?.art))
  // 직접 고른 대표 일러스트 (없으면 첫 번째 일러스트가 대신 쓰이지만 ☆ 는 비어 있음)
  const pickedMain = current ? (current.serial in mains ? mains[current.serial] : current.main) : null
  const isMain = !!shown && shown.art === pickedMain
  const vp = useViewport()
  const details = card.details ?? []

  /** 다른 시리얼(다른 버전)로: 그 시리얼의 대표 일러스트부터 */
  const selectSerial = useCallback((s) => {
    setSerial(s)
    setArt(null)
  }, [])

  /** 같은 시리얼 안에서 일러스트 후보 넘기기 */
  const step = useCallback(
    (d) => {
      if (arts.length < 2) return
      setArt(arts[(artIndex + d + arts.length) % arts.length].art)
    },
    [arts, artIndex],
  )

  /** ☆: 지금 보는 일러스트를 대표로 / 이미 대표면 지정 해제 */
  const toggleMain = () => {
    if (!current || !shown) return
    onSetMain?.(current.serial, isMain ? null : shown.art)
  }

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
            key={shown?.art}
            size={viewerCardHeight(vp)}
            frontImage={shown?.url}
            backImage={backImageOf(card)}
            overlay={<CardFace card={card} serial={current?.serial} name={current?.name} faction={current?.faction} club={current?.club} />}
            onSingleClick={() => setViewing(false)}
            doubleClickFlips
          />
        </div>
        <p className="viewer-hint">
          클릭: 돌아가기 · 더블클릭: 뒤집기 · ←/→: 이전·다음 일러스트
          {shown?.credit && ` · 출처: ${shown.credit}`}
        </p>
      </div>
    )
  }

  const artH = panelArtHeight(vp)
  return (
    <div className="detail-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={card.name}>
      <div className="detail-panel" onClick={(e) => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} aria-label="닫기">
          ×
        </button>

        <div className="detail-card">
          <button className="detail-art" onClick={() => setViewing(true)} title="3D로 보기" style={{ height: artH, width: Math.round((artH * 5) / 7) }}>
            {shown ? <img src={shown.url} alt={`${current.name} ${shown.art}`} draggable={false} /> : <span className="detail-noimg">이미지 없음</span>}
          </button>
          <p className="detail-hint">클릭: 3D로 보기</p>
        </div>

        <div className="detail-info" style={{ height: artH + 30 }}>
          <div className="detail-scroll">
          <div className="detail-tags">
            <span className={`type-chip type-${card.type}`}>{TYPE_LABEL[card.type]}</span>
            <span className="tag">덱에 {copies.length}장</span>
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
          <h2>{current?.name ?? card.name}</h2>

          {card.type === 'character' ? (
            <CharacterInfo card={card} faction={current?.faction} club={current?.club} />
          ) : (
            <>
              <section className="main-effect">
                <h3>메인 효과 <small>카드에 표시</small></h3>
                <p className="detail-text">{card.text}</p>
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
            카드 코드 {card.code} · id {card.id}
          </p>
          </div>

          {shown?.credit && (
            <p className="art-credit">
              출처: <span>{shown.credit}</span>
            </p>
          )}

          <SerialBar
            serials={serials}
            current={current}
            selected={selected}
            need={need}
            baseName={card.name}
            note={note}
            arts={arts}
            shown={shown}
            artIndex={artIndex}
            isMain={isMain}
            onSelectSerial={selectSerial}
            onStepArt={step}
            onToggleMain={toggleMain}
            onToggleDeck={(s) => onToggleSerial?.(card.id, s)}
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
      {slot('캐릭터 능력', card.ability)}
      {slot('EX 스킬', card.exSkill)}
    </>
  )
}
