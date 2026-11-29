import { useState } from 'react'
import { decks as contentDecks, validation } from './content/index.js'
import { useDeckSerials } from './ui/useDeckSerials.js'
import DeckViewer from './ui/screens/DeckViewer/DeckViewer.jsx'

const SAVE_LABEL = {
  saving: '저장 중…',
  saved: '파일에 저장됨',
  local: '이 화면에서만 바뀜 (저장은 npm run dev 에서)',
}

export default function App() {
  const { decks, toggleSerial, mains, setMain, status, error } = useDeckSerials(contentDecks)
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
        {status !== 'idle' && (
          <span className={`save-status save-${status}`}>{status === 'error' ? `저장 실패: ${error}` : SAVE_LABEL[status]}</span>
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

      <main>
        {deck ? (
          <DeckViewer deck={deck} onToggleSerial={(cardId, serial) => toggleSerial(deck.id, cardId, serial)} mains={mains} onSetMain={setMain} />
        ) : (
          <p>content/decks/ 에 덱이 없습니다.</p>
        )}
      </main>
    </div>
  )
}
