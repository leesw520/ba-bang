/**
 * content/cards/*.json(카드 정의)과 content/prints/*.json(시리얼)을 읽어
 * content/images/samples/<시리얼>.svg 샘플 카드 이미지를 만든다.
 * 플레이 카드는 왼쪽 아래에 무늬·숫자를 표시한다.
 * 실제 이미지가 준비되기 전까지 쓰는 임시 이미지. 카드를 추가하면 `npm run samples` 로 다시 생성.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CARDS_DIR = path.join(ROOT, 'content/cards')
const PRINTS_DIR = path.join(ROOT, 'content/prints')
const OUT_DIR = path.join(ROOT, 'content/images/samples')

const W = 630
const H = 880
const FONT = "'Pretendard','Malgun Gothic','Apple SD Gothic Neo',sans-serif"

const THEME = {
  action: { label: '행동', bg: '#9a3412', accent: '#fdba74' },
  equipment: { label: '장비', bg: '#1e40af', accent: '#93c5fd' },
  character: { label: '캐릭터', bg: '#0f766e', accent: '#5eead4' },
  role: { label: '역할', bg: '#6b21a8', accent: '#d8b4fe' },
}

const BACKS = {
  play: { label: 'PLAY', bg: '#1e293b', accent: '#38bdf8' },
  character: { label: 'STUDENT', bg: '#134e4a', accent: '#5eead4' },
  role: { label: 'ROLE', bg: '#3b0764', accent: '#d8b4fe' },
}

const SUIT = {
  spades: ['♠', '#e2e8f0'],
  hearts: ['♥', '#fb7185'],
  diamonds: ['♦', '#fb7185'],
  clubs: ['♣', '#e2e8f0'],
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 한글 기준 대략적인 글자 수로 줄바꿈 (공백 우선) */
function wrap(text, maxChars) {
  const lines = []
  let line = ''
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (next.length <= maxChars) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = word
    while (line.length > maxChars) {
      lines.push(line.slice(0, maxChars))
      line = line.slice(maxChars)
    }
  }
  if (line) lines.push(line)
  return lines
}

function statLine(card) {
  if (card.type === 'character') return `체력 ${'♥'.repeat(card.hp)}${card.school ? `  ·  ${card.school}` : ''}`
  if (card.type === 'equipment') {
    const slot = card.equip?.slot
    if (slot === 'weapon') return `무기 · 사거리 ${card.equip.range}`
    if (slot === 'status') return '상태 카드'
    return '장비'
  }
  if (card.type === 'action' && card.reaction) return '대응 카드'
  return card.ref ?? ''
}

function readJsonDir(dir) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
}

function cornerSvg(print) {
  if (!SUIT[print.suit]) return ''
  const [sym, color] = SUIT[print.suit]
  return `<rect x="40" y="${H - 156}" width="120" height="96" rx="16" fill="#000" fill-opacity="0.45"/>
  <text x="100" y="${H - 92}" font-family="${FONT}" font-size="46" font-weight="800" fill="${color}" text-anchor="middle">${esc(print.rank)}${sym}</text>`
}

function frontSvg(card, print) {
  const t = THEME[card.type]
  const lineLen = 16
  const body = wrap(card.text, lineLen).slice(0, 6)
  const nameSize = card.name.length > 5 ? 60 : 74
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${t.bg}"/>
      <stop offset="1" stop-color="#0b1020"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="36" fill="url(#g)"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="26" fill="none" stroke="${t.accent}" stroke-opacity="0.6" stroke-width="4"/>
  <text x="48" y="92" font-family="${FONT}" font-size="34" font-weight="700" fill="${t.accent}">${t.label}</text>
  <text x="${W - 48}" y="92" font-family="${FONT}" font-size="26" fill="#ffffff" fill-opacity="0.55" text-anchor="end">SAMPLE</text>
  <rect x="48" y="126" width="${W - 96}" height="270" rx="20" fill="#000" fill-opacity="0.25"/>
  <text x="${W / 2}" y="280" font-family="${FONT}" font-size="${nameSize}" font-weight="800" fill="#fff" text-anchor="middle">${esc(card.name)}</text>
  <text x="${W / 2}" y="346" font-family="${FONT}" font-size="30" fill="${t.accent}" text-anchor="middle">${esc(statLine(card))}</text>
  ${body
    .map(
      (ln, i) =>
        `<text x="${W / 2}" y="${470 + i * 48}" font-family="${FONT}" font-size="33" fill="#f1f5f9" text-anchor="middle">${esc(ln)}</text>`,
    )
    .join('\n  ')}
  ${cornerSvg(print)}
  <text x="${W - 48}" y="${H - 92}" font-family="monospace" font-size="24" fill="#ffffff" fill-opacity="0.45" text-anchor="end">${esc(print.serial)}</text>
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

const cardsById = new Map(readJsonDir(CARDS_DIR).map((c) => [c.id, c]))
const prints = readJsonDir(PRINTS_DIR)

fs.mkdirSync(OUT_DIR, { recursive: true })
for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.svg')) fs.unlinkSync(path.join(OUT_DIR, f))

let count = 0
for (const print of prints) {
  const card = cardsById.get(print.card)
  if (!card || !THEME[card.type]) {
    console.warn(`건너뜀: ${print.serial} (카드 "${print.card}"를 찾을 수 없거나 type이 잘못됨)`)
    continue
  }
  fs.writeFileSync(path.join(OUT_DIR, `${print.serial}.svg`), frontSvg(card, print))
  count++
}
for (const [key, theme] of Object.entries(BACKS)) {
  fs.writeFileSync(path.join(OUT_DIR, `back-${key}.svg`), backSvg(theme))
}
console.log(`샘플 이미지 ${count}장 + 뒷면 ${Object.keys(BACKS).length}장 생성 → content/images/samples/`)
