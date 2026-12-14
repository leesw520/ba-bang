/**
 * 피해(D1~D5)·회복(H)·전투 불능·승리 판정
 *   D1 피해량 → D2 막기(무적·보호막·최대치) → D3 생명력 잃음(반응) → D4 회복 타이밍(맥주) → D5 전투 불능
 */
import {
  alivePlayers,
  apMax,
  becomeStealthed,
  isEven,
  rollDice,
  cardOf,
  cardLabel,
  discardCard,
  discardFromPlay,
  drawTo,
  gainAp,
  hasCardInPlay,
  isChar,
  isLifesaverCard,
  log,
  nameOf,
  nextId,
  removeFromHand,
  takeFromPile,
  cardsLabel,
} from './helpers.js'

/**
 * i 에게 피해 amount. source = 피해를 준 플레이어 (없으면 null, 예: 다이너마이트)
 * opts.viaBang : 뱅!으로 생긴 피해
 * opts.capKey  : 이 키로 묶인 피해는 차례마다 최대 2 (네루·아리스 EX 스킬)
 * 돌려주는 값: 실제로 잃은 생명력
 */
export function damage(ctx, i, amount, source, opts = {}) {
  const s = ctx.s
  const p = s.players[i]
  if (!p.alive || s.winner || amount <= 0) return 0

  // D2 막기 (selfCost: 대가로 생명력을 잃는 것은 막지 않음)
  if (opts.selfCost) {
    // 막기 단계를 건너뛴다
  } else if (p.invincible === s.turn?.number || p.exInvincible) {
    log(ctx, `${nameOf(ctx, i)} 무적이라 생명력을 잃지 않습니다.`, { t: 'blocked', player: i })
    return 0
  }
  if (opts.capKey && !opts.selfCost) {
    s.turn.caps ??= {}
    const used = s.turn.caps[opts.capKey] ?? 0
    const allowed = Math.max(0, 2 - used)
    if (allowed <= 0) {
      log(ctx, `${nameOf(ctx, i)} 이 EX 스킬로 잃는 생명력은 최대 2라 더 잃지 않습니다.`, { t: 'blocked', player: i })
      return 0
    }
    amount = Math.min(amount, allowed)
    s.turn.caps[opts.capKey] = used + amount
  }
  if (p.shield?.amount > 0 && !opts.selfCost) {
    const absorbed = Math.min(p.shield.amount, amount)
    p.shield.amount -= absorbed
    amount -= absorbed
    log(ctx, `${nameOf(ctx, i)} 보호막 ${absorbed}이(가) 대신 사라집니다 (남은 보호막 ${p.shield.amount}).`, { t: 'shield', player: i })
    if (p.shield.amount <= 0) p.shield = null
    if (amount <= 0) return 0
  }

  // D3 생명력 잃음
  p.hp -= amount
  log(ctx, `${nameOf(ctx, i)} 생명력 −${amount} (남은 생명력 ${Math.max(p.hp, 0)}/${p.maxHp})`, { t: 'damage', player: i, amount, source, ...(opts.cause ? { cause: opts.cause } : {}) })
  // 생명력을 1 잃을 때마다 AP +1
  const apBefore = p.ap ?? 0
  gainAp(ctx, i, amount)
  if (p.ap > apBefore) log(ctx, `${nameOf(ctx, i)} AP +${p.ap - apBefore} (AP ${p.ap}/${apMax(ctx)})`, { t: 'refresh', player: i })
  afterLifeLoss(ctx, i, amount, source, opts)

  if (p.hp > 0) return amount

  // D4 나츠 디저트 타임: 카드 2장을 버리고 생명력 1 회복 (회복해도 0 이하면 쓰지 않음 = 쓰러짐)
  if (isChar(ctx, i, 'natsu') && p.hp + 1 > 0 && p.hand.length >= 2) {
    const keep = (c) => (isLifesaverCard(cardOf(ctx.db, c)) ? 1 : 0)
    const cards = [...p.hand].sort((x, y) => keep(x) - keep(y)).slice(0, 2)
    for (const c of cards) {
      removeFromHand(p, c)
      discardCard(ctx, c)
    }
    log(ctx, `${nameOf(ctx, i)} 디저트 타임: ${cardsLabel(ctx, cards)}을(를) 버리고 생명력 1을 회복합니다.`, { t: 'ability', player: i, copyIds: cards })
    heal(ctx, i, 1)
    return amount
  }

  // D4 회복 타이밍: 손패의 회복으로 버틴다 (AP 0, 살아 있는 인원 3명 이상일 때)
  const need = 1 - p.hp
  const savers = p.hand.filter((copyId) => isLifesaverCard(cardOf(ctx.db, copyId)))
  if (alivePlayers(s).length > 2 && savers.length >= need) {
    for (const copyId of savers.slice(0, need)) {
      removeFromHand(p, copyId)
      discardCard(ctx, copyId)
    }
    p.hp += need
    log(ctx, `${nameOf(ctx, i)} 손패의 ${cardsLabel(ctx, savers.slice(0, need))}을(를) 버리고 버팁니다 (생명력 ${p.hp})`, { t: 'lifesaver', player: i })
    sugarHigh(ctx, i)
    return amount
  }
  // D5 준코 배고플 땐 말 걸지 마!: 주사위 2개 — 짝수가 하나라도 나오면 전투 불능이 되지 않고 생명력 1로 남는다
  if (isChar(ctx, i, 'junko')) {
    const save = (d) => d.some(isEven)
    const dice = rollDice(ctx, i, 2, '배고플 땐 말 걸지 마!', (d) => (save(d) ? '생명력 1로 남음' : '전투 불능'), save)
    if (save(dice) && p.alive && !s.winner) {
      p.hp = 1
      log(ctx, `${nameOf(ctx, i)} 배고플 땐 말 걸지 마!: 생명력 1로 남습니다.`, { t: 'ability', player: i })
      return amount
    }
    if (s.winner || !p.alive) return amount
  }
  // D5 전투 불능
  eliminate(ctx, i, source)
  return amount
}

/** D3 반응: 미카 무적, 나츠 드로우 (생명력을 1 잃을 때마다 1장) */
function afterLifeLoss(ctx, i, amount, source, opts) {
  const s = ctx.s
  const p = s.players[i]
  if (isChar(ctx, i, 'mika') && p.hp > 0) {
    p.invincible = s.turn.number
    log(ctx, `${nameOf(ctx, i)} 베네딕티오: 이번 차례가 끝날 때까지 무적입니다.`, { t: 'ability', player: i })
  }
  // 하루카 으아아아아아-?!: 피해를 받으면 은신 상태가 된다
  if (isChar(ctx, i, 'haruka') && p.hp > 0) becomeStealthed(ctx, i, `${nameOf(ctx, i)} 으아아아아아-?!`)
  if (isChar(ctx, i, 'natsu')) {
    const n = drawTo(ctx, i, amount)
    if (n) log(ctx, `${nameOf(ctx, i)} 디저트 타임: 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
  }
}

/** 와카모 EX 홍화점복: 그 플레이어의 손패에 홍화 카드를 넣는다 (장수 제한 없음 — 홍화 더미에서 가져와 다시 씀) */
export function giveHongwha(ctx, t) {
  const tp = ctx.s.players[t]
  if (!tp.alive) return false
  const copyId = takeFromPile(ctx, 'status-hongwha')
  if (!copyId) return false
  tp.hand.push(copyId)
  ctx.s.hongwhaAt = { ...(ctx.s.hongwhaAt ?? {}), [copyId]: t }
  return true
}

/** 카즈사 슈거・하이: 생명력을 회복하면 AP +1 */
function sugarHigh(ctx, i) {
  if (!isChar(ctx, i, 'kazusa')) return
  const p = ctx.s.players[i]
  const before = p.ap ?? 0
  gainAp(ctx, i, 1)
  if (p.ap > before) log(ctx, `${nameOf(ctx, i)} 슈거・하이: AP +1 (AP ${p.ap}/${apMax(ctx)})`, { t: 'ability', player: i })
}

/** 회복. 하루나는 최대 생명력을 넘어서 회복할 수 있다. 돌려주는 값: 실제로 회복한 양 */
export function heal(ctx, t, amount) {
  const p = ctx.s.players[t]
  if (!p.alive) return 0
  const cap = isChar(ctx, t, 'haruna') ? Infinity : p.maxHp
  const before = p.hp
  p.hp = Math.min(cap, p.hp + amount)
  const got = p.hp - before
  if (got > 0) {
    log(ctx, `${nameOf(ctx, t)} 생명력 +${got} (${p.hp}/${p.maxHp})`, { t: 'heal', player: t })
    if (ctx.s.turn?.player === t) ctx.s.turn.healed = true
    sugarHigh(ctx, t)
  }
  return got
}

export const ROLE_NAME = { leader: '보안관', guard: '부관', outlaw: '무법자', renegade: '배신자' }

export function eliminate(ctx, i, killer) {
  const s = ctx.s
  const p = s.players[i]
  p.alive = false
  p.hp = 0
  p.roleRevealed = true
  const hand = p.hand
  const inPlay = [...p.inPlay, ...(p.stash ?? []).map((x) => x.copyId)]
  p.hand = []
  p.inPlay = []
  p.stash = []
  p.timed = []
  p.flipped = []
  p.shield = null
  for (const copyId of [...hand, ...inPlay]) discardCard(ctx, copyId)
  const lost = [...hand, ...inPlay]
  log(ctx, `${nameOf(ctx, i)} 전투 불능! 정체는 ${ROLE_NAME[p.role]}였습니다.${lost.length ? ` 가진 카드를 모두 버립니다 (${cardsLabel(ctx, lost)}).` : ''}`, { t: 'eliminated', player: i, killer })

  if (killer != null && killer !== i && s.players[killer].alive) {
    if (p.role === 'outlaw') {
      const n = drawTo(ctx, killer, 3)
      log(ctx, `${nameOf(ctx, killer)} 무법자를 쓰러뜨린 보상으로 카드 ${n}장을 뽑습니다.`, { t: 'reward', player: killer })
    }
    if (p.role === 'guard' && s.players[killer].role === 'leader') {
      const k = s.players[killer]
      const all = [...k.hand, ...k.inPlay, ...(k.stash ?? []).map((x) => x.copyId)]
      k.hand = []
      k.inPlay = []
      k.stash = []
      k.timed = []
      k.flipped = []
      for (const copyId of all) discardCard(ctx, copyId)
      log(ctx, `${nameOf(ctx, killer)} 부관을 쓰러뜨린 벌로 모든 카드를 버립니다${all.length ? ` (${cardsLabel(ctx, all)})` : ''}.`, { t: 'penalty', player: killer })
    }
  }
  checkWin(ctx)
}

const TEAM = {
  twins: { roles: [], label: '게임개발부(미도리·모모이)' },
  leader: { roles: ['leader', 'guard'], label: '보안관 팀(보안관·부관)' },
  outlaw: { roles: ['outlaw'], label: '무법자' },
  renegade: { roles: ['renegade'], label: '배신자' },
}

export function checkWin(ctx) {
  const s = ctx.s
  if (s.winner) return
  const living = alivePlayers(s)
  // 미도리·모모이 특수 승리: 남은 플레이어가 둘뿐이면 게임에서 승리한다
  const twin = (p, short) => ctx.db.cardsById.get(ctx.db.copiesById.get(p.character)?.card)?.id === `char-${short}`
  if (living.length === 2 && living.some((p) => twin(p, 'midori')) && living.some((p) => twin(p, 'momoi'))) {
    s.winner = { team: 'twins', players: living.map((p) => p.index) }
    s.pending = []
    if (s.turn) s.turn.phase = 'over'
    for (const p of s.players) p.roleRevealed = true
    log(ctx, `게임 종료 — ${TEAM.twins.label} 특수 승리!`, { t: 'game_over', team: 'twins' })
    return
  }
  let team = null
  if (!living.some((p) => p.role === 'leader')) {
    team = living.length === 1 && living[0].role === 'renegade' ? 'renegade' : 'outlaw'
  } else if (!living.some((p) => p.role === 'outlaw' || p.role === 'renegade')) {
    team = 'leader'
  }
  if (!team) return

  s.winner = { team, players: s.players.filter((p) => TEAM[team].roles.includes(p.role)).map((p) => p.index) }
  s.pending = []
  if (s.turn) s.turn.phase = 'over'
  for (const p of s.players) p.roleRevealed = true
  log(ctx, `게임 종료 — ${TEAM[team].label} 승리!`, { t: 'game_over', team })
}
