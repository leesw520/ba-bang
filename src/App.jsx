import { useState } from 'react'
import { decks, validation } from './content/index.js'
import DeckViewer from './ui/screens/DeckViewer/DeckViewer.jsx'

export default function App() {
  const [deckId, setDeckId] = useState(decks[0]?.id)
  const deck = decks.find((d) => d.id === deckId)

  return (
    <div className="app">
      <header className="app-bar">
        <span className="app-title">BA Bang</span>
        {decks.length > 1 && (
          <select value={deckId} onChange={(e) => setDeckId(e.target.value)} aria-label="덱 선택">
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </header>

      {(validation.errors.length > 0 || validation.warnings.length > 0) && (
        <details className={`content-issues ${validation.errors.length ? 'has-errors' : ''}`} open={validation.errors.length > 0}>
          <summary>
            카드 데이터 점검: 오류 {validation.errors.length}건 · 경고 {validation.warnings.length}건
          </summary>
          <ul>
            {[...validation.errors, ...validation.warnings].map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </details>
      )}

      <main>{deck ? <DeckViewer deck={deck} /> : <p>content/decks/ 에 덱이 없습니다.</p>}</main>
    </div>
  )
}
