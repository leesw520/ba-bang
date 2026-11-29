import { useEffect, useState } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import { frontOf, backImageOf } from '../../../content/index.js'
import {
  TYPE_LABEL,
  IMAGE_SOURCE_LABEL,
  describeEffect,
  describeCheck,
  statsOf,
  suitRankOf,
  isRedSuit,
} from '../../labels.js'

/**
 * 카드 상세 보기 오버레이.
 * prints: 이 카드의 덱 안 실물 카드 목록 (시리얼을 눌러 이미지·무늬 전환), initialSerial: 처음 보여줄 시리얼.
 * ←/→ 로 이전·다음 항목, Esc 로 닫기.
 */
export default function CardDetail({ card, prints, initialSerial, onClose, onPrev, onNext }) {
  const [serial, setSerial] = useState(initialSerial ?? prints[0]?.serial)
  useEffect(() => setSerial(initialSerial ?? prints[0]?.serial), [initialSerial, prints])
  const print = prints.find((p) => p.serial === serial) ?? prints[0]
  const front = frontOf(print)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') onPrev?.()
      else if (e.key === 'ArrowRight') onNext?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onPrev, onNext])

  return (
    <div className="detail-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={card.name}>
      <div className="detail-panel" onClick={(e) => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} aria-label="닫기">
          ×
        </button>

        <div className="detail-card">
          <Card3D key={print.serial} frontImage={front.url} backImage={backImageOf(card)} maxEdge={460} />
          <p className="detail-hint">클릭: 뒤집기 · 더블클릭: 확대</p>
        </div>

        <div className="detail-info">
          <div className="detail-tags">
            <span className={`type-chip type-${card.type}`}>{TYPE_LABEL[card.type]}</span>
            <span className="tag">덱에 {prints.length}장</span>
            <span className={`tag ${front.source === 'sample' ? 'tag-muted' : ''}`}>{IMAGE_SOURCE_LABEL[front.source]}</span>
          </div>
          <h2>{card.name}</h2>
          <p className="detail-text">{card.text}</p>

          <dl className="detail-stats">
            {statsOf(card).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>

          {card.type === 'role' && (
            <section>
              <h3>승리 조건</h3>
              <p>{card.goal}</p>
            </section>
          )}
          {card.effects?.length > 0 && (
            <section>
              <h3>엔진 효과</h3>
              <ul className="effect-list">
                {card.effects.map((e, i) => (
                  <li key={i}>{describeEffect(e)}</li>
                ))}
              </ul>
            </section>
          )}
          {card.equip?.check && (
            <section>
              <h3>판정</h3>
              <ul className="effect-list">
                {describeCheck(card.equip.check).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3>시리얼 ({prints.length})</h3>
            <ul className="serial-list">
              {prints.map((p) => (
                <li key={p.serial}>
                  <button
                    className={`serial-chip ${p.serial === print.serial ? 'active' : ''}`}
                    onClick={() => setSerial(p.serial)}
                    title={p.note ?? p.serial}
                  >
                    <span className="serial-code">{p.serial}</span>
                    {p.suit && <span className={`suit ${isRedSuit(p.suit) ? 'red' : ''}`}>{suitRankOf(p)}</span>}
                    {p.note && <span className="serial-warn">!</span>}
                  </button>
                </li>
              ))}
            </ul>
            {print.note && <p className="serial-note">⚠ {print.serial}: {print.note}</p>}
          </section>

          <p className="detail-id">
            카드 id: {card.id} · 시리얼: {print.serial}
          </p>

          <div className="detail-nav">
            <button onClick={onPrev} disabled={!onPrev}>
              ← 이전
            </button>
            <button onClick={onNext} disabled={!onNext}>
              다음 →
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
