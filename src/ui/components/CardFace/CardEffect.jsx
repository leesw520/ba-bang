import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { GLOSSARY, GLOSSARY_RE, CARD_LINKS } from '../../glossary.js'
import { iconOf } from '../../../content/index.js'
import { KEYWORD_RULES } from '../../../content/keywords.js'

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
  cloud: '은신',
  dice: '주사위',
  one: '1명',
  others: '나를 제외한 모든 플레이어',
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
  은신: 'cloud',
}

function KeywordIcon({ word }) {
  const url = iconOf(KEYWORD_ICON[word])
  return url ? <img className="ce-inline ce-keyword" src={url} alt="" title={word} draggable={false} /> : null
}

/**
 * 글자 속 키워드: 아이콘이 있는 키워드는 앞에 아이콘을 붙이고, 용어집에 있는 낱말은 data-tip 으로 설명을 단다
 * (마우스를 올리면 TooltipLayer 가 띄움. 카드 앞면처럼 pointer-events 가 꺼진 곳에서는 뜨지 않음).
 */
/** 키워드 바로 뒤에 붙은 조사(「뱅!의」)가 다음 줄로 떨어지지 않게 키워드와 한 덩어리로 묶는다 */
function glue(nodes) {
  const out = []
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    const next = nodes[i + 1]
    const m = typeof n !== 'string' && n && typeof next === 'string' ? next.match(/^[^\s]+/) : null
    if (m) {
      out.push(
        <span key={`g${i}`} className="ce-glue">
          {n}
          {m[0]}
        </span>,
      )
      nodes[i + 1] = next.slice(m[0].length)
    } else out.push(n)
  }
  return out
}

export function KeywordText({ text }) {
  if (!text) return null
  return glue(text.split(GLOSSARY_RE).map((part, i) => {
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
  }))
}

/** 표시를 뺀 그냥 글자 (툴팁 등) */
export function plainText(text = '') {
  return text.replace(/\{[a-zA-Z]+\}/g, '').replace(/\*\*([^*]+)\*\*/g, '$1')
}

export function RichText({ text }) {
  if (!text) return null
  return glue(text.split(TOKEN_RE).map((part, i) => {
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
    return part
  })).map((p, i) => (typeof p === 'string' ? <KeywordText key={`t${i}`} text={p} /> : p))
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

/**
 * 카드 글: 줄바꿈(\n)마다 문단 하나, "- " 로 시작하는 줄은 글머리 기호 목록.
 * 문단 안은 자동 줄바꿈 + 줄 길이 고르게(text-wrap: balance) — 손으로 끊지 않는다.
 */
function EffectText({ text }) {
  const blocks = []
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) {
      const last = blocks[blocks.length - 1]
      if (last?.list) last.items.push(line.slice(2))
      else blocks.push({ list: true, items: [line.slice(2)] })
    } else blocks.push({ text: line })
  }
  return (
    <div className="ce-text">
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="ce-list">
            {b.items.map((it, k) => (
              <li key={k}>
                <RichText text={it} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className={`ce-para ${/^\*\*[^*]+\*\*(, \*\*[^*]+\*\*)*$/.test(b.text) ? 'ce-keyline' : ''}`}>
            <RichText text={b.text} />
          </p>
        ),
      )}
    </div>
  )
}

/** 아이콘 + 글자 + ※ 문구 묶음. layout: 'below'(글자를 아이콘 아래) | 'side'(옆) */
/**
 * 글이 여러 줄로 꺾이면 상자는 넓은 채로 남아 오른쪽에 빈자리가 생긴다.
 * 줄 수가 늘지 않는 가장 좁은 폭을 찾아 상자를 그만큼 줄인다 → 아이콘+글 묶음이 판 가운데에 온다.
 * 레이아웃 크기(offsetWidth/Height)만 써서 3D 기울기·열림 애니메이션의 영향을 받지 않는다.
 * em 단위로 적어 두므로 카드 크기가 바뀌어도 맞는다.
 */
function useFitLines(ref, on, key) {
  useLayoutEffect(() => {
    const body = ref.current
    if (!body) return
    body.style.width = ''
    if (!on) return
    let alive = true
    const fit = () => {
      if (!alive) return
      body.style.width = ''
      const full = body.offsetWidth
      const height = body.offsetHeight
      if (!full || !height) return
      const fits = (w) => {
        body.style.width = `${w}px`
        return body.offsetHeight <= height && body.scrollWidth <= body.clientWidth + 1
      }
      let lo = full * 0.25
      let hi = full
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2
        if (fits(mid)) hi = mid
        else lo = mid
      }
      const em = parseFloat(getComputedStyle(body).fontSize)
      body.style.width = em ? `${(hi + 0.5) / em}em` : `${hi + 0.5}px`
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(body.parentElement)
    document.fonts?.ready.then(fit) // 글꼴이 늦게 들어오면 글 폭이 바뀜
    return () => {
      alive = false
      ro.disconnect()
    }
  }, [ref, on, key])
}

export default function CardEffect({ card, layout = 'side', className = '' }) {
  const hasIcons = card.icons?.length > 0
  const bodyRef = useRef(null)
  useFitLines(bodyRef, hasIcons && layout === 'side', card.id + card.text)
  if (!hasIcons && !card.text && !card.note && !card.keywords?.length) return null
  // 본문이 키워드 하나뿐이면(엄폐·빗나감!·공포 등) 설명을 본문에 이어 적고 키워드 칸은 따로 두지 않는다
  const solo = card.keywords?.length === 1 && card.text.trim() === `**${card.keywords[0]}**` ? card.keywords[0] : null
  const text = solo ? `**${solo}**: ${KEYWORD_RULES[solo]}` : card.text
  const keys = solo ? [] : (card.keywords ?? [])
  return (
    <div className={`card-effect ${hasIcons ? `layout-${layout}` : 'no-icons'} ${className}`}>
      <IconRows rows={card.icons} />
      <div className="ce-body" ref={bodyRef}>
        {text && <EffectText text={text} />}
        {keys.length > 0 && (
          <dl className="ce-keys">
            {keys.map((k) => (
              <div key={k} className="ce-key">
                <dt>{k}</dt>
                <dd>
                  <RichText text={KEYWORD_RULES[k]} />
                </dd>
              </div>
            ))}
          </dl>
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
    return localStorage.getItem(LAYOUT_KEY) === 'below' ? 'below' : 'side'
  } catch {
    return 'side'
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
    () => 'side',
  )
}
