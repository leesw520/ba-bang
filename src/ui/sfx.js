// 게임 효과음. 파일은 src/assets/sfx/*.mp3 — 효과음 라보 (https://soundeffect-lab.info/).
// 게임 안 효과음으로만 쓴다 (효과음만 따로 들려주는 화면·배포는 금지). 파일이 없으면 아무 소리도 내지 않는다.
const files = import.meta.glob('../assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' })
const URLS = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop().replace(/\.mp3$/, ''), url]))

const VOLUME = 0.6
/** 장전 소리가 끝나고 발사할 때까지 (ms) */
export const READY_GAP = 650
/** 발사 뒤 피격음까지 (ms) */
export const STRUCK_GAP = 300

/** 뱅!을 조준할 때 무작위로 하나 */
export const READY = ['handgun-ready1', 'machinegun-magazine-set1', 'shotgun-pumpaction1', 'sniperrifle-boltaction1']
/** 기관총: 번갈아 */
export const VOLLEY = ['machinegun-firing1', 'heavy-machine-gun1']
/** 다이너마이트 폭발: 무작위로 하나 */
export const BOMB = ['bomb1', 'bomb3']
export const SHOT = 'handgun-firing1'
export const STRUCK = 'shot-struck1'
export const BEAM = 'beamgun-shot1'

const pick = (list, rnd = Math.random) => list[Math.floor(rnd() * list.length)]

const MUTE_KEY = 'ba-bang-sfx-muted'
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
})()
/** 효과음 파일이 하나라도 있는지 (없으면 끄기 버튼도 보이지 않는다) */
export const sfxAvailable = Object.keys(URLS).length > 0
export const sfxMuted = () => muted
export function setSfxMuted(v) {
  muted = !!v
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    // 저장 못 해도 이번 화면에서는 적용
  }
}

export function playSfx(name) {
  const url = URLS[name]
  if (!url || muted) return
  const a = new Audio(url)
  a.volume = VOLUME
  a.play().catch(() => {})
}

/** cues: [{ id, at }] 를 at(ms) 뒤에 차례로. 돌려주는 값: 취소 함수 */
export function playCues(cues = []) {
  const ts = cues.map((c) => setTimeout(() => playSfx(c.id), c.at ?? 0))
  return () => ts.forEach(clearTimeout)
}

/**
 * 새로 생긴 로그 묶음(fresh)에서 효과음을 정한다 (화면 연출과 같은 때에 울리도록 연출에 쓰는 로그에 단다).
 *   isShown(e) : 연출로 보여 주는 로그인지
 *   pending    : 묶음이 끝난 뒤 남은 처리 대기열 (아직 막을지 고르는 공격)
 *   mem        : 화면이 가진 기억 { volley: 기관총 번갈이 순번, seen: 이미 소리를 낸 공격 id }
 * 돌려주는 값: { cues: Map(로그 번호 → [{ id, at }]), now: [id] (붙일 로그가 없어 바로 울릴 것) }
 *
 *   뱅!  : 카드·EX를 쓸 때 장전 소리 → 막을지 정한 뒤 발사 (빗나감!이면 발사 + 피격음)
 *          막을 카드가 없어 바로 맞으면 장전 소리 뒤 곧바로 발사
 *   기관총: 쓸 때 서브머신건 · 중기관총 번갈아
 *   빔!  : 쓸 때 빔 소리
 *   다이너마이트: 터질 때 폭발 1·3 중 하나
 */
export function sfxCues(fresh, { isShown, pending = [], mem, rnd = Math.random }) {
  const cues = new Map()
  const now = []
  const add = (e, id, at = 0) => {
    if (!cues.has(e.n)) cues.set(e.n, [])
    cues.get(e.n).push({ id, at })
  }
  const heads = [] // 공격을 시작했을 수 있는 카드·EX 사용 로그
  let waiting = 0 // 다음 연출 로그에 붙일 발사 소리 수
  let shotsOnHead = 0

  for (let k = 0; k < fresh.length; k++) {
    const e = fresh[k]
    const shown = isShown(e)
    if (shown && waiting) {
      for (let j = 0; j < waiting; j++) add(e, SHOT, j * 200)
      waiting = 0
    }
    if (e.t === 'play' || e.t === 'ex' || e.t === 'ability') {
      heads.push({ e, kinds: new Set() })
      shotsOnHead = 0
    }
    // 공격한 쪽의 카드·EX 사용만 (막는 쪽의 능력 사용은 아님)
    const head = heads.at(-1)?.e.player !== e.player ? heads.at(-1) : null
    if ((e.t === 'respond' || e.t === 'nohit') && e.atk && head) head.kinds.add(e.atk)
    if (e.t === 'respond' && e.atk === 'bang') {
      add(e, SHOT, 0)
      add(e, STRUCK, STRUCK_GAP)
    } else if (e.t === 'nohit' && e.atk === 'bang') {
      // 같은 묶음에서 카드를 쓰자마자 맞음 → 장전 소리 뒤 곧바로
      if (head) add(head.e, SHOT, READY_GAP + shotsOnHead++ * 200)
      else waiting++
    } else if (e.t === 'damage' && e.cause === 'eq-bomb') {
      add(e, pick(BOMB, rnd), 0)
    }
  }
  for (let j = 0; j < waiting; j++) now.push(SHOT)

  // 아직 막을지 고르는 공격: 마지막 카드·EX 사용이 시작한 것
  const fresh_ = pending.filter((p) => p.type === 'attack' && !mem.seen.has(p.id))
  for (const p of fresh_) mem.seen.add(p.id)
  const last = heads.at(-1)
  if (last) for (const p of fresh_) if (p.source === last.e.player) last.kinds.add(p.bang ? 'bang' : p.beam ? 'beam' : p.volley ? 'volley' : 'other')

  for (const { e, kinds } of heads) {
    const lead = []
    if (kinds.has('bang')) lead.push({ id: pick(READY, rnd), at: 0 })
    if (kinds.has('volley')) lead.push({ id: VOLLEY[mem.volley++ % VOLLEY.length], at: 0 })
    if (kinds.has('beam')) lead.push({ id: BEAM, at: 0 })
    if (lead.length) cues.set(e.n, [...lead, ...(cues.get(e.n) ?? [])])
  }
  return { cues, now }
}
