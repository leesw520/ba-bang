/**
 * 덱 JSON 파일 쓰기 도우미 (개발 서버의 시리얼 선택 저장에서 사용).
 * 사람이 읽고 고치기 쉽게, 카드 한 줄 = 한 항목 형태로 정렬해서 쓴다.
 */
import fs from 'node:fs'
import path from 'node:path'

const j = (v) => JSON.stringify(v)
const inline = (v) => j(v).replace(/,/g, ', ').replace(/:/g, ': ').replace(/^\{/, '{ ').replace(/\}$/, ' }')

function entryLine(e) {
  const parts = [`"card": ${j(e.card)}`]
  if (e.copies) parts.push(`"copies": [${e.copies.map((c) => `{ "suit": ${j(c.suit)}, "rank": ${j(c.rank)} }`).join(', ')}]`)
  if (e.count != null) parts.push(`"count": ${e.count}`)
  if (e.serials?.length) parts.push(`"serials": [${e.serials.map(j).join(', ')}]`)
  if (e.note) parts.push(`"note": ${j(e.note)}`)
  for (const [k, v] of Object.entries(e)) if (!['card', 'copies', 'count', 'serials', 'note'].includes(k)) parts.push(`${j(k)}: ${j(v)}`)
  return `    { ${parts.join(', ')} }`
}

export function formatDeck(deck) {
  const known = ['id', 'name', 'description', 'playerCount', 'roleSetup', 'playCards', 'characters', 'roles']
  const lines = ['{']
  const fields = []
  fields.push(`  "id": ${j(deck.id)}`)
  fields.push(`  "name": ${j(deck.name)}`)
  if (deck.description != null) fields.push(`  "description": ${j(deck.description)}`)
  fields.push(`  "playerCount": ${inline(deck.playerCount)}`)
  if (deck.roleSetup)
    fields.push(
      `  "roleSetup": {\n${Object.entries(deck.roleSetup)
        .map(([k, v]) => `    ${j(k)}: ${j(v).replace(/,/g, ', ')}`)
        .join(',\n')}\n  }`,
    )
  for (const key of ['playCards', 'characters', 'roles'])
    if (deck[key]) fields.push(`  ${j(key)}: [\n${deck[key].map(entryLine).join(',\n')}\n  ]`)
  for (const [k, v] of Object.entries(deck)) if (!known.includes(k)) fields.push(`  ${j(k)}: ${JSON.stringify(v, null, 2).replace(/\n/g, '\n  ')}`)
  lines.push(fields.join(',\n'))
  lines.push('}')
  return lines.join('\n') + '\n'
}

/** content/decks/ 에서 id 로 덱 파일 찾기 → { file, deck } */
export function findDeckFile(decksDir, deckId) {
  for (const f of fs.readdirSync(decksDir)) {
    if (!f.endsWith('.json')) continue
    const file = path.join(decksDir, f)
    const deck = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (deck.id === deckId) return { file, deck }
  }
  return null
}

/** 시리얼 정보 파일: 한 줄에 시리얼 하나 */
export function formatSerials(list) {
  const order = ['serial', 'name', 'tags', 'main', 'credits']
  const line = (o) => {
    const keys = [...order.filter((k) => o[k] !== undefined), ...Object.keys(o).filter((k) => !order.includes(k))]
    const val = (v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? `{ ${Object.entries(v).map(([a, b]) => `${j(a)}: ${j(b)}`).join(', ')} }`
        : j(v).replace(/","/g, '", "')
    return `  { ${keys.map((k) => `${j(k)}: ${val(o[k])}`).join(', ')} }`
  }
  return `[\n${list.map(line).join(',\n')}\n]\n`
}

/** content/serials/ 에서 시리얼이 적힌 파일 찾기. 없으면 base.json (없으면 새로 만듦) → { file, list, entry } */
export function findSerialEntry(serialsDir, serial) {
  fs.mkdirSync(serialsDir, { recursive: true })
  for (const f of fs.readdirSync(serialsDir)) {
    if (!f.endsWith('.json')) continue
    const file = path.join(serialsDir, f)
    const list = JSON.parse(fs.readFileSync(file, 'utf8'))
    const entry = list.find((e) => e.serial === serial)
    if (entry) return { file, list, entry }
  }
  const file = path.join(serialsDir, 'base.json')
  const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
  const entry = { serial }
  list.push(entry)
  list.sort((a, b) => a.serial.localeCompare(b.serial))
  return { file, list, entry }
}
