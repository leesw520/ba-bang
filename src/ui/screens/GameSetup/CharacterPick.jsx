import { useState } from 'react'
import GameCard from '../../components/GameCard/GameCard.jsx'
import { skillCardOf, portraitOf } from '../../../content/index.js'
import './CharacterPick.css'

const cardOfCopy = (db, copyId) => db.cardsById.get(db.copiesById.get(copyId)?.card)

/**
 * 캐릭터 고르기 (혼자 하기): 윗줄 = 받은 역할 + 후보 캐릭터 탭(초상화·이름, 한 줄에 나란히).
 * 아래 = 고른 캐릭터의 캐릭터 카드와 스킬 카드를 크게. 탭을 두 번 누르면 바로 시작.
 *   draft : useGame 의 draft { db, options, role, roleCard, candidates }
 */
export default function CharacterPick({ draft, onPick, onBack, error }) {
  const { db, roleCard, candidates } = draft
  const [sel, setSel] = useState(candidates[0])
  const selChar = cardOfCopy(db, sel)
  const selSkill = selChar ? skillCardOf(selChar.id) : null
  const role = cardOfCopy(db, roleCard)
  const leader = draft.role === 'leader'

  return (
    <div className="char-pick tips-on">
      <header className="cp-top">
        <section className="cp-role">
          <div className="cp-role-card">
            <GameCard copy={db.copiesById.get(roleCard)} card={role} compact={false} />
          </div>
          <div>
            <h1>{role?.name}</h1>
            <p className="cp-goal">{role?.goal}</p>
            {leader && <p className="cp-note">정체 공개 · 먼저 시작 · 최대 생명력 +1</p>}
          </div>
        </section>

        <ul className="cp-list" role="tablist" aria-label="캐릭터 후보">
          {candidates.map((copyId) => {
            const char = cardOfCopy(db, copyId)
            const portrait = char ? portraitOf(char) : null
            const on = sel === copyId
            return (
              <li key={copyId}>
                <button className={`cp-option ${on ? 'is-selected' : ''}`} role="tab" aria-selected={on} onClick={() => setSel(copyId)} onDoubleClick={() => onPick(copyId)}>
                  {portrait && <img className="cp-portrait" src={portrait} alt="" draggable={false} />}
                  <span className="cp-name">{char?.name}</span>
                  <span className="cp-hp">♥ {(char?.hp ?? 0) + (leader ? 1 : 0)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </header>

      {selChar && (
        <main className="cp-view" aria-label={selChar.name}>
          <div className="cp-char">
            <GameCard copy={db.copiesById.get(sel)} card={selChar} compact={false} />
          </div>
          {selSkill && (
            <div className="cp-skill">
              <GameCard copy={null} card={selSkill} compact={false} />
            </div>
          )}
        </main>
      )}

      {error && <p className="cp-error">{error}</p>}
      <footer className="cp-foot">
        <button className="cp-back" onClick={onBack}>
          ← 설정으로
        </button>
        <button className="cp-start" disabled={!sel} onClick={() => onPick(sel)}>
          {selChar ? `${selChar.name}(으)로 시작` : '시작'}
        </button>
      </footer>
    </div>
  )
}
