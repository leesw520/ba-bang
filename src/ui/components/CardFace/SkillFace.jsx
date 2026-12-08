import { PHASE_LABEL } from '../../labels.js'
import { portraitOf, cardsById, iconOf } from '../../../content/index.js'
import { IconRows, KeywordText } from './CardEffect.jsx'
import './SkillFace.css'

/** "반응 조건: …", "효과: …", "패시브: …" 앞의 이름표 */
const LABEL_RE = /^(반응 조건|효과|패시브): /

/** "@others+bang 글자" — 줄 앞의 아이콘 줄 (카드 앞면 아이콘과 같은 모양). 쉼표로 여러 줄, + 로 한 줄 안의 아이콘 */
const ICON_RE = /^@([a-z+,]+) /

/** 효과 문장 한 줄: 이름표가 있으면 굵게, 아이콘 줄이 있으면 위에 */
export function SkillLine({ text }) {
  const ic = text.match(ICON_RE)
  if (ic)
    return (
      <div className="sk-iconline">
        <IconRows rows={ic[1].split(',').map((r) => r.split('+'))} />
        <SkillLine text={text.slice(ic[0].length)} />
      </div>
    )
  const m = text.match(LABEL_RE)
  if (!m)
    return (
      <p className="sk-line">
        <KeywordText text={text} />
      </p>
    )
  return (
    <p className={`sk-line ${m[1] === '패시브' ? 'is-passive' : ''}`}>
      <b className="sk-label">{m[1]}</b>
      <KeywordText text={text.slice(m[0].length)} />
    </p>
  )
}

export const phaseText = (phases) => phases.map((p) => `${p} ${PHASE_LABEL[p] ?? ''}`.trim()).join(' · ')

/**
 * 능력 또는 EX 하나. 카드에는 이름·AP·효과·제한만 — 쓰는 때(timing)·단계(phases)·종류(kind)는
 * 엔진이 내부적으로 쓰는 값이라 카드에 적지 않는다.
 */
function Block({ head, b, ex }) {
  return (
    <section className={`sk-block ${ex ? 'is-ex' : 'is-ability'}`}>
      <header className="sk-head">
        <span className="sk-slot">{head}</span>
        {b.icon && <img className="sk-icon" src={iconOf(b.icon)} alt="" draggable={false} />}
        <span className="sk-name">{b.name}</span>
        {ex && (b.uses ?? 1) > 0 && <span className="sk-uses">차례마다 {b.uses ?? 1}번</span>}
        {ex && (
          <span className="sk-ap" title="AP 비용">
            AP {b.ap}
          </span>
        )}
      </header>
      {b.lines.map((l) => (
        <SkillLine key={l} text={l} />
      ))}
      {b.limits?.length > 0 && (
        <p className="sk-limits">
          ※ <KeywordText text={b.limits.join(' · ')} />
        </p>
      )}
    </section>
  )
}

/**
 * 스킬 카드(능력 + EX) 앞면. 그림 없이 글자 위주 — 초상화와 이름을 위에, 능력·EX를 차례로.
 * compact: 작은 미리보기용 (이름과 능력·EX 이름만).
 */
export default function SkillFace({ card, compact = false }) {
  const char = cardsById.get(card.character)
  const portrait = char ? portraitOf(char) : null
  return (
    <div className={`skill-face ${compact ? 'compact' : ''}`} aria-hidden="true">
      <div className="sk-wrap">
      <header className="sk-top">
        {portrait && <img className="sk-portrait" src={portrait} alt="" draggable={false} />}
        <div>
          <div className="sk-title">{card.name}</div>
          <div className="sk-sub">
            생명력 {char?.hp ?? '?'}
          </div>
        </div>
      </header>
      {compact ? (
        <ul className="sk-summary">
          <li>
            <b>능력</b> {card.ability?.name ?? '미정'}
          </li>
          {(card.ex ?? [null]).map((e, i) => (
            <li key={i}>
              <b>EX 스킬</b> {e ? `${e.name} · AP ${e.ap}` : '미정'}
            </li>
          ))}
        </ul>
      ) : (
        <div className="sk-body">
          {card.ability ? <Block head="능력" b={card.ability} /> : <p className="sk-pending">고유 능력 미정</p>}
          {card.ex ? card.ex.map((e) => <Block key={e.slot} head="EX 스킬" b={e} ex />) : <p className="sk-pending">EX 스킬 미정</p>}
        </div>
      )}
      <footer className="sk-foot">
        <span>스킬</span>
        <span>{card.code}</span>
      </footer>
      </div>
    </div>
  )
}
