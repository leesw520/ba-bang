import { useEffect, useState } from 'react'
import { patchNotes } from '../../patchNotes.js'
import BangMark from './BangMark.jsx'
import ManualDialog from '../../manual/ManualDialog.jsx'
import logo from '../../../assets/title/logo-bluearchive.png'
import s1 from '../../../assets/title/title-1.webp'
import s2 from '../../../assets/title/title-2.jpg'
import s3 from '../../../assets/title/title-3.jpg'
import s4 from '../../../assets/title/title-4.jpg'
import s5 from '../../../assets/title/title-5.jpg'
import './TitleScreen.css'

const SLIDES = [s1, s2, s3, s4, s5]
const HOLD_MS = 7000

/**
 * 간판 화면: 일러스트가 천천히 번갈아 나오고, 누르면 게임명과 시작 버튼이 나온다.
 * onStart: 게임 설정 화면으로, onCards: 전체 카드 목록 (읽기 전용 덱 뷰어)
 */
export default function TitleScreen({ onStart, onCards }) {
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [credits, setCredits] = useState(false)
  const [notes, setNotes] = useState(false)
  const [manual, setManual] = useState(false)

  useEffect(() => {
    const t = setInterval(() => setIndex((i) => (i + 1) % SLIDES.length), HOLD_MS)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (manual) return
      if (credits || notes) {
        if (e.key === 'Escape') (setCredits(false), setNotes(false))
        return
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (revealed) onStart()
        else setRevealed(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, credits, notes, manual, onStart])

  return (
    <div className={`title-screen ${revealed ? 'is-revealed' : ''}`} onClick={() => !revealed && setRevealed(true)}>
      <div className="ts-slides" aria-hidden="true">
        {SLIDES.map((src, i) => (
          <div key={src} className={`ts-slide ${i === index ? 'is-on' : ''}`} style={{ backgroundImage: `url(${src})` }} />
        ))}
      </div>
      <div className="ts-shade" aria-hidden="true" />

      {revealed && (
        <div className="ts-center">
          <h1 className="ts-logo">
            <img src={logo} alt="블루 아카이브" draggable={false} />
            <BangMark className="ts-bang" />
          </h1>
          <div className="ts-menu">
            <button type="button" className="ts-start" onClick={onStart} autoFocus>
              게임 시작
            </button>
            {onCards && (
              <button type="button" className="ts-cards" onClick={onCards}>
                전체 카드 목록
              </button>
            )}
          </div>
        </div>
      )}

      <div className="ts-foot">
        <span>비공식 팬 게임 · 비영리</span>
        <button
          type="button"
          className="ts-credits-btn ts-manual-btn"
          onClick={(e) => {
            e.stopPropagation()
            setManual(true)
          }}
        >
          설명서
        </button>
        {patchNotes.length > 0 && (
          <button
            type="button"
            className="ts-credits-btn ts-notes-btn"
            onClick={(e) => {
              e.stopPropagation()
              setNotes(true)
            }}
          >
            업데이트 {patchNotes[0].date}
          </button>
        )}
        <button
          type="button"
          className="ts-credits-btn"
          onClick={(e) => {
            e.stopPropagation()
            setCredits(true)
          }}
        >
          저작권·출처
        </button>
      </div>

      {manual && <ManualDialog onClose={() => setManual(false)} />}

      {notes && (
        <div className="ts-credits-back" onClick={(e) => (e.stopPropagation(), setNotes(false))}>
          <section className="ts-credits ts-notes" role="dialog" aria-label="업데이트 내역" onClick={(e) => e.stopPropagation()}>
            <h2>업데이트 내역</h2>
            <div className="ts-notes-body">
              {patchNotes.map((n) => (
                <article key={n.date}>
                  <h3>{n.date}</h3>
                  {n.groups.map((g, i) => (
                    <div key={i} className="ts-notes-group">
                      {g.title && <h4>{g.title}</h4>}
                      <ul>
                        {g.items.map((t, j) => (
                          <li key={j}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </article>
              ))}
            </div>
            <button type="button" onClick={() => setNotes(false)}>
              닫기
            </button>
          </section>
        </div>
      )}

      {credits && (
        <div className="ts-credits-back" onClick={(e) => (e.stopPropagation(), setCredits(false))}>
          <section className="ts-credits" role="dialog" aria-label="저작권·출처" onClick={(e) => e.stopPropagation()}>
            <h2>저작권·출처</h2>
            <p>
              이 게임은 블루 아카이브를 바탕으로 한 <b>비공식·비영리 팬 게임</b>입니다. NEXON Games, NEXON Korea, Yostar와 관계가 없으며,
              승인·후원을 받지 않았습니다.
            </p>
            <dl>
              <dt>블루 아카이브</dt>
              <dd>캐릭터·일러스트·로고 © NEXON Games Co., Ltd. (구 NAT GAMES) / NEXON Korea Corp. / Yostar. All Rights Reserved.</dd>
              <dt>게임 규칙</dt>
              <dd>보드게임 BANG! (Emiliano Sciarra, dV Giochi)을 바탕으로 고쳐 만들었습니다.</dd>
              <dt>이미지 출처</dt>
              <dd>
                간판 일러스트: 블루 아카이브 공식 일러스트
                <br />
                로고: 블루 아카이브 공식 로고 (bluearchive.wiki)
              </dd>
              <dt>효과음</dt>
              <dd>효과음 라보 (soundeffect-lab.info)</dd>
            </dl>
            <p className="ts-credits-note">권리자의 요청이 있으면 해당 자료를 바로 내립니다.</p>
            <button type="button" onClick={() => setCredits(false)}>
              닫기
            </button>
          </section>
        </div>
      )}
    </div>
  )
}
