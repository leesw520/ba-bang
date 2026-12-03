import { useCallback, useRef, useState } from 'react'

const SECTIONS = ['playCards', 'characters', 'roles']

/** deck 에서 cardId 항목의 serials 를 next(현재 목록) 로 바꾼 새 덱과, 바뀐 serials 목록 */
function changed(deck, cardId, next) {
  let serials = null
  const copy = { ...deck }
  for (const key of SECTIONS) {
    if (!copy[key]) continue
    copy[key] = copy[key].map((entry) => {
      if (entry.card !== cardId) return entry
      serials = next(entry.serials ?? [])
      const { serials: _old, ...rest } = entry
      return serials.length ? { ...rest, serials } : rest
    })
  }
  return { deck: copy, serials }
}

/**
 * 덱의 카드(사본)마다 쓸 시리얼(일러스트) 고르기. serials[i] = i번째 사본의 시리얼. 같은 시리얼을 여러 장에 써도 된다.
 * 화면의 덱은 바로 바꾸고, 개발 서버(npm run dev)에서는 content/decks/*.json 에도 저장한다.
 * 저장 API가 없으면(빌드된 페이지 등) 이 화면에서만 바뀌고 status 가 'local' 이 된다.
 * @returns { decks, assignSerial(deckId, cardId, index, serial, need, fallback), status: 'idle'|'saving'|'saved'|'local'|'error', error }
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

  const update = useCallback(
    (deckId, cardId, next) => {
      const target = decksRef.current.find((d) => d.id === deckId)
      if (!target) return
      const { deck, serials } = changed(target, cardId, next)
      if (!serials) return
      decksRef.current = decksRef.current.map((d) => (d.id === deckId ? deck : d))
      setDecks(decksRef.current)
      save('/__api/deck-serials', { deckId, cardId, serials })
    },
    [save],
  )

  /**
   * 덱 카드 한 장(index번째 사본)의 시리얼 정하기. 앞쪽에 아직 안 고른 사본이 있으면 fallback(카드의 첫 시리얼)으로 채운다.
   */
  const assignSerial = useCallback(
    (deckId, cardId, index, serial, need, fallback) =>
      update(deckId, cardId, (cur) => {
        const next = cur.slice(0, need)
        while (next.length <= index) next.push(fallback)
        next[index] = serial
        return next
      }),
    [update],
  )

  return { decks, assignSerial, status, error }
}
