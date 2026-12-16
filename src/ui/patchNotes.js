import raw from '../../PATCH_NOTES.md?raw'

/**
 * PATCH_NOTES.md 에서 올린 업데이트만 꺼낸다 (제목이 날짜뿐인 "## YYYY-MM-DD" 절).
 * "다음 업데이트"(아직 안 올린 것)와 설명 문단은 빼고, 최신이 앞.
 * [{ date, groups: [{ title, items: [문장] }] }]
 */
export function parsePatchNotes(text) {
  const out = []
  let cur = null
  let group = null
  for (const line of text.split(/\r?\n/)) {
    const h2 = /^## (.+)$/.exec(line)
    if (h2) {
      const date = h2[1].trim()
      cur = /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, groups: [] } : null
      if (cur) out.push(cur)
      group = null
      continue
    }
    if (!cur) continue
    const h3 = /^### (.+)$/.exec(line)
    if (h3) {
      group = { title: h3[1].trim(), items: [] }
      cur.groups.push(group)
      continue
    }
    const li = /^\s*- (.+)$/.exec(line)
    if (li) {
      if (!group) cur.groups.push((group = { title: null, items: [] }))
      group.items.push(li[1].trim())
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

export const patchNotes = parsePatchNotes(raw)
