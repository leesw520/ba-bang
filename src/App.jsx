import { useState } from 'react'
import { decks as contentDecks, validation } from './content/index.js'
import { useDeckSerials } from './ui/useDeckSerials.js'
import DeckViewer from './ui/screens/DeckViewer/DeckViewer.jsx'
import DiceRoll from './ui/components/Dice/DiceRoll.jsx'
import { secureRollDie } from './ui/random.js'
import { useGame } from './ui/useGame.js'
import GameSetup from './ui/screens/GameSetup/GameSetup.jsx'
import GameTable from './ui/screens/GameTable/GameTable.jsx'
import IconPreview from './ui/screens/IconPreview/IconPreview.jsx'

const SAVE_LABEL = {
  saving: '저장 중…',
  saved: '파일에 저장됨',
  local: '이 화면에서만 바뀜 (저장은 npm run dev 에서)',
}

export default function App() {
  const { decks, assignSerial, status, error } = useDeckSerials(contentDecks)
  const [deckId, setDeckId] = useState(decks[0]?.id)
  const deck = decks.find((d) => d.id === deckId)
  const [dice, setDice] = useState(null) // 주사위 시험: { value, key }
  const [diceFace, setDiceFace] = useState('random') // 시험용: 나올 눈 고정 (random = 무작위)
  const [diceCount, setDiceCount] = useState(1) // 시험용: 주사위 개수
  const [screen, setScreen] = useState('viewer') // 'viewer' | 'game' | 'icons'(개발용)
  const game = useGame()
  const rollTest = () => {
    const face = () => (diceFace === 'random' ? secureRollDie() : Number(diceFace))
    setDice({ values: Array.from({ length: diceCount }, face), key: Date.now() })
  }

  return (
    <div className={`app ${screen === 'game' ? 'in-game' : ''}`}>
      <header className="app-bar">
        <span className="app-title">BA Bang</span>
        <nav className="screen-tabs" role="tablist">
          {[
            ['viewer', '덱 뷰어'],
            ['game', '게임'],
            ...(import.meta.env.DEV ? [['icons', '아이콘 시안']] : []), // 참고 폴더 아이콘을 쓰므로 개발 서버에서만
          ].map(([key, label]) => (
            <button key={key} role="tab" aria-selected={screen === key} className={screen === key ? 'active' : ''} onClick={() => setScreen(key)}>
              {label}
            </button>
          ))}
        </nav>
        {screen === 'viewer' && decks.length > 1 && (
          <select value={deckId} onChange={(e) => setDeckId(e.target.value)} aria-label="덱 선택">
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
        {screen === 'viewer' && <span className="dice-test">
          <select value={diceCount} onChange={(e) => setDiceCount(Number(e.target.value))} aria-label="주사위 개수">
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n}개
              </option>
            ))}
          </select>
          <select value={diceFace} onChange={(e) => setDiceFace(e.target.value)} aria-label="시험할 눈">
            <option value="random">무작위</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button className="dice-test-btn" onClick={rollTest} title="판정 주사위 연출 시험 (1개: 5·6 성공)">
            🎲 주사위
          </button>
        </span>}
        {status !== 'idle' && (
          <span className={`save-status save-${status}`}>{status === 'error' ? `저장 실패: ${error}` : SAVE_LABEL[status]}</span>
        )}
      </header>

      {screen === 'viewer' && (validation.errors.length > 0 || validation.warnings.length > 0) && (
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

      {dice && (
        <DiceRoll
          key={dice.key}
          values={dice.values}
          label={dice.values.length > 1 ? `주사위 ${dice.values.length}개 시험` : '주사위 시험 (5·6 성공)'}
          result={dice.values.length > 1 ? undefined : dice.values[0] >= 5 ? '성공!' : '실패'}
          onDone={() => setDice(null)}
          holdMs={1400}
        />
      )}

      <main>
        {screen === 'icons' ? (
          <IconPreview />
        ) : screen === 'game' ? (
          game.state ? (
            <GameTable g={game} />
          ) : (
            <GameSetup decks={decks} onStart={game.start} error={game.error} />
          )
        ) : deck ? (
          <DeckViewer
            deck={deck}
            onAssignSerial={(cardId, index, serial, need, fallback) => assignSerial(deck.id, cardId, index, serial, need, fallback)}
          />
        ) : (
          <p>content/decks/ 에 덱이 없습니다.</p>
        )}
      </main>
    </div>
  )
}
