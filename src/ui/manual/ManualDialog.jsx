import { useEffect, useMemo, useRef, useState } from 'react'
import { cardsById, serialsOf } from '../../content/index.js'
import { RichText } from '../components/CardFace/CardEffect.jsx'
import { manual, shotOf } from './manual.js'
import './ManualDialog.css'

/** 문단 글자: **굵게** 만 처리 */
function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) => {
    const m = /^\*\*([^*]+)\*\*$/.exec(part)
    return m ? <b key={i}>{m[1]}</b> : part
  })
}

function Block({ b }) {
  if (b.t === 'p')
    return (
      <p>
        <Inline text={b.text} />
      </p>
    )
  if (b.t === 'ul' || b.t === 'ol') {
    const Tag = b.t
    return (
      <Tag>
        {b.items.map((it, i) => (
          <li key={i}>
            <Inline text={it} />
          </li>
        ))}
      </Tag>
    )
  }
  if (b.t === 'table') {
    const [head, ...rows] = b.rows
    return (
      <table className="mn-table">
        <thead>
          <tr>
            {head.map((c, i) => (
              <th key={i}>
                <Inline text={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>
                  <Inline text={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  if (b.t === 'img') {
    const url = shotOf(b.name)
    return url ? <img className="mn-shot" src={url} alt={b.alt} draggable={false} /> : null
  }
  if (b.t === 'show')
    return (
      <div className="mn-show">
        {b.ids.map((id) => {
          const card = cardsById.get(id)
          const url = card && serialsOf(card)[0]?.url
          return url ? <img key={id} src={url} alt={card.name} title={card.name} draggable={false} /> : null
        })}
      </div>
    )
  if (b.t === 'entries')
    return (
      <div className="mn-entries">
        {b.items.map(({ card, count, url, owner, keywords, extra = [] }) => (
          <article key={card.id} className="mn-entry">
            {url && <img src={url} alt={card.name} draggable={false} />}
            <div className="mn-entry-body">
              <h4>
                {card.name}
                {count != null && <span className="mn-count">×{count}</span>}
                {owner && <span className="mn-owner">{owner} 전용</span>}
              </h4>
              <div className="mn-effect">
                {(card.text ?? '').split('\n').map((line, i) => (
                  <p key={i}>
                    <RichText text={line} />
                  </p>
                ))}
              </div>
              {card.note && <p className="mn-note">※ {card.note}</p>}
              {extra.map((t, i) => (
                <p key={i} className="mn-extra">
                  <Inline text={t} />
                </p>
              ))}
              {keywords.length > 0 && (
                <dl className="mn-keywords">
                  {keywords.map((k) => (
                    <div key={k.word}>
                      <dt>{k.word}</dt>
                      <dd>{k.text}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </article>
        ))}
      </div>
    )
  return null
}

/** 설명서 창: 왼쪽 목차, 오른쪽 쪽 내용, 아래 이전·다음 */
export default function ManualDialog({ onClose }) {
  const chapters = useMemo(() => manual(), [])
  const flat = useMemo(() => chapters.flatMap((ch, c) => ch.pages.map((p, i) => ({ ...p, c, i }))), [chapters])
  const [at, setAt] = useState(0)
  const body = useRef(null)
  const page = flat[at]

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') setAt((x) => Math.min(flat.length - 1, x + 1))
      else if (e.key === 'ArrowLeft') setAt((x) => Math.max(0, x - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flat.length, onClose])

  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [at])

  const firstOf = (c) => flat.findIndex((p) => p.c === c)

  return (
    <div className="mn-back" onClick={(e) => (e.stopPropagation(), onClose())}>
      <section className="mn" role="dialog" aria-label="설명서" onClick={(e) => e.stopPropagation()}>
        <nav className="mn-toc">
          <h2>설명서</h2>
          {chapters.map((ch, c) => (
            <div key={c} className={`mn-toc-ch ${page.c === c ? 'is-on' : ''}`}>
              <button type="button" className="mn-toc-title" onClick={() => setAt(firstOf(c))}>
                {ch.title}
              </button>
              {page.c === c && (
                <ul>
                  {flat.map((p, k) =>
                    p.c === c ? (
                      <li key={k}>
                        <button type="button" className={k === at ? 'is-on' : ''} onClick={() => setAt(k)}>
                          {p.title}
                        </button>
                      </li>
                    ) : null,
                  )}
                </ul>
              )}
            </div>
          ))}
        </nav>
        <div className="mn-main">
          <div className="mn-page" ref={body}>
            <div className="mn-chapter">{chapters[page.c].title}</div>
            <h3>{page.title}</h3>
            {page.blocks.map((b, i) => (
              <Block key={i} b={b} />
            ))}
          </div>
          <footer className="mn-foot">
            <button type="button" disabled={at === 0} onClick={() => setAt(at - 1)}>
              ◀ 이전
            </button>
            <span>
              {at + 1} / {flat.length}
            </span>
            <button type="button" disabled={at === flat.length - 1} onClick={() => setAt(at + 1)}>
              다음 ▶
            </button>
            <button type="button" className="mn-close" onClick={onClose}>
              닫기
            </button>
          </footer>
        </div>
      </section>
    </div>
  )
}
