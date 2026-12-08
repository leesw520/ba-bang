/**
 * 주사위 판정 규칙 (순수 함수). 엔진·화면·데이터 검사가 함께 쓴다.
 *
 * check = { when, dice: 1~3, match: { allOf?: [눈…], anyOf?: [눈…], doubles?: true, sumAtLeast?: n }, onMatch, onMiss }
 *   allOf    모든 주사위가 이 눈 중 하나 (예: [2, 4, 6] = 모두 짝수)
 *   anyOf    하나라도 이 눈 중 하나가 나옴 (주사위 1개면 그 눈이 이 중 하나)
 *   doubles  모든 눈이 같음 (주사위 2개 이상)
 *   sumAtLeast  눈의 합이 이 수 이상 (예: 감옥 = 주사위 2개 합 9 이상)
 * 적힌 조건을 모두 만족하면 성공. 조건이 하나도 없으면 항상 성공.
 */
export const MIN_DICE = 1
export const MAX_DICE = 3
export const MATCH_KEYS = ['allOf', 'anyOf', 'doubles', 'sumAtLeast']

export const diceCountOf = (check) => check?.dice ?? 1

/** 굴린 눈 목록이 조건에 맞는지 */
export function matchDice(match = {}, values) {
  if (match.allOf && !values.every((v) => match.allOf.includes(v))) return false
  if (match.anyOf && !values.some((v) => match.anyOf.includes(v))) return false
  if (match.doubles && !values.every((v) => v === values[0])) return false
  if (match.sumAtLeast != null && values.reduce((a, v) => a + v, 0) < match.sumAtLeast) return false
  return true
}

/** 판정이 성공할 확률 (가능한 모든 눈 조합을 세어 정확히 계산) */
export function successChance(check) {
  const n = diceCountOf(check)
  let ok = 0
  let total = 0
  const rec = (values) => {
    if (values.length === n) {
      total++
      if (matchDice(check.match, values)) ok++
      return
    }
    for (let f = 1; f <= 6; f++) rec([...values, f])
  }
  rec([])
  return ok / total
}

/** 눈 목록을 읽기 쉽게: [2,4,6] → 짝수, [1,3,5] → 홀수, 그 밖은 4·5·6 */
function facesLabel(faces) {
  const key = [...faces].sort().join(',')
  if (key === '2,4,6') return '짝수'
  if (key === '1,3,5') return '홀수'
  return faces.join('·')
}

/** 조건을 사람이 읽는 문장으로 (예: "주사위 2개 중 하나라도 6") */
export function describeDiceMatch(check) {
  const n = diceCountOf(check)
  const m = check.match ?? {}
  const parts = []
  if (m.allOf) parts.push(`${n === 1 ? '' : '모두 '}${facesLabel(m.allOf)}`)
  if (m.anyOf) parts.push(n === 1 ? m.anyOf.join('·') : `하나라도 ${m.anyOf.join('·')}`)
  if (m.doubles) parts.push(n === 2 ? '같은 눈' : '모두 같은 눈')
  if (m.sumAtLeast != null) parts.push(`합 ${m.sumAtLeast} 이상`)
  const what = n === 1 ? '주사위' : `주사위 ${n}개`
  return `${what} ${parts.join(', ') || '아무 눈'}`
}
