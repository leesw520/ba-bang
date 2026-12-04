import { useSyncExternalStore } from 'react'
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
}

const TOKEN_RE = /(\{[a-zA-Z]+\}|\*\*[^*]+\*\*)/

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
    if (strong) return <strong key={i} className="ce-strong">{strong[1]}</strong>
    return part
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
