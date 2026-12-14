import { fixJosa } from './josa.js'
/**
 * 공격 처리 (B1~B4). 공격 하나는 대기열(s.pending)의 attack 항목이다.
 *
 *   { type:'attack', id, source, target, need:'dodge'|'attack'|'none', remaining, label,
 *     bang, beam, amount, stage:'target'|'respond', asked:[], onHit:[], capKey }
 *
 *   bang   : 뱅! 공격 (세리카·페로로 인형·아루 등 "뱅!"에 붙는 효과가 적용됨)
 *   need   : dodge = 빗나감!(엄폐)으로 막음, attack = 뱅!을 버려 막음(무장 강도), none = 막을 수 없음(빔!)
 *   stage  : target = 대상 지정(B1, 세리카·도발 반응과 엄폐 판정 전), respond = 대응 기다림(B2)
 *   onHit  : 명중(B3) 때 덧붙는 효과 이름 (fear, haruna, mark, aru_side)
 *   noDamage: 명중해도 피해를 주지 않음 (마키 EX)
 */
import { damage } from './damage.js'
import { shuffleInPlace } from './rng.js'
import {
  activeWeaponId,
  isShotCard,
  cardLabel,
  cardOf,
  discardCard,
  discardFromPlay,
  drawTo,
  equipActive,
  fail,
  hasCardInPlay,
  isChar,
  isEven,
  isExhausted,
  isStealthed,
  log,
  nameOf,
  nextAlive,
  nextId,
  placeStatus,
  randomHandCard,
  rangeOf,
  readyInPlay,
  rollDice,
  runCheck,
} from './helpers.js'

const COVER_CHECK = { when: 'attacked', dice: 2, match: { allOf: [2, 4, 6] } }
const CONFUSION_CHECK = { dice: 1, match: { allOf: [2, 4, 6] } }

/** 공격 종류 (화면 연출용 로그 표시): 뱅! · 빔! · 기관총 · 그 밖 */
export const atkKind = (item) => (item.bang ? 'bang' : item.beam ? 'beam' : item.volley ? 'volley' : 'other')

export function newAttack(ctx, source, target, opts = {}) {
  const item = {
    type: 'attack',
    id: nextId(ctx),
    source,
    target,
    need: opts.need ?? 'dodge',
    remaining: 1,
    label: opts.label ?? '뱅!',
    bang: !!opts.bang,
    beam: !!opts.beam,
    volley: !!opts.volley,
    amount: opts.amount ?? 1,
    stage: 'target',
    asked: [],
    onHit: opts.onHit ?? [],
    capKey: opts.capKey ?? null,
    cardCopy: opts.cardCopy ?? null,
    neruShot: opts.neruShot ?? null,
    noDamage: !!opts.noDamage,
    noCover: !!opts.noCover,
  }
  // 네루 분노: 피해를 주는 효과의 대상이 되면 +1 (빗나가도)
  if (!item.noDamage) gainFury(ctx, target)
  if (item.beam) {
    item.need = beamNeed(ctx, target)
    item.onHit = [...item.onHit, 'beam_discard']
  }
  return item
}

/**
 * 빔!을 막는 방법. 빔!은 뱅!이 아니라서 뱅!에 대응하는 효과(빗나감!·엄폐·도발·대신 맞기 등)는 쓸 수 없다.
 * 지금은 막을 방법이 없음('none'). 나중에 빔! 전용 회피가 생기면 여기서 need 를 정하고,
 * 그 회피는 item.beam 으로 구분해 뱅!용 대응과 섞이지 않게 한다.
 */
function beamNeed() {
  return 'none'
}

/** 여러 공격을 좌석 순서대로 처리되도록 대기열(스택)에 올린다 */
export function pushInOrder(ctx, items) {
  for (const item of items.filter(Boolean).reverse()) ctx.s.pending.push(item)
}

/** 네루 분노: 피해를 주는 효과(뱅!·결투·무장 강도·기관총·공격형 EX 등)의 대상이 되면 분노 +1 (최대 6). 빗나가도 얻는다 */
export function gainFury(ctx, t) {
  const p = ctx.s.players[t]
  if (!isChar(ctx, t, 'neru') || !p.alive) return
  p.fury = Math.min(6, (p.fury ?? 0) + 1)
  log(ctx, `${nameOf(ctx, t)} 분노 +1 (분노 ${p.fury})`, { t: 'token', player: t })
}

/** 네루 분노 패시브: 뱅!을 쓴 뒤 덱 위 분노 수만큼 보고 뱅! 1장을 가져오고, 나머지는 섞어 되돌린다 */
export function neruFury(ctx, i) {
  const p = ctx.s.players[i]
  const n = Math.min(p.fury ?? 0, ctx.s.deck.length)
  if (!n) return
  const top = ctx.s.deck.splice(-n)
  const pick = [...top].reverse().find((c) => isShotCard(cardOf(ctx.db, c)))
  const rest = top.filter((c) => c !== pick)
  ctx.s.deck.push(...shuffleInPlace(ctx.s, rest))
  if (!pick) {
    log(ctx, `${nameOf(ctx, i)} 분노: 덱 위 ${n}장에 뱅!이 없어 섞어 되돌립니다.`, { t: 'ability', player: i })
    return
  }
  p.hand.push(pick)
  log(ctx, `${nameOf(ctx, i)} 분노: 덱 위 ${n}장에서 뱅! 1장을 가져오고 나머지를 섞어 되돌립니다.`, { t: 'draw', player: i, count: 1 })
}

/** 공포 상태면 뱅!을 쓸 수 없다 */
export function requireNoFear(ctx, i) {
  if (hasCardInPlay(ctx, i, 'status-fear')) fail('공포 상태라 뱅!을 쓸 수 없습니다.')
}


/**
 * 공격 선언(U1). 혼란 상태면 주사위 1개를 굴려 홀수면 공격이 실패한다 (낸 카드와 AP는 돌려받지 않음).
 * 돌려주는 값: 공격을 계속하는지
 */
export function declareAttack(ctx, i) {
  if (!hasCardInPlay(ctx, i, 'status-confusion')) return true
  const ok = runCheck(ctx, i, CONFUSION_CHECK, '혼란')
  if (!ok) log(ctx, `${nameOf(ctx, i)} 혼란: 공격이 실패합니다.`, { t: 'fizzle', player: i })
  return ok
}

/** 대상 플레이어에게 결정을 묻는 대기 항목 */
function ask(ctx, player, kind, prompt, options, extra = {}) {
  ctx.s.pending.push({ type: 'choice', id: nextId(ctx), player, kind, prompt: fixJosa(prompt), options, ...extra })
}

const YES_NO = (yes) => [
  { id: 'yes', label: yes },
  { id: 'no', label: '그냥 둔다' },
]

/** 엄폐 효과가 있는지 (엄폐물 장비, 호시노의 능력. 둘이 겹쳐도 판정은 한 번) */
function coverOf(ctx, t) {
  const p = ctx.s.players[t]
  const barrel = p.inPlay.find((c) => cardOf(ctx.db, c)?.equip?.check?.when === 'attacked' && equipActive(ctx, t, c))
  if (barrel) return { check: cardOf(ctx.db, barrel).equip.check, name: cardOf(ctx.db, barrel).name }
  if (isChar(ctx, t, 'hoshino')) return { check: COVER_CHECK, name: '대책위원장의 방패' }
  return null
}

/**
 * B1 대상 지정 단계 처리. 페로로 인형(도발)에 물어야 하면 물어보는 항목을 올리고 'wait',
 * 엄폐 판정으로 막았으면 'done', 대응 단계로 넘어가면 'respond'.
 */
export function processTargeting(ctx, item) {
  const s = ctx.s
  // 네루 EX: 매번 주사위 1개, 짝수가 아니면 빗나감 (혼란처럼 공격 자체가 빗나감 — 회피 판정보다 먼저). 쏠 때마다 분노 패시브
  if (item.neruShot && !item.rolled) {
    item.rolled = true
    const [v] = rollDice(ctx, item.source, 1, `${item.label} ${item.neruShot}번째`, (d) => (isEven(d[0]) ? '뱅!' : '빗나감'), (d) => isEven(d[0]))
    neruFury(ctx, item.source)
    if (!isEven(v)) {
      log(ctx, `${nameOf(ctx, item.source)} ${item.label}: 빗나갔습니다.`, { t: 'fizzle', player: item.source })
      removePending(ctx, item.id)
      return 'done'
    }
  }
  // 아루 아웃로 스타일: 뱅! 카드만. 무기의 사정거리만큼 주사위 — 6이 1보다 많으면 피해 2, 1이 6보다 많으면 빗나감 (회피 판정보다 먼저)
  if (item.bang && item.cardCopy != null && !item.aruRolled && isChar(ctx, item.source, 'aru') && s.players[item.source].alive) {
    item.aruRolled = true
    const count = (d, v) => d.filter((x) => x === v).length
    const verdict = (d) => (count(d, 6) > count(d, 1) ? 1 : count(d, 1) > count(d, 6) ? -1 : 0)
    const dice = rollDice(ctx, item.source, rangeOf(ctx, item.source), '아웃로 스타일', (d) => ['빗나감', '변화 없음', '피해 2'][verdict(d) + 1], (d) => verdict(d) >= 0)
    const v = verdict(dice)
    if (v > 0) item.amount = Math.max(item.amount, 2)
    if (v < 0) {
      log(ctx, `${nameOf(ctx, item.source)} 아웃로 스타일: ${item.label}이(가) 빗나갔습니다.`, { t: 'fizzle', player: item.source })
      removePending(ctx, item.id)
      bangMissed(ctx, item)
      return 'done'
    }
  }
  if (item.bang && item.need === 'dodge' && !item.asked.includes('taunt')) {
    item.asked.push('taunt')
    const h = s.players.find((p) => p.alive && p.index !== item.target && p.index !== item.source && readyInPlay(ctx, p.index, 'bond-peroro').length)
    if (h) {
      ask(ctx, h.index, 'taunt', `도발: ${nameOf(ctx, item.target)}에게 쓴 ${item.label}의 대상을 나로 바꿀까요?`, YES_NO('대상을 나로'), {
        attackId: item.id,
      })
      return 'wait'
    }
  }

  const t = item.target
  // 카요코의 무서운 얼굴: 카요코에게 뱅!을 쓴 플레이어는 공포
  if (item.bang && !item.kayokoFear && isChar(ctx, t, 'kayoko') && item.source != null && item.source !== t && s.players[item.source].alive) {
    item.kayokoFear = true
    placeStatus(ctx, item.source, 'status-fear', `${nameOf(ctx, t)} 무서운 얼굴`)
  }
  // 표식: 표식이 놓인 플레이어에게 쓴 뱅!은 회피할 수 없고 반드시 명중한다 (보호막·무적으로만 막음)
  if (item.bang && hasCardInPlay(ctx, t, 'status-mark')) {
    item.need = 'none'
    item.marked = true
  }
  // 이오리의 일발필중: 내 뱅!을 막으려는 첫 번째 빗나감!은 무효
  if (item.bang && item.need === 'dodge' && isChar(ctx, item.source, 'iori')) item.remaining = 2

  // B2 엄폐 판정 (뱅! 취급이 아닌 빔!·무장 강도는 제외). 하스미 EX는 엄폐 효과를 무시한다
  if (item.need === 'dodge' && !item.noCover) {
    const cover = coverOf(ctx, t)
    if (cover && runCheck(ctx, t, cover.check, cover.name)) {
      // 조준된 뱅!: 엄폐 효과는 빗나감! 1개로 친다
      if (item.aimed && item.remaining > 1) {
        item.remaining -= 1
        log(ctx, `${nameOf(ctx, t)} ${cover.name}(으)로 빗나감! 1개를 냈습니다. 빗나감!이 ${item.remaining}개 더 필요합니다.`, { t: 'respond', player: t })
      } else {
        log(ctx, `${nameOf(ctx, t)} ${cover.name}(으)로 ${item.label}을(를) 피했습니다.`, { t: 'blocked', player: t })
        removePending(ctx, item.id)
        bangMissed(ctx, item)
        return 'done'
      }
    }
  }
  item.stage = 'respond'
  // 스즈미 긴급 회피: 빗나감!으로 회피할 수 있는 공격이면 손패 2장을 버려 빗나감!을 쓴 것처럼 회피할 수 있다
  if (item.need === 'dodge' && isChar(ctx, t, 'suzumi') && s.players[t].hand.length >= 2 && !item.asked.includes('suzumi')) {
    item.asked.push('suzumi')
    askSuzumi(ctx, t, item, null)
  }
  return 'respond'
}

/** 스즈미 긴급 회피: 버릴 카드를 1장씩 고른다 (first = 이미 고른 첫 장) */
export function askSuzumi(ctx, t, item, first) {
  const hand = ctx.s.players[t].hand.filter((c) => c !== first)
  ask(
    ctx,
    t,
    'suzumi_evade',
    first == null
      ? `긴급 회피: 손패 2장을 버려 ${item.label}을(를) 회피할 수 있습니다. 버릴 첫 번째 카드를 고르세요.`
      : `긴급 회피: 버릴 두 번째 카드를 고르세요 (첫 번째: ${cardLabel(ctx, first)}).`,
    [...hand.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId })), { id: 'no', label: '쓰지 않음' }],
    { attackId: item.id, first },
  )
}

export function removePending(ctx, id) {
  const idx = ctx.s.pending.findIndex((x) => x.id === id)
  if (idx >= 0) ctx.s.pending.splice(idx, 1)
}

/** B3 명중 → 피해. 아루의 능력, 표식, 명중 시 덧붙는 효과까지 */
export function hitAttack(ctx, item) {
  const s = ctx.s
  removePending(ctx, item.id)
  const { source, target } = item
  log(ctx, `${nameOf(ctx, target)} ${item.label} 명중!`, { t: 'hit', player: target, source })
  let amount = item.amount

  // 카요코 패닉 브링어: 이미 공포 상태면 공포를 버리고 피해 +1 (그 뒤 공포를 다시 놓지 않음)
  if (item.onHit.includes('panic')) {
    const fear = s.players[target].inPlay.find((c) => cardOf(ctx.db, c)?.id === 'status-fear')
    if (fear) {
      discardFromPlay(ctx, target, fear)
      amount += 1
      item.panicked = true
      log(ctx, `${nameOf(ctx, source)} ${item.label}: ${nameOf(ctx, target)}의 공포를 없애고 피해 1을 더 줍니다.`, { t: 'ability', player: source, target })
    }
  }

  // 표식: 뱅!에 명중하면 버린다
  if (item.bang) {
    const mark = s.players[target].inPlay.find((c) => cardOf(ctx.db, c)?.id === 'status-mark')
    if (mark) {
      discardFromPlay(ctx, target, mark)
      log(ctx, `${nameOf(ctx, target)} 앞의 표식이 버려집니다.`, { t: 'status_end', player: target, copyId: mark })
    }
  }

  if (!item.noDamage) damage(ctx, target, amount, source, { viaBang: item.bang, capKey: item.capKey })
  // 네루 EX로 쓰러뜨리면 분노를 모두 없앤다 (남은 뱅!은 대상이 없어 사라짐)
  if (item.neruShot && !s.players[target].alive && s.players[source]?.alive && s.players[source].fury) {
    log(ctx, `${nameOf(ctx, source)} 분노 ${s.players[source].fury}을(를) 모두 없앱니다.`, { t: 'token', player: source })
    s.players[source].fury = 0
  }
  if (!s.players[target].alive || s.winner) return

  for (const tag of item.onHit) ON_HIT[tag]?.(ctx, item)
  // 마키의 능력: 뱅! 카드로 쓴 뱅!만 (EX 스킬·기관총·드론 등으로 쓴 뱅!은 아님)
  if (item.bang && item.cardCopy != null && source != null && s.players[source].alive && isChar(ctx, source, 'maki')) makiFlip(ctx, source, target)
}

/** 명중 시 덧붙는 효과 */
const ON_HIT = {
  /** 빔!에 맞은 플레이어는 손패 1장을 무작위로 버린다 */
  beam_discard(ctx, item) {
    const copyId = randomHandCard(ctx, item.target)
    if (!copyId) return
    discardCard(ctx, copyId)
    log(ctx, `${nameOf(ctx, item.target)} 빔!에 맞아 손패의 ${cardLabel(ctx, copyId)}을(를) 버립니다.`, { t: 'discard', player: item.target, copyIds: [copyId] })
  },
  /** 이즈나 따끔따끔의 술!: 명중하면 손패 1장을 무작위로 버리게 한다 */
  sting(ctx, item) {
    const copyId = randomHandCard(ctx, item.target)
    if (!copyId) return
    discardCard(ctx, copyId)
    log(ctx, `${nameOf(ctx, item.target)} 따끔따끔의 술!: 손패의 ${cardLabel(ctx, copyId)}을(를) 버립니다.`, { t: 'discard', player: item.target, copyIds: [copyId] })
  },
  fear(ctx, item) {
    placeStatus(ctx, item.target, 'status-fear', item.source != null ? `${nameOf(ctx, item.source)} ${item.label}` : undefined)
  },
  /** 카요코 패닉 브링어: 공포를 없애고 피해를 더 준 경우가 아니면 공포를 놓는다 */
  panic(ctx, item) {
    if (!item.panicked) ON_HIT.fear(ctx, item)
  },
  haruna(ctx, item) {
    const tp = ctx.s.players[item.target]
    const cards = tp.inPlay.filter((c) => cardOf(ctx.db, c)?.type !== 'bond')
    if (!cards.length) return
    ask(
      ctx,
      item.source,
      'haruna_discard',
      `관통하는 우아함: ${nameOf(ctx, item.target)} 앞에 놓인 카드 1장을 버릴 수 있습니다.`,
      [...cards.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId })), { id: 'no', label: '버리지 않음' }],
      { target: item.target },
    )
  },
  /** 마키 EX: 명중한 플레이어마다 마키의 능력 적용 */
  maki(ctx, item) {
    if (item.source != null && ctx.s.players[item.source].alive) makiFlip(ctx, item.source, item.target)
  },
  /** 마키 EX: 표식 상태 카드 */
  mark(ctx, item) {
    placeStatus(ctx, item.target, 'status-mark', item.source != null ? `${nameOf(ctx, item.source)} ${item.label}` : undefined)
  },
  /** 아루 EX: 대상의 양옆 중 1명(아루 제외)에게 막을 수 없는 피해 1. 둘이면 고른다 */
  aru_side(ctx, item) {
    const s = ctx.s
    const i = item.source
    if (i == null || !s.players[i].alive) return
    const sides = [...new Set([nextAlive(s, item.target), prevAliveOf(s, item.target)])].filter((j) => j !== item.target && j !== i && !isStealthed(ctx, j))
    if (!sides.length) return
    if (sides.length === 1) return aruSide(ctx, i, sides[0])
    ask(
      ctx,
      i,
      'aru_side',
      `하드보일드 샷: ${nameOf(ctx, item.target)}의 양옆 중 피해 1을 줄 플레이어를 고르세요.`,
      sides.map((j) => ({ id: String(j), label: nameOf(ctx, j) })),
    )
  },
}

/** 소진시킬 수 있는 카드: 앞에 놓인 카드 중 상태 카드(감옥·다이너마이트·혼란·공포)를 뺀 것 (결속 카드 포함), 이미 소진된 것 제외 */
export function exhaustableOf(ctx, t) {
  return ctx.s.players[t].inPlay.filter((c) => {
    const card = cardOf(ctx.db, c)
    return card && card.type !== 'status' && card.equip?.slot !== 'status' && !isExhausted(ctx, t, c)
  })
}

/** 마키의 능력: 명중한 플레이어 앞의 카드 1장을 골라 소진시킨다 */
function makiFlip(ctx, i, t) {
  const options = exhaustableOf(ctx, t)
  if (!options.length) return
  ask(
    ctx,
    i,
    'maki_flip',
    `받아라, 페인트볼!: ${nameOf(ctx, t)} 앞의 카드 1장을 소진시킬 수 있습니다.`,
    [...options.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId })), { id: 'no', label: '소진시키지 않음' }],
    { target: t },
  )
}


/** 아루 EX: 고른 플레이어에게 막을 수 없는 피해 1 */
export function aruSide(ctx, i, j) {
  log(ctx, `${nameOf(ctx, i)} 하드보일드 샷: ${nameOf(ctx, j)}에게 피해 1.`, { t: 'ability', player: i, target: j })
  damage(ctx, j, 1, i)
}

function prevAliveOf(s, i) {
  const n = s.players.length
  for (let k = 1; k <= n; k++) {
    const j = (i - k + n * 2) % n
    if (s.players[j].alive) return j
  }
  return i
}

// ── 총기 추가 효과 (차례마다 1번) ──
// 호크아이 저격: 뱅! 1장을 더 버려 피해량 2 / 와인레드 어드마이어 조준: 행동 카드 1장을 더 버려 빗나감! 2개 필요
// 마이 네세시티: 내 뱅! 카드가 빗나가면 그 카드를 손패로 되돌린다
const WEAPON_BOOST = {
  'wpn-sr': {
    kind: 'snipe',
    name: '저격',
    fits: (card) => isShotCard(card),
    prompt: '저격: 뱅! 1장을 더 버려 이 뱅!의 피해량을 2로 만들까요?',
  },
  'wpn-ar': {
    kind: 'aim',
    name: '조준',
    fits: (card) => card?.type === 'action',
    prompt: '조준: 행동 카드 1장을 더 버려 이 뱅!을 피하려면 빗나감!이 2개 필요하게 만들까요?',
  },
}

/** 뱅! 카드를 쓴 직후: 무기에 저격·조준이 있고 버릴 카드가 있으면 쓸지 묻는다 */
export function offerWeaponBoost(ctx, i, attacks) {
  const s = ctx.s
  const boost = WEAPON_BOOST[activeWeaponId(ctx, i)]
  if (!boost || !attacks.length || s.turn.player !== i || s.turn.used?.[boost.kind]) return
  const fit = s.players[i].hand.filter((c) => boost.fits(cardOf(ctx.db, c)))
  if (!fit.length) return
  ask(
    ctx,
    i,
    boost.kind,
    boost.prompt,
    [...fit.map((copyId) => ({ id: copyId, label: `${cardLabel(ctx, copyId)} 버리기`, copyId })), { id: 'no', label: '쓰지 않음' }],
    { attackIds: attacks.map((a) => a.id) },
  )
}

/** 저격·조준 고르기 결과 적용 */
export function applyWeaponBoost(ctx, item, option) {
  const s = ctx.s
  if (option === 'no') return
  const p = s.players[item.player]
  if (!p.hand.includes(option)) return
  const attacks = s.pending.filter((x) => x.type === 'attack' && item.attackIds.includes(x.id))
  if (!attacks.length) return
  p.hand.splice(p.hand.indexOf(option), 1)
  discardCard(ctx, option)
  s.turn.used = { ...(s.turn.used ?? {}), [item.kind]: true }
  for (const a of attacks) {
    if (item.kind === 'snipe') a.amount = 2
    if (item.kind === 'aim') {
      a.remaining += 1
      a.aimed = true
    }
  }
  const what = item.kind === 'snipe' ? '피해량이 2가 됩니다' : '피하려면 빗나감!이 2개 필요합니다'
  log(ctx, `${nameOf(ctx, item.player)} ${item.kind === 'snipe' ? '저격' : '조준'}: ${cardLabel(ctx, option)}을(를) 버려 ${attacks[0].label}의 ${what}.`, {
    t: 'ability',
    player: item.player,
    copyIds: [option],
  })
}

/**
 * 공격이 빗나갔을 때.
 *   마이 네세시티: 빗나간 뱅! 카드를 손패로 되돌린다
 */
export function bangMissed(ctx, item) {
  const s = ctx.s
  const i = item.source
  if (!item.cardCopy || i == null || !s.players[i]?.alive) return
  if (activeWeaponId(ctx, i) !== 'wpn-sg' || s.turn.player !== i || s.turn.used?.recover) return
  const idx = s.discard.lastIndexOf(item.cardCopy)
  if (idx < 0) return
  s.discard.splice(idx, 1)
  s.players[i].hand.push(item.cardCopy)
  s.turn.used = { ...(s.turn.used ?? {}), recover: true }
  log(ctx, `${nameOf(ctx, i)} 마이 네세시티: 빗나간 ${cardLabel(ctx, item.cardCopy)}을(를) 손패로 되돌립니다.`, {
    t: 'draw',
    player: i,
    count: 1,
  })
}
