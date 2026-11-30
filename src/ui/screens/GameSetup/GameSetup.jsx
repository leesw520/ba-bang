import { useState } from 'react'
import './GameSetup.css'

/** 게임 설정: 덱, 인원 수, 시드(비우면 무작위) → 게임 시작 */
export default function GameSetup({ decks, onStart, error }) {
  const [deckId, setDeckId] = useState(decks[0]?.id)
  const deck = decks.find((d) => d.id === deckId) ?? decks[0]
  const min = deck?.playerCount?.min ?? 4
  const max = deck?.playerCount?.max ?? 7
  const [count, setCount] = useState(Math.min(Math.max(5, min), max))
  const [seed, setSeed] = useState('')

  if (!deck) return <p className="setup-empty">content/decks/ 에 덱이 없습니다.</p>

  const submit = (e) => {
    e.preventDefault()
    onStart({ deck, playerCount: count, seed: seed.trim() })
  }

  return (
    <form className="game-setup" onSubmit={submit}>
      <h1>게임 설정</h1>
      <p className="setup-note">혼자서 모든 자리를 번갈아 조작하는 시험용 게임입니다. 화면은 지금 행동할 플레이어의 시점으로 바뀝니다.</p>

      <label>
        <span>덱</span>
        <select value={deck.id} onChange={(e) => setDeckId(e.target.value)}>
          {decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend>인원</legend>
        <div className="setup-counts">
          {Array.from({ length: max - min + 1 }, (_, k) => min + k).map((n) => (
            <button type="button" key={n} className={n === count ? 'active' : ''} aria-pressed={n === count} onClick={() => setCount(n)}>
              {n}명
            </button>
          ))}
        </div>
        {deck.roleSetup?.[count] && <p className="setup-roles">역할: {deck.roleSetup[count].map((r) => ROLE_SHORT[r] ?? r).join(' · ')}</p>}
      </fieldset>

      <label>
        <span>시드</span>
        <input value={seed} onChange={(e) => setSeed(e.target.value.replace(/[^0-9]/g, ''))} placeholder="비우면 무작위" inputMode="numeric" />
      </label>

      {error && <p className="setup-error">{error}</p>}
      <button type="submit" className="setup-start">
        게임 시작
      </button>
    </form>
  )
}

const ROLE_SHORT = { leader: '보안관', guard: '부관', outlaw: '무법자', renegade: '배신자' }
