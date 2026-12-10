/** 화면 표시용 한글 라벨 */
import { describeDiceMatch, successChance } from '../engine/dice.js'

export const TYPE_LABEL = {
  character: '캐릭터',
  role: '역할',
  action: '행동',
  equipment: '장비',
  skill: '스킬',
  bond: '결속',
  status: '상태',
}
/** 카드 종류 라벨: 플레이 카드는 태그 ("장착, 방해"), 그 밖(캐릭터·역할·스킬)은 종류 이름 */
export const typeLabelOf = (card) => tagsOf(card)?.join(', ') ?? TYPE_LABEL[card?.type]

/** 결속 카드 색 */
/**
 * 카드 태그: 카드 색(뱅의 갈색·파란색·녹색) 대신 카드에 글자로 적는 쓰는 법.
 * 종류 = 행동(쓰고 버림) · 장착(앞에 놓고 유지) · 일시적(앞에 놓았다가 버리며 사용) · 상태(효과로 놓이는 상태 카드)
 * 서브 태그 = 방해(정화로 없앨 수 있는 카드, 홍화) · 결속(캐릭터 전용 카드)
 * [종류, ...서브 태그]. 플레이 카드가 아니면 null
 */
export function tagsOf(card) {
  if (!card) return null
  let main = null
  if (card.type === 'action') main = '행동'
  else if (card.type === 'equipment') main = card.equip?.slot === 'temporary' ? '일시적' : '장착'
  else if (card.type === 'bond') main = card.use === 'temporary' ? '일시적' : '장착'
  else if (card.type === 'status') main = card.use === 'hand' ? '행동' : '상태'
  if (!main) return null
  const subs = []
  const hindrance = card.equip?.slot === 'status' || card.use === 'hand' || (card.type === 'status' && card.id !== 'status-stealth')
  if (hindrance) subs.push('방해')
  if (card.type === 'bond') subs.push('결속')
  return [main, ...subs]
}
/** 카드 종류 태그 하나 (행동·장착·일시적·상태) */
export const cardTagOf = (card) => tagsOf(card)?.[0] ?? null
/** EX 분류 */
export const EX_KIND_LABEL = { attack: '공격', status: '상태', defense: '방어', utility: '운영' }

/** 효과 적용 단계 이름 (설계 시안의 단계 코드) */
export const PHASE_LABEL = {
  T1: '차례 시작', T2: '시작 판정', T3: '카드 뽑기', T4: '카드 사용', T5: '손패 정리', T6: '차례 종료',
  U0: '빈 타이밍', U1: '발동 선언', U2: '사용', U3: '대응', U4: '효과 처리', U5: '사용 종료',
  B1: '대상이 됨', B2: '회피', B3: '명중', B4: '공격 끝',
  D1: '피해량 결정', D2: '피해 직전', D3: '생명력 잃음', D4: '회복 타이밍', D5: '전투 불능 판정',
  J: '판정', H: '회복',
}

export const ROLE_LABEL = {
  leader: '보안관 팀',
  guard: '보안관 팀 (숨김)',
  outlaw: '무법자 팀',
  renegade: '단독',
}



export const IMAGE_SOURCE_LABEL = {
  image: '실제 이미지',
  sample: '샘플 이미지',
}

const TARGET_LABEL = {
  player_in_range: '사거리 안 1명',
  player_at_distance: '거리 제한 1명',
  any_player: '아무나 1명',
  chosen_player: '나를 포함한 1명',
  self: '자신',
  all: '모든 플레이어',
}

const SLOT_LABEL = { weapon: '무기', gear: '장비', status: '상태 (감옥·다이너마이트)', temporary: '일시적 (녹색)' }

/** 엔진 효과 데이터를 사람이 읽는 한 줄로 */
export function describeEffect(e) {
  const t = TARGET_LABEL[e.target] ?? e.target
  switch (e.kind) {
    case 'attack':
      return `공격 → ${e.target === 'player_at_distance' ? `거리 ${e.maxDistance} 이내 1명` : t}${e.countsAsShot ? ' (턴당 뱅! 1장 제한에 포함)' : ''}`
    case 'attack_all':
      return `전체 공격 → 다른 모두 (막기: ${e.respondWith === 'dodge' ? '빗나감!' : '뱅!'})`
    case 'dodge':
      return `공격 1회 무효${e.draw ? ` + 카드 ${e.draw}장 뽑기` : ''}`
    case 'heal': {
      const extra = []
      if (e.noEffectAtPlayers) extra.push(`${e.noEffectAtPlayers}명 남으면 무효`)
      if (e.lifesaver) extra.push('치명상 시 즉시 사용 가능')
      return `회복 ${e.amount} → ${t}${extra.length ? ` (${extra.join(', ')})` : ''}`
    }
    case 'draw':
      return `카드 ${e.amount}장 뽑기`
    case 'steal':
      return `카드 1장 가져오기 → ${e.maxDistance != null ? `거리 ${e.maxDistance} 이내 1명` : t}`
    case 'force_discard':
      return `카드 1장 버리게 하기 → ${t}`
    case 'duel':
      return `결투 → ${t}`
    case 'force_discard_all':
      return '카드 1장씩 버리게 하기 → 다른 모두'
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
const outcome = (o) => (o.do === 'damage' ? `생명력 −${o.amount}` : (OUTCOME_LABEL[o.do] ?? o.do))

/** 판정 규칙을 사람이 읽는 줄 목록으로 */
export function describeCheck(c) {
  const pct = Math.round(successChance(c) * 1000) / 10
  const lines = [`${WHEN_LABEL[c.when] ?? c.when} 판정: ${describeDiceMatch(c)} (확률 ${pct}%)`]
  if (c.onMatch?.length) lines.push(`나오면 → ${c.onMatch.map(outcome).join(', ')}`)
  if (c.onMiss?.length) lines.push(`안 나오면 → ${c.onMiss.map(outcome).join(', ')}`)
  return lines
}

/** 카드 종류별 핵심 수치 [라벨, 값] 목록 */
export function statsOf(card) {
  const s = []
  const tag = cardTagOf(card)
  if (tag) s.push(['태그', tag])
  if (card.type === 'character') {
    s.push(['생명력', card.hp])
    if (card.school) s.push(['학교', card.school])
  }
  if (card.type === 'role') s.push(['구분', ROLE_LABEL[card.roleKind] ?? card.roleKind])
  if (card.type === 'bond') {
    if (card.equip?.range != null) s.push(['사거리', card.equip.range])
  }
  if (card.type === 'equipment') {
    const eq = card.equip ?? {}
    s.push(['슬롯', SLOT_LABEL[eq.slot] ?? eq.slot])
    if (eq.range != null) s.push(['사거리', eq.range])
    if (eq.unlimitedAttacks) s.push(['뱅! 제한', '없음'])
    if (eq.distanceToOthers) s.push(['내가 보는 거리', signed(eq.distanceToOthers)])
    if (eq.distanceFromOthers) s.push(['남이 보는 거리', signed(eq.distanceFromOthers)])
  }
  return s
}

const signed = (n) => (n > 0 ? `+${n}` : String(n))
