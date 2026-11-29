/**
 * content/cards/*.json(카드 정의)을 읽어 카드 코드마다 샘플 시리얼을 덱 필요 장수만큼(기본판 매수, 최소 1개) 만들고,
 * 시리얼마다 샘플 일러스트를 ARTS_PER_SERIAL장 만든다.
 * 파일 이름 = 일러스트 = <시리얼>-<번호> (예: content/images/samples/P01-001-02.svg).
 * 카드 이미지는 글자 없는 "풀 일러스트"로 쓰고, 이름·효과·문양은 화면(CardFace)이 위에 겹쳐 그린다.
 * 그래서 샘플도 그림 자리만 채운다 (시리얼마다 무늬가 조금씩 달라 후보끼리 구분 가능).
 * 실제 이미지가 준비되기 전까지 쓰는 임시 이미지. 카드를 추가하면 `npm run samples` 로 다시 생성.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CARDS_DIR = path.join(ROOT, 'content/cards')
const OUT_DIR = path.join(ROOT, 'content/images/samples')

const W = 630
const H = 880
const FONT = "'Pretendard','Malgun Gothic','Apple SD Gothic Neo',sans-serif"

const THEME = {
  action: { bg: '#9a3412', bg2: '#1c0d06', accent: '#fdba74' },
  equipment: { bg: '#1e40af', bg2: '#060b1c', accent: '#93c5fd' },
  character: { bg: '#0f766e', bg2: '#04161a', accent: '#5eead4' },
  role: { bg: '#6b21a8', bg2: '#12061c', accent: '#d8b4fe' },
}

const BACKS = {
  play: { label: 'PLAY', bg: '#1e293b', accent: '#38bdf8' },
  character: { label: 'CHARACTER', bg: '#134e4a', accent: '#5eead4' },
  role: { label: 'ROLE', bg: '#3b0764', accent: '#d8b4fe' },
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 시리얼 문자열로 정해지는 의사 난수 (같은 시리얼 = 같은 그림) */
function rngFrom(str) {
  let h = 2166136261
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

function frontSvg(card, art) {
  const t = THEME[card.type]
  const r = rngFrom(art)
  const blobs = Array.from({ length: 7 }, () => {
    const cx = Math.round(r() * W)
    const cy = Math.round(r() * H * 0.75)
    const rad = Math.round(80 + r() * 220)
    const op = (0.08 + r() * 0.18).toFixed(2)
    return `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${t.accent}" fill-opacity="${op}"/>`
  }).join('\n  ')
  const title = card.ref ?? card.id
  const titleSize = title.length > 12 ? 52 : 68
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="${t.bg}"/>
      <stop offset="1" stop-color="${t.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  ${blobs}
  <g opacity="0.22" stroke="#fff" stroke-width="2" fill="none">
    <path d="M0 ${H * 0.62} Q ${W * 0.3} ${H * 0.5} ${W * 0.55} ${H * 0.58} T ${W} ${H * 0.5}"/>
    <path d="M0 ${H * 0.68} Q ${W * 0.35} ${H * 0.58} ${W * 0.6} ${H * 0.65} T ${W} ${H * 0.6}"/>
  </g>
  <text x="${W / 2}" y="${H * 0.36}" font-family="${FONT}" font-size="${titleSize}" font-weight="800" fill="#fff" fill-opacity="0.28" text-anchor="middle">${esc(title)}</text>
  <text x="${W / 2}" y="${H * 0.36 + 52}" font-family="${FONT}" font-size="24" letter-spacing="6" fill="#fff" fill-opacity="0.3" text-anchor="middle">SAMPLE ${esc(art)}</text>
</svg>
`
}

function backSvg({ label, bg, accent }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" rx="36" fill="${bg}"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="26" fill="none" stroke="${accent}" stroke-opacity="0.7" stroke-width="4"/>
  <circle cx="${W / 2}" cy="${H / 2 - 30}" r="150" fill="none" stroke="${accent}" stroke-width="10"/>
  <path d="M ${W / 2} ${H / 2 - 150} L ${W / 2 + 104} ${H / 2 + 30} L ${W / 2 - 104} ${H / 2 + 30} Z" fill="${accent}" fill-opacity="0.85"/>
  <text x="${W / 2}" y="${H - 170}" font-family="${FONT}" font-size="56" font-weight="800" fill="#fff" text-anchor="middle" letter-spacing="6">${label}</text>
  <text x="${W / 2}" y="${H - 110}" font-family="${FONT}" font-size="28" fill="#fff" fill-opacity="0.5" text-anchor="middle">BA BANG · SAMPLE</text>
</svg>
`
}

function readJsonDir(dir) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
}

const cardsById = new Map(readJsonDir(CARDS_DIR).map((c) => [c.id, c]))
const DECKS_DIR = path.join(ROOT, "content/decks")
const SAMPLE_EXTRA = 0 // 덱 필요 장수보다 더 만들 샘플 시리얼 수 (기본판 매수와 맞추려고 0)
const SAMPLE_MIN = 1
const ARTS_PER_SERIAL = 2 // 시리얼마다 샘플 일러스트 후보 수

/** 덱들에서 카드별 최대 필요 장수 */
const needOf = new Map()
for (const deck of readJsonDir(DECKS_DIR))
  for (const key of ["playCards", "characters", "roles"])
    for (const e of deck[key] ?? []) {
      const n = e.copies?.length ?? e.count ?? 0
      needOf.set(e.card, Math.max(needOf.get(e.card) ?? 0, n))
    }

fs.mkdirSync(OUT_DIR, { recursive: true })
for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.svg')) fs.unlinkSync(path.join(OUT_DIR, f))

let count = 0
for (const card of cardsById.values()) {
  if (!card.code || !THEME[card.type]) {
    console.warn(`건너뜀: ${card.id} (code가 없거나 type이 잘못됨)`)
    continue
  }
  const total = Math.max(SAMPLE_MIN, (needOf.get(card.id) ?? 0) + SAMPLE_EXTRA)
  for (let i = 1; i <= total; i++) {
    const serial = `${card.code}-${String(i).padStart(3, '0')}`
    for (let a = 1; a <= ARTS_PER_SERIAL; a++) {
      const art = `${serial}-${String(a).padStart(2, '0')}`
      fs.writeFileSync(path.join(OUT_DIR, `${art}.svg`), frontSvg(card, art))
      count++
    }
  }
}
for (const [key, theme] of Object.entries(BACKS)) {
  fs.writeFileSync(path.join(OUT_DIR, `back-${key}.svg`), backSvg(theme))
}
console.log(`샘플 일러스트 ${count}장 + 뒷면 ${Object.keys(BACKS).length}장 생성 → content/images/samples/`)
