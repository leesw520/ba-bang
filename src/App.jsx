import { useState } from 'react'
import { decks as contentDecks, validation } from './content/index.js'
import { useDeckSerials } from './ui/useDeckSerials.js'
import DeckViewer from './ui/screens/DeckViewer/DeckViewer.jsx'
import DiceRoll from './ui/components/Dice/DiceRoll.jsx'
import { secureRollDie } from './ui/random.js'
import { useGame } from './ui/useGame.js'
import GameSetup from './ui/screens/GameSetup/GameSetup.jsx'
import CharacterPick from './ui/screens/GameSetup/CharacterPick.jsx'
import GameTable from './ui/screens/GameTable/GameTable.jsx'
import TooltipLayer from './ui/components/Tooltip/TooltipLayer.jsx'
import TitleScreen from './ui/screens/Title/TitleScreen.jsx'
import { useBgm } from './ui/useBgm.js'

const SAVE_LABEL = {
  saving: '저장 중…',
  saved: '파일에 저장됨',
  local: '이 화면에서만 바뀜 (저장은 npm run dev 에서)',
}

export default function App() {
  const { decks, assignSerial, status, error } = useDeckSerials(contentDecks)
  // 게임 설정 (덱 커스텀 화면을 다녀와도 유지)
  const [prefs, setPrefs] = useState({ mode: 'single', level: 'intermediate', count: 5, deckId: decks[0]?.id, seed: '' })
  const onPrefs = (patch) => setPrefs((p) => ({ ...p, ...patch }))
  const deck = decks.find((d) => d.id === prefs.deckId) ?? decks[0]
  const [dice, setDice] = useState(null) // 주사위 시험: { value, key }
  const [diceFace, setDiceFace] = useState('random') // 시험용: 나올 눈 고정 (random = 무작위)
  const [diceCount, setDiceCount] = useState(1) // 시험용: 주사위 개수
  const [screen, setScreen] = useState('title') // 'title' 간판 | 'game' 설정·게임 | 'viewer' 덱 뷰어 (게임 중에도 오갈 수 있음)
  const game = useGame()
  const rollTest = () => {
    const face = () => (diceFace === 'random' ? secureRollDie() : Number(diceFace))
    setDice({ values: Array.from({ length: diceCount }, face), key: Date.now() })
  }

  // 대기 화면 배경음: 간판부터 게임 설정·캐릭터 고르기까지. 게임이 시작되면 멈춘다
  const bgm = useBgm(!game.state)
  const bgmToggle = bgm.available && (
    <button type="button" className="bgm-toggle" onClick={bgm.toggleMute} title={bgm.muted ? '배경음 켜기' : '배경음 끄기'} aria-label={bgm.muted ? '배경음 켜기' : '배경음 끄기'}>
      {bgm.muted ? '🔇' : '🔊'}
    </button>
  )

  if (screen === 'title')
    return (
      <>
        <TitleScreen onStart={() => setScreen('game')} />
        {bgmToggle}
      </>
    )
  // 진행 중인 게임(캐릭터 고르기 포함)이 있으면 탭을 오가도 유지된다. 간판으로 가는 건 게임 메뉴에서만
  const playing = !!(game.state || game.draft)

  return (
    <div className={`app ${screen === 'game' ? 'in-game' : ''}`}>
      <TooltipLayer />
      <header className="app-bar">
        {playing ? (
          <span className="app-title">BA Bang</span>
        ) : (
          <button type="button" className="app-title app-title-btn" onClick={() => setScreen('title')}>
            BA Bang
          </button>
        )}
        <nav className="screen-tabs" role="tablist">
          {[
            ['game', playing ? '게임 (진행 중)' : '게임'],
            ['viewer', '덱 뷰어'],
          ].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={screen === key} className={screen === key ? 'active' : ''} onClick={() => setScreen(key)}>
              {label}
            </button>
          ))}
        </nav>
        {screen === 'viewer' && decks.length > 1 && (
          <select value={deck?.id} onChange={(e) => onPrefs({ deckId: e.target.value })} aria-label="덱 선택">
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
        {!game.state && bgmToggle}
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
        {screen === 'game' ? (
          game.state ? (
            <GameTable
              g={game}
              onExit={() => {
                game.quit()
                setScreen('title')
              }}
            />
          ) : game.draft ? (
            <CharacterPick draft={game.draft} onPick={game.pickCharacter} onBack={game.quit} error={game.error} />
          ) : (
            <GameSetup decks={decks} prefs={prefs} onPrefs={onPrefs} onStart={game.start} onCustom={() => setScreen('viewer')} error={game.error} />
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
