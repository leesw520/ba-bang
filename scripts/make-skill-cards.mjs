/**
 * 능력·EX 스킬 설계 시안(content/reference/design/abilities/index.html)의 캐릭터 데이터에서
 * 스킬 카드 정의(content/cards/skills.json)를 만든다.
 *
 * - 시안의 확정 항목(고유 능력 a, EX e)만 옮긴다. 후보(ca, ce)는 옮기지 않는다.
 * - 스킬 카드 코드 = S + 캐릭터 번호 (C01 시로코 → S01).
 * - 시안은 git에 넣지 않는 참고 폴더에 있으므로, 시안을 고친 뒤 이 스크립트를 다시 실행해 카드 데이터에 반영한다.
 *
 * 사용: node scripts/make-skill-cards.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DESIGN = path.join(ROOT, 'content/reference/design/abilities/index.html')
const OUT = path.join(ROOT, 'content/cards/skills.json')
const CHARS = path.join(ROOT, 'content/cards/characters.json')

const html = fs.readFileSync(DESIGN, 'utf8')
const script = html.match(/<script>\r?\n([\s\S]*?)<\/script>\r?\n<\/body>/)[1]
// 시안 스크립트를 화면 없이 실행해 C 배열만 꺼낸다
const el = { innerHTML: '', addEventListener() {}, querySelectorAll: () => [] }
const doc = { getElementById: () => el, querySelectorAll: () => [], addEventListener() {} }
const { C } = new Function('document', 'location', 'window', `${script};return {C}`)(doc, { hash: '' }, { addEventListener() {} })

const characters = JSON.parse(fs.readFileSync(CHARS, 'utf8'))
const charByCode = new Map(characters.map((c) => [c.code, c]))

const split = (s) => (s ? s.split('|').map((x) => x.trim()).filter(Boolean) : [])
const phases = (p) => (p ? p.split('·') : [])
const KIND = { atk: 'attack', sta: 'status', def: 'defense', ops: 'utility' }
/**
 * 스킬 아이콘: 능력·EX 스킬 이름 앞에 붙이는, 그 스킬 자체를 나타내는 아이콘 — "캐릭터 번호-칸".
 * 무적·혼란·공포·보호막·빔!·도발·분노·정화 같은 키워드는 여기 적지 않는다 — 글자 속 낱말에 자동으로 붙는다 (CardEffect.jsx KEYWORD_ICON).
 */
const ICONS = {
  'C01-E1': 'summon', // 드론 소환
  'C16-E1': 'summon', // 도와주세요, 페로로 님! (페로로 인형 소환)
  'C07-E1′': 'reload', // 재장전
  'C12-A1': 'luck', // 행운
}
const withIcon = (block, key) => (ICONS[key] ? { icon: ICONS[key], ...block } : block)

const ability = (a) => ({ name: a.n, timing: a.t, phases: phases(a.p), lines: split(a.s), limits: split(a.lim) })
const ex = (e, i) => ({
  slot: e.code ?? `E${i + 1}`,
  name: e.n,
  ap: e.ap,
  kind: KIND[e.k] ?? e.k,
  timing: e.t,
  phases: phases(e.p),
  lines: split(e.s),
  limits: split(e.lim),
})

// 확정 항목(a, e)이 하나도 없는 캐릭터(후보만 있는 시안)는 아직 스킬 카드를 만들지 않는다
const out = C.filter((c) => c.a.length || c.e.length).map((c) => {
  const char = charByCode.get(c.code)
  if (!char) throw new Error(`characters.json에 ${c.code}가 없습니다`)
  const num = c.code.slice(1)
  const card = { id: `skill-${c.id}`, code: `S${num}`, type: 'skill', name: c.name, character: char.id, text: '' }
  if (c.a.length) card.ability = withIcon(ability(c.a[0]), `${c.code}-A1`)
  if (c.e.length) card.ex = c.e.map((e, i) => { const b = ex(e, i); return withIcon(b, `${c.code}-${b.slot}`) })
  if (c.rule) card.rule = c.rule
  if (c.hold) card.pending = c.hold
  return card
})

// 한 카드에 한 줄씩 (긴 줄은 그대로) — characters.json 과 비슷한 모양
const body = out.map((c) => `  ${JSON.stringify(c, null, 0)}`).join(',\n')
fs.writeFileSync(OUT, `[\n${body}\n]\n`)
console.log(`skills.json: ${out.length}장 (능력 ${out.filter((c) => c.ability).length}, EX ${out.filter((c) => c.ex).length})`)
for (const c of out) if (!c.ability || !c.ex) console.log(`  미정: ${c.code} ${c.name}${c.ability ? '' : ' 능력'}${c.ex ? '' : ' EX'}`)
