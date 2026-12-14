import { LEVELS, LEVEL_KEYS, PERSONAS, PERSONA_KEYS } from '../../../engine/ai.js'
import './GameSetup.css'

const MODES = [
  ['single', '싱글'],
  ['multi', '멀티'],
]

/**
 * 게임 설정: 싱글/멀티 → (싱글) 컴퓨터 난이도·인원 → 덱(견본 선택, 커스텀) → 게임 시작
 *   prefs = { mode, level, persona, count, deckId, expansions, seed }, onPrefs(patch)
 *   deck = 고른 덱에 체크한 확장을 더한 덱 (게임에 쓰는 덱), onToggleExpansion(id)
 *   onCustom(): 고른 덱을 덱 뷰어에서 고치기
 */
export default function GameSetup({ decks, expansions = [], deck, onToggleExpansion, prefs, onPrefs, onStart, onCustom, error }) {
  const base = decks.find((d) => d.id === prefs.deckId) ?? decks[0]
  if (!deck) return <p className="setup-empty">content/decks/ 에 덱이 없습니다.</p>
  const min = deck.playerCount?.min ?? 4
  const max = deck.playerCount?.max ?? 7
  const count = Math.min(Math.max(prefs.count, min), max)
  const single = prefs.mode === 'single'

  const submit = (e) => {
    e.preventDefault()
    if (!single) return
    onStart({ deck, playerCount: count, seed: prefs.seed.trim(), mode: 'single', humanSeat: 0, level: prefs.level, persona: prefs.persona })
  }

  return (
    <form className="game-setup" onSubmit={submit}>
      <h1>게임 설정</h1>
      <fieldset>
        <legend>플레이 방식</legend>
        <div className="setup-counts">
          {MODES.map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={id === prefs.mode ? 'active' : ''}
              aria-pressed={id === prefs.mode}
              disabled={id === 'multi'}
              title={id === 'multi' ? '준비 중' : undefined}
              onClick={() => onPrefs({ mode: id })}
            >
              {label}
              {id === 'multi' && <small className="setup-soon">준비 중</small>}
            </button>
          ))}
        </div>
      </fieldset>

      {single && (
        <>
          <fieldset>
            <legend>컴퓨터 난이도</legend>
            <div className="setup-counts">
              {LEVEL_KEYS.map((id) => (
                <button type="button" key={id} className={id === prefs.level ? 'active' : ''} aria-pressed={id === prefs.level} onClick={() => onPrefs({ level: id })}>
                  {LEVELS[id].label.split(' · ').map((t, k) => (k ? <small key={k} className="level-sub">{t}</small> : <span key={k}>{t}</span>))}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>컴퓨터 성향</legend>
            <div className="setup-counts">
              {['mixed', ...PERSONA_KEYS].map((id) => (
                <button type="button" key={id} className={id === prefs.persona ? 'active' : ''} aria-pressed={id === prefs.persona} onClick={() => onPrefs({ persona: id })}>
                  {id === 'mixed' ? '섞어서' : PERSONAS[id].label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>인원</legend>
            <div className="setup-counts">
              {Array.from({ length: max - min + 1 }, (_, k) => min + k).map((n) => (
                <button type="button" key={n} className={n === count ? 'active' : ''} aria-pressed={n === count} onClick={() => onPrefs({ count: n })}>
                  {n}명
                </button>
              ))}
            </div>
            {deck.roleSetup?.[count] && <p className="setup-roles">역할: {deck.roleSetup[count].map((r) => ROLE_SHORT[r] ?? r).join(' · ')}</p>}
          </fieldset>

          <fieldset>
            <legend>덱</legend>
            <div className="setup-deck">
              <select value={base.id} onChange={(e) => onPrefs({ deckId: e.target.value })} aria-label="견본 덱">
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button type="button" className="setup-custom" onClick={onCustom}>
                커스텀
              </button>
            </div>
            {base.description && <p className="setup-note">{base.description}</p>}
            {expansions.length > 0 && (
              <div className="setup-expansions">
                {expansions.map((x) => (
                  <label key={x.id} className="setup-expansion" title={x.description}>
                    <input type="checkbox" checked={prefs.expansions.includes(x.id)} onChange={() => onToggleExpansion(x.id)} />
                    <span>{x.name}</span>
                    <small>+{(x.playCards ?? []).reduce((n, e) => n + (e.count ?? 0), 0)}장</small>
                  </label>
                ))}
              </div>
            )}
            <p className="setup-roles">플레이 카드 {(deck.playCards ?? []).reduce((n, e) => n + (e.count ?? 0), 0)}장</p>
          </fieldset>

          <label>
            <span>시드</span>
            <input value={prefs.seed} onChange={(e) => onPrefs({ seed: e.target.value.replace(/[^0-9]/g, '') })} placeholder="비우면 무작위" inputMode="numeric" />
          </label>
        </>
      )}

      {error && <p className="setup-error">{error}</p>}
      <button type="submit" className="setup-start" disabled={!single}>
        게임 시작
      </button>
    </form>
  )
}

const ROLE_SHORT = { leader: '보안관', guard: '부관', outlaw: '무법자', renegade: '배신자' }
