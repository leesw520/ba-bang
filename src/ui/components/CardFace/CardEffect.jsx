import { useSyncExternalStore } from 'react'
import { GLOSSARY, GLOSSARY_RE, CARD_LINKS } from '../../glossary.js'
import { iconOf } from '../../../content/index.js'

/**
 * 카드 메인 효과 그리기: 큰 아이콘 줄(card.icons) + 글자(card.text) + ※ 보충 문구(card.note).
 * 글자 속 표시: {bang} → 작은 아이콘, **뱅!** → 강조.
 */

const ICON_LABEL = {
  inRange: '사정거리 내',
  bang: '뱅!',
  evade: '회피',
  heal: '회복',
  duel: '결투',
  cover: '엄폐물',
  cloud: '빗나감',
  dice: '주사위',
  one: '1명',
  others: '자신을 제외한 모든 플레이어',
  everyone: '모든 플레이어',
  beam: '빔!',
  fear: '공포',
  shield: '보호막',
  reload: '재장전',
  stunned: '혼란',
  summon: '소환',
  immortal: '무적',
  dispel: '정화',
  fury: '분노',
  luck: '행운',
  taunt: '도발',
  mark: '표식',
}

const TOKEN_RE = /(\{[a-zA-Z]+\}|\*\*[^*]+\*\*)/

/**
 * 키워드 아이콘: 여러 카드에서 되풀이되는 키워드는 낱말 앞에 아이콘을 자동으로 붙인다 (글자 속 어디서든).
 * 스킬 하나에만 붙는 아이콘(소환·재장전 등)은 스킬 카드의 icon 칸으로 따로 적는다 (scripts/make-skill-cards.mjs ICONS).
 */
export const KEYWORD_ICON = {
  무적: 'immortal',
  혼란: 'stunned',
  공포: 'fear',
  보호막: 'shield',
  '빔!': 'beam',
  도발: 'taunt',
  표식: 'mark',
  분노: 'fury',
  정화: 'dispel',
}

function KeywordIcon({ word }) {
  const url = iconOf(KEYWORD_ICON[word])
  return url ? <img className="ce-inline ce-keyword" src={url} alt="" title={word} draggable={false} /> : null
}

/**
 * 글자 속 키워드: 아이콘이 있는 키워드는 앞에 아이콘을 붙이고, 용어집에 있는 낱말은 data-tip 으로 설명을 단다
 * (마우스를 올리면 TooltipLayer 가 띄움. 카드 앞면처럼 pointer-events 가 꺼진 곳에서는 뜨지 않음).
 */
export function KeywordText({ text }) {
  if (!text) return null
  return text.split(GLOSSARY_RE).map((part, i) => {
    const linked = CARD_LINKS[part]
    if (linked)
      return (
        <span key={i} className="ce-kw ce-card-link" data-card={linked}>
          {KEYWORD_ICON[part] && <KeywordIcon word={part} />}
          {part}
        </span>
      )
    const tip = GLOSSARY[part]
    if (!tip && !KEYWORD_ICON[part]) return part
    return (
      <span key={i} className={`ce-kw ${KEYWORD_ICON[part] ? '' : 'tip-only'}`} data-tip={tip} data-tip-title={part}>
        {KEYWORD_ICON[part] && <KeywordIcon word={part} />}
        {part}
      </span>
    )
  })
}

/** 표시를 뺀 그냥 글자 (툴팁 등) */
export function plainText(text = '') {
  return text.replace(/\{[a-zA-Z]+\}/g, '').replace(/\*\*([^*]+)\*\*/g, '$1')
}

export function RichText({ text }) {
  if (!text) return null
  return text.split(TOKEN_RE).map((part, i) => {
    const icon = part.match(/^\{([a-zA-Z]+)\}$/)
    if (icon) {
      const url = iconOf(icon[1])
      return url ? <img key={i} className="ce-inline" src={url} alt={ICON_LABEL[icon[1]] ?? icon[1]} draggable={false} /> : null
    }
    const strong = part.match(/^\*\*([^*]+)\*\*$/)
    if (strong)
      return (
        <strong key={i} className="ce-strong">
          <KeywordText text={strong[1]} />
        </strong>
      )
    return <KeywordText key={i} text={part} />
  })
}

export function IconRows({ rows }) {
  if (!rows?.length) return null
  return (
    <div className={`ce-icons rows-${rows.length}`}>
      {rows.map((row, r) => (
        <div key={r} className="ce-row">
          {row.map((name, i) => {
            const url = iconOf(name)
            return url ? <img key={i} src={url} alt={ICON_LABEL[name] ?? name} title={ICON_LABEL[name]} draggable={false} /> : null
          })}
        </div>
      ))}
    </div>
  )
}

/** 아이콘 + 글자 + ※ 문구 묶음. layout: 'below'(글자를 아이콘 아래) | 'side'(옆) */
export default function CardEffect({ card, layout = 'below', className = '' }) {
  const hasIcons = card.icons?.length > 0
  if (!hasIcons && !card.text && !card.note) return null
  return (
    <div className={`card-effect ${hasIcons ? `layout-${layout}` : 'no-icons'} ${className}`}>
      <IconRows rows={card.icons} />
      <div className="ce-body">
        {card.text && (
          <p className="ce-text">
            <RichText text={card.text} />
          </p>
        )}
        {card.note && (
          <p className="ce-note">
            ※ <RichText text={card.note} />
          </p>
        )}
      </div>
    </div>
  )
}

/* 설명 배치(아래/옆)는 아직 정하는 중이라 화면에서 바꿀 수 있게 기억해 둔다 */
const LAYOUT_KEY = 'card-effect-layout'
const listeners = new Set()
function readLayout() {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'side' ? 'side' : 'below'
  } catch {
    return 'below'
  }
}
export function setEffectLayout(v) {
  try {
    localStorage.setItem(LAYOUT_KEY, v)
  } catch {
    /* 저장 못 해도 이번 화면에서는 바뀜 */
  }
  listeners.forEach((f) => f())
}
export function useEffectLayout() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    readLayout,
    () => 'below',
  )
}
