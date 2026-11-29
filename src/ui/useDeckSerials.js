import { useCallback, useRef, useState } from 'react'

const SECTIONS = ['playCards', 'characters', 'roles']

/** deck 에서 cardId 항목의 serial 을 넣거나 뺀 새 덱과, 바뀐 serials 목록 */
function toggled(deck, cardId, serial) {
  let serials = null
  const copy = { ...deck }
  for (const key of SECTIONS) {
    if (!copy[key]) continue
    copy[key] = copy[key].map((entry) => {
      if (entry.card !== cardId) return entry
      const cur = entry.serials ?? []
      serials = cur.includes(serial) ? cur.filter((s) => s !== serial) : [...cur, serial].sort()
      const { serials: _old, ...rest } = entry
      return serials.length ? { ...rest, serials } : rest
    })
  }
  return { deck: copy, serials }
}

/**
 * 덱에 넣을 시리얼 고르기 + 시리얼의 대표 일러스트 고르기.
 * 화면의 덱은 바로 바꾸고, 개발 서버(npm run dev)에서는 content/decks/*.json 에도 저장한다.
 * 저장 API가 없으면(빌드된 페이지 등) 이 화면에서만 바뀌고 status 가 'local' 이 된다.
 * @returns { decks, toggleSerial(deckId, cardId, serial), mains, setMain(serial, art|null), status: 'idle'|'saving'|'saved'|'local'|'error', error }
 */
export function useDeckSerials(initialDecks) {
  const [decks, setDecks] = useState(initialDecks)
  const decksRef = useRef(initialDecks)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)

  const save = useCallback(async (url, payload) => {
    setStatus('saving')
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (res.status === 404 || res.status === 405) return setStatus('local')
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) throw new Error(data.error ?? `저장 실패 (${res.status})`)
      setError(null)
      setStatus('saved')
    } catch (e) {
      setError(e.message)
      setStatus('error')
    }
  }, [])

  /** 시리얼을 덱에 넣기/빼기 */
  const toggleSerial = useCallback(
    (deckId, cardId, serial) => {
      const target = decksRef.current.find((d) => d.id === deckId)
      if (!target) return
      const { deck, serials } = toggled(target, cardId, serial)
      if (!serials) return
      decksRef.current = decksRef.current.map((d) => (d.id === deckId ? deck : d))
      setDecks(decksRef.current)
      save('/__api/deck-serials', { deckId, cardId, serials })
    },
    [save],
  )

  /** 대표 일러스트: mains[serial] = 일러스트 이름 (null = 지정 해제 → 첫 번째 일러스트) */
  const [mains, setMains] = useState({})
  const setMain = useCallback(
    (serial, art) => {
      setMains((m) => ({ ...m, [serial]: art }))
      save('/__api/serial-main', { serial, main: art })
    },
    [save],
  )

  return { decks, toggleSerial, mains, setMain, status, error }
}
