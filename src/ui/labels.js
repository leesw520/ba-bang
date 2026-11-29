/** 화면 표시용 한글 라벨 */

export const TYPE_LABEL = {
  character: '캐릭터',
  role: '역할',
  action: '행동',
  equipment: '장비',
}

export const ROLE_LABEL = {
  leader: '리더 (뱅: 보안관)',
  guard: '아군 (뱅: 부관)',
  outlaw: '적대 (뱅: 무법자)',
  renegade: '단독 (뱅: 배신자)',
}

export const SUIT_SYMBOL = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' }
export const isRedSuit = (suit) => suit === 'hearts' || suit === 'diamonds'

/** "Q♥" 형태. 무늬가 없는 카드(캐릭터·역할)는 빈 문자열 */
export const suitRankOf = (print) => (print?.suit ? `${print.rank}${SUIT_SYMBOL[print.suit]}` : '')

export const IMAGE_SOURCE_LABEL = {
  variant: '바리에이션 이미지',
  serial: '시리얼 전용 이미지',
  card: '카드 공통 이미지',
  sample: '샘플 이미지',
  missing: '이미지 없음',
}

const TARGET_LABEL = {
  player_in_range: '사거리 안 1명',
  player_at_distance: '거리 제한 1명',
  any_player: '아무나 1명',
  self: '자신',
  all: '모든 플레이어',
}

const SLOT_LABEL = { weapon: '무기', gear: '장비', status: '상태 (다른 사람 앞에 놓거나 넘겨짐)' }

/** 엔진 효과 데이터를 사람이 읽는 한 줄로 */
export function describeEffect(e) {
  const t = TARGET_LABEL[e.target] ?? e.target
  switch (e.kind) {
    case 'attack':
      return `공격 → ${t}${e.countsAsShot ? ' (턴당 사격 1회 제한에 포함)' : ''}`
    case 'attack_all':
      return `전체 공격 → 다른 모두 (막기: ${e.respondWith === 'dodge' ? '엄폐' : '사격'} 카드)`
    case 'dodge':
      return '공격 1회 무효'
    case 'heal': {
      const extra = []
      if (e.noEffectAtPlayers) extra.push(`${e.noEffectAtPlayers}명 남으면 무효`)
      if (e.lifesaver) extra.push('치명상 시 즉시 사용 가능')
      return `회복 ${e.amount} → ${t}${extra.length ? ` (${extra.join(', ')})` : ''}`
    }
    case 'draw':
      return `카드 ${e.amount}장 뽑기`
    case 'steal':
      return `카드 1장 가져오기 → 거리 ${e.maxDistance} 이내 1명`
    case 'force_discard':
      return `카드 1장 버리게 하기 → ${t}`
    case 'duel':
      return `결투 → ${t}`
    case 'general_store':
      return '인원수만큼 펼치고 차례로 1장씩 가져가기'
    default:
      return JSON.stringify(e)
  }
}

const WHEN_LABEL = { attacked: '공격받을 때', turn_start: '내 턴 시작 시' }
const OUTCOME_LABEL = {
  dodge: '공격 무효',
  discard_self: '이 카드 버림',
  skip_turn: '턴 건너뜀',
  pass_left: '왼쪽 플레이어에게 넘김',
}
const outcome = (o) => (o.do === 'damage' ? `체력 −${o.amount}` : (OUTCOME_LABEL[o.do] ?? o.do))

/** 판정 규칙을 사람이 읽는 줄 목록으로 */
export function describeCheck(c) {
  const cond = [
    c.match?.suits?.map((s) => SUIT_SYMBOL[s]).join('/'),
    c.match?.ranks && `${c.match.ranks[0]}~${c.match.ranks.at(-1)}`,
  ]
    .filter(Boolean)
    .join(' ')
  const lines = [`${WHEN_LABEL[c.when] ?? c.when} 판정: ${cond}`]
  if (c.onMatch?.length) lines.push(`나오면 → ${c.onMatch.map(outcome).join(', ')}`)
  if (c.onMiss?.length) lines.push(`안 나오면 → ${c.onMiss.map(outcome).join(', ')}`)
  return lines
}

/** 카드 종류별 핵심 수치 [라벨, 값] 목록 */
export function statsOf(card) {
  const s = []
  if (card.type === 'character') {
    s.push(['체력', card.hp])
    if (card.school) s.push(['학교', card.school])
  }
  if (card.type === 'role') s.push(['구분', ROLE_LABEL[card.roleKind] ?? card.roleKind])
  if (card.type === 'action') s.push(['사용', card.reaction ? '대응 (상대 턴에도 가능)' : '내 턴'])
  if (card.type === 'equipment') {
    const eq = card.equip ?? {}
    s.push(['슬롯', SLOT_LABEL[eq.slot] ?? eq.slot])
    if (eq.range != null) s.push(['사거리', eq.range])
    if (eq.unlimitedAttacks) s.push(['사격 제한', '없음'])
    if (eq.distanceToOthers) s.push(['내가 보는 거리', signed(eq.distanceToOthers)])
    if (eq.distanceFromOthers) s.push(['남이 보는 거리', signed(eq.distanceFromOthers)])
  }
  if (card.ref) s.push(['뱅 원본', card.ref])
  return s
}

const signed = (n) => (n > 0 ? `+${n}` : String(n))
