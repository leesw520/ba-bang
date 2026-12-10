import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { serialsOf } from '../../../content/index.js'
import { EX_VIDEO_LINKS } from '../../exVideos.js'
import './ExCutscene.css'

/**
 * EX 스킬 컷씬: EX 스킬을 쓰면 화면 가운데를 가로지르는 띠가 펼쳐지고, 그 위에 캐릭터의 EX 영상을 짧게 튼다.
 * 영상: 로컬 파일 src/assets/ex-video/<캐릭터 id>.mp4 (저장소에 올리지 않음, .gitignore) → 나무위키 주소 (exVideos.js).
 * 영상을 못 틀면 캐릭터 일러스트를 띠에 띄운다.
 * 화면을 막지 않는다 (클릭은 아래로 통과). 게임에 나온 캐릭터의 영상은 미리 받아 둔다.
 */
const LOCAL = Object.fromEntries(
  Object.entries(import.meta.glob('../../../assets/ex-video/*.mp4', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
    path.split('/').pop().replace(/\.mp4$/, ''),
    url,
  ]),
)
export const exVideoOf = (short) => LOCAL[short] ?? EX_VIDEO_LINKS[short] ?? null

const FALLBACK_MS = 1600 // 영상이 없을 때 띠를 보여 주는 시간
const MAX_MS = 5000 // 영상이 멈추거나 늦게 받아져도 이 시간이 지나면 닫는다
const OUTRO_MS = 380 // 띠가 닫히는 시간

const shortOf = (db, p) => db.copiesById.get(p?.character)?.card?.replace(/^char-/, '')

/** 띠 하나: cut = { name, ex, art, video, side: 'left'(내 EX) | 'right'(상대 EX) }. 다 보여 주면 onDone */
export function ExCutsceneView({ cut, onDone }) {
  const [leaving, setLeaving] = useState(false)
  const [video, setVideo] = useState(cut.video)
  const [ar, setAr] = useState(16 / 9) // 영상 가로/세로 (받아지면 실제 값)
  // 내 EX: 내 캐릭터 카드(.my-dock) 바로 위에 붙인다. 화면 아래에서 그 카드 윗변까지의 거리
  const [anchor] = useState(() => {
    if ((cut.side ?? 'left') !== 'left') return null
    const r = document.querySelector('.my-dock')?.getBoundingClientRect()
    return r ? Math.max(0, Math.round(window.innerHeight - r.top)) : null
  })
  const leave = () => setLeaving(true)

  // 영상이 없거나 못 틀면 정해진 시간 뒤에, 영상이 있으면 끝날 때 닫는다 (오래 걸리면 MAX_MS 에)
  useEffect(() => {
    if (leaving) return
    const t = setTimeout(leave, video ? MAX_MS : FALLBACK_MS)
    return () => clearTimeout(t)
  }, [video, leaving])
  useEffect(() => {
    if (!leaving) return
    const t = setTimeout(onDone, OUTRO_MS)
    return () => clearTimeout(t)
  }, [leaving, onDone])

  return createPortal(
    <div className={`exc side-${cut.side ?? 'left'} ${leaving ? 'is-leaving' : ''}`} style={anchor != null ? { '--anchor': `${anchor}px` } : undefined} role="status" aria-label={`${cut.name} EX 스킬 ${cut.ex}`}>
      <div className="exc-band" style={{ '--ar': ar }}>
        {video ? (
          <video className="exc-media" src={video} autoPlay muted playsInline onLoadedMetadata={(e) => e.target.videoHeight && setAr(e.target.videoWidth / e.target.videoHeight)} onEnded={leave} onError={() => setVideo(null)} />
        ) : (
          cut.art && <div className="exc-media exc-art" style={{ backgroundImage: `url("${cut.art}")` }} />
        )}
        <div className="exc-shine" />
      </div>
      <div className="exc-caption">
        <span className="exc-tag">EX</span>
        <b className="exc-ex">{cut.ex}</b>
        <span className="exc-name">{cut.name}</span>
      </div>
    </div>,
    document.body,
  )
}

/** 게임 화면: 기록에 EX 사용이 새로 올라오면 컷씬을 띄운다. self = 보는 사람 자리 (그 사람의 EX는 왼쪽, 다른 사람은 오른쪽) */
export default function ExCutscene({ log, players, db, disabled, self }) {
  const seen = useRef(log.length)
  const [cut, setCut] = useState(null)
  const done = useCallback(() => setCut(null), [])

  useEffect(() => {
    if (log.length < seen.current || disabled) {
      seen.current = log.length
      return
    }
    const fresh = log.slice(seen.current)
    seen.current = log.length
    const e = fresh.findLast((x) => x.t === 'ex')
    if (!e) return
    const short = shortOf(db, players[e.player])
    const card = db.cardsById.get(`char-${short}`)
    if (!card) return
    setCut({
      key: `${log.length}-${e.player}`,
      name: card.name,
      ex: /「(.+?)」/.exec(e.msg ?? '')?.[1] ?? 'EX',
      art: serialsOf(card)[0]?.url ?? null,
      video: exVideoOf(short),
      side: e.player === self ? 'left' : 'right',
    })
  }, [log, players, db, disabled, self])

  // 이 게임에 나온 캐릭터의 영상을 미리 받아 둔다
  const preload = useMemo(() => [...new Set(players.map((p) => exVideoOf(shortOf(db, p))))].filter(Boolean), [players, db])

  return (
    <>
      {createPortal(
        <div className="exc-preload" aria-hidden="true">
          {preload.map((src) => (
            <video key={src} src={src} preload="auto" muted playsInline />
          ))}
        </div>,
        document.body,
      )}
      {cut && <ExCutsceneView key={cut.key} cut={cut} onDone={done} />}
    </>
  )
}
