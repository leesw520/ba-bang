import { useMemo, useState } from 'react'
import { decks as contentDecks, expansions as contentExpansions, partOf, validation, withExpansions } from './content/index.js'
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
import { trackCards } from './ui/cardTracker.js'

const SAVE_LABEL = {
  saving: '저장 중…',
  saved: '파일에 저장됨',
  local: '이 화면에서만 바뀜 (저장은 npm run dev 에서)',
}

export default function App() {
  // 덱·확장 파일 모두 (시리얼을 고르면 해당 파일에 저장)
  const { decks: deckFiles, assignSerial, status, error } = useDeckSerials([...contentDecks, ...contentExpansions])
  const decks = deckFiles.filter((d) => d.kind !== 'expansion')
  const expansions = deckFiles.filter((d) => d.kind === 'expansion')
  // 게임 설정 (덱 커스텀 화면을 다녀와도 유지). expansions = 더해 넣을 확장 id
  const [prefs, setPrefs] = useState({ mode: 'single', level: 'intermediate', count: 5, deckId: decks[0]?.id, expansions: [], seed: '' })
  const onPrefs = (patch) => setPrefs((p) => ({ ...p, ...patch }))
  const baseDeck = decks.find((d) => d.id === prefs.deckId) ?? decks[0]
  const deck = withExpansions(baseDeck, prefs.expansions, expansions)
  const toggleExpansion = (id) =>
    onPrefs({ expansions: prefs.expansions.includes(id) ? prefs.expansions.filter((x) => x !== id) : [...prefs.expansions, id] })
  /** 덱 뷰어에서 사본 하나의 시리얼 고르기: 합친 덱의 index번째 사본 → 그 사본이 든 덱·확장 파일의 몇 번째 사본 */
  const onAssignSerial = (cardId, index, serial, need, fallback) => {
    const entry = ['playCards', 'characters', 'roles'].flatMap((k) => deck[k] ?? []).find((e) => e.card === cardId)
    const part = entry?.parts ? partOf(entry, index) : null
    if (!part) return assignSerial(deck.id, cardId, index, serial, need, fallback)
    assignSerial(part.deckId, cardId, part.index, serial, part.need, fallback)
  }
  const [dice, setDice] = useState(null) // 주사위 시험: { value, key }
  const [diceFace, setDiceFace] = useState('random') // 시험용: 나올 눈 고정 (random = 무작위)
  const [diceCount, setDiceCount] = useState(1) // 시험용: 주사위 개수
  // 'title' 간판 | 'cards' 전체 카드 목록 (간판에서, 읽기 전용) | 'game' 설정·게임 | 'viewer' 덱 뷰어 (설정 중 커스텀) | 'tracker' 게임 중 카드 목록
  const [screen, setScreen] = useState('title')
  const game = useGame()
  // 전체 카드 목록: 기본은 모든 확장을 넣은 덱
  const [cardsExpansions, setCardsExpansions] = useState(() => expansions.map((x) => x.id))
  const cardsDeck = withExpansions(baseDeck, cardsExpansions, expansions)
  // 게임 중 카드 목록: 이 게임의 덱(고정) + 지금 보이는 카드 위치
  const gameDeck = game.game?.options.deck
  const trackSeat = game.game?.options.mode === 'single' ? (game.game.options.humanSeat ?? 0) : null
  const trackPlayCards = game.game?.options.engineDeck.playCards
  const track = useMemo(() => (game.state ? trackCards(game.state, trackSeat, trackPlayCards) : null), [game.state, trackSeat, trackPlayCards])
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
        <TitleScreen onStart={() => setScreen('game')} onCards={() => setScreen('cards')} />
        {bgmToggle}
      </>
    )
  // 진행 중인 게임(캐릭터 고르기 포함)이 있으면 탭을 오가도 유지된다. 간판으로 가는 건 게임 메뉴에서만
  const playing = !!(game.state || game.draft)
  const view = screen === 'tracker' && !game.state ? 'game' : screen === 'viewer' && playing ? 'game' : screen

  return (
    <div className={`app ${view === 'game' ? 'in-game' : ''}`}>
      <TooltipLayer />
      <header className="app-bar">
        {playing ? (
          <span className="app-title">BA Bang</span>
        ) : (
          <button type="button" className="app-title app-title-btn" onClick={() => setScreen('title')}>
            BA Bang
          </button>
        )}
        {view === 'cards' ? (
          <span className="app-screen-name">전체 카드 목록</span>
        ) : (
          <nav className="screen-tabs" role="tablist">
            {(playing
              ? [
                  ['game', '게임 (진행 중)'],
                  ...(game.state ? [['tracker', '카드 목록']] : []),
                ]
              : [
                  ['game', '게임'],
                  ['viewer', '덱 뷰어'],
                ]
            ).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'active' : ''} onClick={() => setScreen(key)}>
                {label}
              </button>
            ))}
          </nav>
        )}
        {view === 'cards' && expansions.length > 0 && (
          <span className="expansion-checks">
            {expansions.map((x) => (
              <label key={x.id}>
                <input
                  type="checkbox"
                  checked={cardsExpansions.includes(x.id)}
                  onChange={() => setCardsExpansions((l) => (l.includes(x.id) ? l.filter((y) => y !== x.id) : [...l, x.id]))}
                />
                {x.name}
              </label>
            ))}
          </span>
        )}
        {view === 'viewer' && expansions.length > 0 && (
          <span className="expansion-checks">
            {expansions.map((x) => (
              <label key={x.id}>
                <input type="checkbox" checked={prefs.expansions.includes(x.id)} onChange={() => toggleExpansion(x.id)} />
                {x.name}
              </label>
            ))}
          </span>
        )}
        {(view === 'viewer' || view === 'cards') && decks.length > 1 && (
          <select value={baseDeck?.id} onChange={(e) => onPrefs({ deckId: e.target.value })} aria-label="덱 선택">
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
        {view === 'viewer' && <span className="dice-test">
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

      {view === 'viewer' && (validation.errors.length > 0 || validation.warnings.length > 0) && (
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
        {view === 'game' ? (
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
            <GameSetup decks={decks} expansions={expansions} deck={deck} onToggleExpansion={toggleExpansion} prefs={prefs} onPrefs={onPrefs} onStart={game.start} onCustom={() => setScreen('viewer')} error={game.error} />
          )
        ) : view === 'tracker' ? (
          <DeckViewer key="tracker" deck={gameDeck} track={track} />
        ) : view === 'cards' && cardsDeck ? (
          <DeckViewer key="cards" deck={cardsDeck} />
        ) : deck ? (
          <DeckViewer
            key="viewer"
            deck={deck}
            onAssignSerial={onAssignSerial}
          />
        ) : (
          <p>content/decks/ 에 덱이 없습니다.</p>
        )}
      </main>
    </div>
  )
}
