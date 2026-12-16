import { typeLabelOf } from '../../labels.js'
import { factionsById, factionEmblemOf } from '../../../content/index.js'
import CardEffect, { useEffectLayout } from './CardEffect.jsx'
import SkillFace from './SkillFace.jsx'
import KindMark from './KindMark.jsx'
import './CardFace.css'

/** 세력을 모를 때 쓰는 카드 종류별 아이콘 (24×24 SVG path) */
const TYPE_ICON = {
  action: 'M13 2 4 14h7l-1 8 9-12h-7l1-8z', // 번개
  equipment: 'M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5l-8-3z', // 방패
  character: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm-8 9c0-4 3.6-7 8-7s8 3 8 7H4z', // 사람
  role: 'M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7L12 2z', // 별
  bond: 'M10.6 13.4a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.1 1.1 1.4 1.4 1.1-1.1a2 2 0 0 1 2.9 2.9l-3 3a2 2 0 0 1-2.9 0l-1.4 1.4zm2.8-2.8a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1-1.4-1.4-1.1 1.1a2 2 0 0 1-2.9-2.9l3-3a2 2 0 0 1 2.9 0l1.4-1.4z', // 사슬
  status: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h2v7h-2V7zm0 9h2v2h-2v-2z', // 느낌표
}

/**
 * 카드 앞면 위에 겹쳐 그리는 글자 층.
 * 이미지는 카드 전체를 덮는 풀 일러스트로 쓰고, 이름·메인 효과는 아래쪽 띠에만 넣어서 그림을 최대한 가리지 않는다.
 * 크기는 카드 폭 기준(cqw)이라 미리보기·상세 어디서든 같은 비율로 보인다.
 * 왼쪽 위 문양 자리: 세력(학교) 엠블럼. 원작의 무늬(♠♥♦♣) 대신이며 판정에는 쓰이지 않는다 (판정은 주사위).
 * serial: 지금 보여 주는 시리얼 번호, line: 그 일러스트 묶음의 대사 (설명 아래 대사 칸, 이름은 늘 카드 이름),
 * faction: 세력 id (없으면 카드 종류 아이콘). club: 동아리 (지금은 쓰지 않음 — 캐릭터 카드는 그림에 들어 있음).
 * compact: 작은 미리보기용 (이름만 표시).
 * 메인 효과: 큰 아이콘 줄(card.icons) → 작은 보충 글자(card.text) → ※ 문구(card.note), 반투명 검은 판 위에 (CardEffect.jsx).
 * 캐릭터 카드는 아무것도 겹쳐 그리지 않는다 — 이름·소속·생명력까지 카드 그림에 들어 있음.
 * 행동·장비·결속·상태 카드도 글자 층까지 찍은 완성 이미지를 쓰므로 겹쳐 그리지 않는다 (BAKED_TYPES).
 * bake: 완성 이미지를 찍을 때만 (src/render/main.jsx → scripts/render-cards.mjs).
 */
/** 카드 그림에 글자 층까지 들어 있는(완성 이미지) 카드 종류 */
export const BAKED_TYPES = new Set(['action', 'equipment', 'bond', 'status'])

export default function CardFace({ card, serial, line, faction, club, compact = false, bake = false }) {
  const layout = useEffectLayout()
  const f = faction ? factionsById.get(faction) : null
  const emblem = faction ? factionEmblemOf(faction) : null
  // 캐릭터 카드는 이름과 소속만 (능력·EX 스킬은 별도의 작은 카드)
  const isChar = card.type === 'character'
  // 캐릭터 카드는 이름·틀·소속·생명력까지 카드 그림에 들어 있음 (scripts/make-character-cards.py) — 겹쳐 그리지 않음
  if (isChar) return null
  if (BAKED_TYPES.has(card.type) && !bake) return null
  // 스킬 카드(능력 + EX)는 글자 위주의 다른 판
  if (card.type === 'skill') return <SkillFace card={card} compact={compact} />
  return (
    <div className={`card-face-overlay type-${card.type} ${compact ? 'compact' : ''}`} aria-hidden="true">
      <KindMark card={card} />
      <div className={`cf-corner ${emblem ? 'has-emblem' : ''}`} title={f?.name}>
        {emblem ? (
          <img src={emblem} alt="" draggable={false} />
        ) : (
          <svg viewBox="0 0 24 24">
            <path d={TYPE_ICON[card.type] ?? TYPE_ICON.role} />
          </svg>
        )}
      </div>
      {card.type === 'character' && <div className="cf-hp">{'♥'.repeat(card.hp)}</div>}
      {card.equip?.range != null && <div className="cf-range">{card.equip.range}</div>}

      <div className="cf-band">
        {/* 작은 미리보기(덱 뷰어 목록)는 대사가 있으면 대사, 카드 이름은 목록 아래에 따로 */}
        <div className="cf-name">{compact && line ? line : card.name}</div>
        {!compact && (
          <>
            <div className="cf-rule" />
            <CardEffect card={card} layout={layout} className="cf-effect" />
            {/* 맨 아래 줄: 카드 종류 · 대사 · 시리얼 — 대사를 아래로 내려 그림을 더 보이게 */}
            <div className="cf-foot">
              {/* 카드 종류 태그 + 서브 태그 (행동 / 장착, 방해 / 일시적, 결속 …) */}
              <span className="cf-type">{typeLabelOf(card)}</span>
              {line ? <span className="cf-line">“{line}”</span> : <span />}
              <span className="cf-serial">{serial ?? ''}</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

