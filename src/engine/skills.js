/**
 * 캐릭터 EX 스킬과 직접 쓰는 능력.
 * (늘 적용되는 능력·반응 능력은 쓰이는 곳에 있다: 거리·사거리 helpers, 공격 attack.js, 피해 damage.js, 뽑기 turn.js)
 *
 * EX 스킬 = { type: 'EX', player, target?, targetCard?, mode? }
 *   AP를 내고 카드를 소진한다. 게임은 소진 상태로 시작하고, 내 차례가 끝나면 준비 상태로 돌아온다 (한 바퀴에 1번).
 *   timing: turn = 내 메인 페이즈, free = 내 메인 페이즈 또는 내가 대응할 때, reaction = 정해진 때에만 (세리카·아스나)
 * 능력 = { type: 'ABILITY', player, cards?, targetCard? } — 노노미·아즈사·나츠처럼 직접 쓰는 능력
 */
import { aruSplash, declareAttack, newAttack, payKayokoCost, pushInOrder, requireKayokoCost, requireNoFear } from './attack.js'
import { damage, heal } from './damage.js'
import { equipWeapon, requireAp, requireInRange, requireTarget } from './effects/index.js'
import {
  cardLabel,
  cardsLabel,
  cardOf,
  charIdOf,
  discardCard,
  discardFromPlay,
  drawCard,
  drawTo,
  fail,
  hasCardInPlay,
  isEven,
  isShotCard,
  log,
  nameOf,
  nextId,
  othersInOrder,
  placeStatus,
  removeFromHand,
  rollDice,
  skillCardOf,
  takeFromPile,
} from './helpers.js'
import { ioriOptions } from './pending.js'

const short = (ctx, i) => charIdOf(ctx, i)?.replace(/^char-/, '')

/** 결속 더미에 그 카드가 남아 있는지 */
const inPile = (ctx, cardId) => ctx.s.bondPile.some((c) => cardOf(ctx.db, c)?.id === cardId)

/** 뱅!을 쓰는 EX 스킬 공통: 사정거리 안 1명 */
function bangEx(label, onHit = []) {
  return {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      requireNoFear(ctx, i)
      const t = requireInRange(ctx, i, action)
      requireKayokoCost(ctx, i, t)
    },
    resolve(ctx, i, action) {
      payKayokoCost(ctx, i, action.target)
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label, onHit }))
    },
  }
}

export const EX = {
  shiroko: {
    timing: 'turn',
    target: 'none',
    validate(ctx, i) {
      const n = ctx.s.players[i].inPlay.filter((c) => cardOf(ctx.db, c)?.id === 'bond-drone-attack').length
      if (n >= 2) fail('공격 드론은 최대 2장까지 놓을 수 있습니다.')
      if (!inPile(ctx, 'bond-drone-attack')) fail('결속 더미에 공격 드론이 없습니다.')
    },
    resolve(ctx, i) {
      const copyId = takeFromPile(ctx, 'bond-drone-attack')
      ctx.s.players[i].inPlay.push(copyId)
      ctx.s.placed = { ...(ctx.s.placed ?? {}), [copyId]: ctx.s.turn.number }
      log(ctx, `${nameOf(ctx, i)} 앞에 공격 드론을 놓습니다.`, { t: 'place', player: i, target: i, copyId })
    },
  },

  nonomi: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      if (!declareAttack(ctx, i)) return
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '벌을 줄 시간이에요~♣' })))
    },
  },

  hoshino: {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      const t = requireInRange(ctx, i, action)
      if (hasCardInPlay(ctx, t, 'status-confusion')) fail('그 플레이어는 이미 혼란 상태입니다.')
      if (!inPile(ctx, 'status-confusion')) fail('남은 혼란 상태 카드가 없습니다.')
    },
    resolve(ctx, i, action) {
      placeStatus(ctx, action.target, 'status-confusion')
    },
  },

  aru: {
    ...bangEx('하드보일드 샷'),
    resolve(ctx, i, action) {
      payKayokoCost(ctx, i, action.target)
      if (!declareAttack(ctx, i)) return
      ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '하드보일드 샷' }))
      aruSplash(ctx, i, action.target)
    },
  },

  kayoko: bangEx('패닉 샷', ['fear']),

  hina: {
    timing: 'turn',
    target: 'none',
    variant: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-destroyer') ? 1 : 0),
    validate(ctx, i) {
      if (this.variant(ctx, i) === 0 && !inPile(ctx, 'bond-destroyer')) fail('결속 더미에 종막: 디스트로이어가 없습니다.')
    },
    resolve(ctx, i) {
      const s = ctx.s
      const p = s.players[i]
      if (this.variant(ctx, i) === 0) {
        const copyId = takeFromPile(ctx, 'bond-destroyer')
        const old = equipWeapon(ctx, i, copyId)
        log(ctx, `${nameOf(ctx, i)} 종막: 디스트로이어를 장착합니다${old ? ` (${cardOf(ctx.db, old).name} 버림)` : ''}.`, { t: 'equip', player: i, copyId })
        return
      }
      const hand = p.hand
      p.hand = []
      for (const c of hand) discardCard(ctx, c)
      const n = drawTo(ctx, i, 4)
      s.turn.mustEnd = true
      log(ctx, `${nameOf(ctx, i)} 재장전: 손패 ${hand.length}장${hand.length ? `(${cardsLabel(ctx, hand)})` : ''}을 버리고 ${n}장을 뽑습니다. 차례를 끝내야 합니다.`, { t: 'draw', player: i, count: n })
    },
  },

  iori: {
    timing: 'turn',
    target: 'none',
    validate(ctx, i) {
      requireNoFear(ctx, i)
      if (!ioriOptions(ctx, i, []).length) fail('사정거리 안에 다른 플레이어가 없습니다.')
    },
    resolve(ctx, i) {
      if (!declareAttack(ctx, i)) return
      const dice = rollDice(ctx, i, 3, '일망타진', (d) => `뱅! ${d.filter(isEven).length}번`)
      const k = dice.filter(isEven).length
      if (!k) return
      ctx.s.pending.push({
        type: 'choice',
        id: nextId(ctx),
        player: i,
        kind: 'iori_target',
        prompt: '일망타진: 뱅!을 쓸 대상을 고르세요.',
        remaining: k,
        chosen: [],
        options: ioriOptions(ctx, i, []),
      })
    },
  },

  haruna: bangEx('관통하는 우아함', ['haruna']),

  yuuka: {
    timing: 'free',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const s = ctx.s
      const shown = []
      for (let k = 0; k < 3; k++) {
        const c = drawCard(ctx)
        if (c) shown.push(c)
      }
      const n = shown.filter((c) => !isShotCard(cardOf(ctx.db, c))).length
      s.discard.push(...shown)
      log(ctx, `${nameOf(ctx, i)} Q.E.D: ${shown.map((c) => cardLabel(ctx, c)).join(', ')} 공개 → 보호막 +${n}`, { t: 'reveal', player: i, revealed: shown })
      if (n) {
        const p = s.players[i]
        p.shield = { amount: (p.shield?.amount ?? 0) + n, turn: s.turn.number }
      }
    },
  },

  neru: {
    timing: 'turn',
    target: 'inRange',
    cost: (ctx, i, base) => Math.max(0, base - (ctx.s.players[i].fury ?? 0)),
    validate(ctx, i, action) {
      requireNoFear(ctx, i)
      const t = requireInRange(ctx, i, action)
      requireKayokoCost(ctx, i, t)
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      const p = s.players[i]
      if (p.fury) log(ctx, `${nameOf(ctx, i)} 분노 ${p.fury}를 모두 없앱니다.`, { t: 'token', player: i })
      p.fury = 0
      payKayokoCost(ctx, i, action.target)
      if (!declareAttack(ctx, i)) return
      let count = 1
      while (count < 3) {
        const [v] = rollDice(ctx, i, 1, '뭐야? 죽고 싶냐?', (d) => (isEven(d[0]) ? '한 번 더!' : '끝'))
        if (!isEven(v)) break
        count++
      }
      const capKey = `neru-${s.turn.number}-${action.target}`
      pushInOrder(
        ctx,
        Array.from({ length: count }, () => newAttack(ctx, i, action.target, { bang: true, label: '뭐야? 죽고 싶냐?', capKey })),
      )
    },
  },

  asuna: { timing: 'reaction' },
  serika: { timing: 'reaction' },

  maki: bangEx('페인트볼 마킹', ['mark']),

  arisu: {
    timing: 'turn',
    variant: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-supernova') ? 1 : 0),
    targetOf(ctx, i) {
      return this.variant(ctx, i) === 1 ? 'inRange' : 'none'
    },
    validate(ctx, i, action) {
      if (this.variant(ctx, i) === 0) {
        if (!inPile(ctx, 'bond-supernova')) fail('결속 더미에 빛의 검: 슈퍼노바가 없습니다.')
        return
      }
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      if (this.variant(ctx, i) === 0) {
        const copyId = takeFromPile(ctx, 'bond-supernova')
        const old = equipWeapon(ctx, i, copyId)
        log(ctx, `${nameOf(ctx, i)} 빛의 검: 슈퍼노바를 장착합니다${old ? ` (${cardOf(ctx.db, old).name} 버림)` : ''}.`, { t: 'equip', player: i, copyId })
        return
      }
      if (!declareAttack(ctx, i)) return
      const dice = rollDice(ctx, i, 3, '빛이여!', (d) => `빔! ${d.filter(isEven).length}번`)
      const k = dice.filter(isEven).length
      const capKey = `arisu-${s.turn.number}-${action.target}`
      pushInOrder(
        ctx,
        Array.from({ length: k }, () => newAttack(ctx, i, action.target, { beam: true, label: '빔!', capKey })),
      )
    },
  },

  mika: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const t = action.target
      const n = Math.max(1, ctx.s.players[t].hp)
      const dice = rollDice(ctx, t, Math.min(n, 6), '키리에 엘레이손', (d) => (d.includes(6) ? '생명력 2를 잃음' : '생명력 1을 잃음'))
      damage(ctx, t, dice.includes(6) ? 2 : 1, i)
    },
  },

  hifumi: {
    timing: 'turn',
    target: 'none',
    validate(ctx) {
      if (!inPile(ctx, 'bond-peroro')) fail('결속 더미에 페로로 인형이 없습니다.')
    },
    resolve(ctx, i) {
      let n = 0
      for (let k = 0; k < 2; k++) {
        const copyId = takeFromPile(ctx, 'bond-peroro')
        if (!copyId) break
        ctx.s.players[i].inPlay.push(copyId)
        n++
      }
      log(ctx, `${nameOf(ctx, i)} 앞에 페로로 인형 ${n}장을 놓습니다.`, { t: 'place', player: i, target: i })
    },
  },

  azusa: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      ctx.s.nullify = { by: i, turn: ctx.s.turn.number }
      log(ctx, `${nameOf(ctx, i)} 모든 것은 헛되도다: 다음 차례가 시작할 때까지 모든 장착 카드를 없는 것처럼 처리합니다.`, { t: 'ability', player: i })
    },
  },

  kazusa: {
    ...bangEx('스위트・파이어'),
    resolve(ctx, i, action) {
      payKayokoCost(ctx, i, action.target)
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '스위트・파이어' }))
      if (ctx.s.turn.healed) {
        const n = drawTo(ctx, i, 1)
        if (n) log(ctx, `${nameOf(ctx, i)} 이번 차례에 회복해서 카드 1장을 뽑습니다.`, { t: 'draw', player: i, count: n })
      }
    },
  },

  natsu: {
    timing: 'free',
    target: 'anyOrSelf',
    modes: ['heal', 'dispel'],
    validate(ctx, i, action) {
      const t = requireTarget(ctx, i, action, { allowSelf: true })
      const tp = ctx.s.players[t]
      if (action.mode === 'dispel') {
        if (!statusCardsOf(ctx, t).length) fail('그 플레이어 앞에 상태 카드가 없습니다.')
        if (action.targetCard != null && !statusCardsOf(ctx, t).includes(action.targetCard)) fail('없앨 수 없는 카드입니다.')
      } else if (tp.hp >= tp.maxHp) fail('그 플레이어는 생명력이 가득 찼습니다.')
    },
    resolve(ctx, i, action) {
      const t = action.target
      if (action.mode === 'dispel') {
        const copyId = action.targetCard ?? statusCardsOf(ctx, t)[0]
        log(ctx, `${nameOf(ctx, t)} 정화: ${cardLabel(ctx, copyId)}을(를) 없앱니다.`, { t: 'dispel', player: t, copyId })
        discardFromPlay(ctx, t, copyId)
      } else heal(ctx, t, 1)
    },
  },

  // 약탈의 시간: 손패를 원하는 만큼 버리고 그만큼 뽑는다 (action.cards, 0장도 됨).
  // 그 뒤 이번 차례 뱅! 1장 더, 손패가 없어지면 바로 1장 (rushCheck)
  wakamo: {
    timing: 'turn',
    target: 'none',
    pickHand: true,
    validate(ctx, i, action) {
      if (ctx.s.turn.used?.wakamoRush) fail('이번 차례에 이미 썼습니다.')
      const cards = action.cards ?? []
      const p = ctx.s.players[i]
      if (!Array.isArray(cards) || new Set(cards).size !== cards.length) fail('같은 카드를 두 번 고를 수 없습니다.')
      if (!cards.every((c) => p.hand.includes(c))) fail('손패에 없는 카드입니다.')
    },
    resolve(ctx, i, action) {
      const cards = action.cards ?? []
      if (cards.length) {
        const p = ctx.s.players[i]
        for (const c of cards) {
          removeFromHand(p, c)
          discardCard(ctx, c)
        }
        const n = drawTo(ctx, i, cards.length)
        log(ctx, `${nameOf(ctx, i)} 약탈의 시간: 손패 ${cards.length}장을 버리고 (${cardsLabel(ctx, cards)}) 카드 ${n}장을 뽑습니다.`, { t: 'discard', player: i, copyIds: cards })
      }
      ctx.s.turn.used = { ...(ctx.s.turn.used ?? {}), wakamoRush: true }
      log(ctx, `${nameOf(ctx, i)} 약탈의 시간: 이번 차례 동안 뱅!을 1장 더 쓸 수 있습니다.`, { t: 'ability', player: i })
      rushCheck(ctx)
    },
  },
}

/** 약탈의 시간 중 와카모의 손패가 없으면 1장 뽑는다 (행동마다 확인) */
export function rushCheck(ctx) {
  const s = ctx.s
  const i = s.turn?.player
  if (i == null || !s.turn.used?.wakamoRush || s.winner) return
  const p = s.players[i]
  if (!p.alive || p.hand.length) return
  log(ctx, `${nameOf(ctx, i)} 약탈의 시간: 손패가 없어 카드 1장을 뽑습니다.`, { t: 'ability', player: i })
  drawTo(ctx, i, 1)
}

/** 정화로 없앨 수 있는 카드: 상태 카드(혼란·공포)와 감옥·다이너마이트 */
export function statusCardsOf(ctx, t) {
  return ctx.s.players[t].inPlay.filter((c) => {
    const card = cardOf(ctx.db, c)
    return card?.type === 'status' || card?.equip?.slot === 'status'
  })
}

/** 지금 쓸 EX 스킬 블록 (히나·아리스는 전용 무기를 장착하면 뒷면 효과) */
export function exInfoOf(ctx, i) {
  const def = EX[short(ctx, i)]
  const skill = skillCardOf(ctx.db, charIdOf(ctx, i))
  if (!def || !skill?.ex?.length) return null
  const idx = def.variant ? def.variant(ctx, i) : 0
  const block = skill.ex[Math.min(idx, skill.ex.length - 1)]
  const target = def.targetOf ? def.targetOf(ctx, i) : def.target
  const cost = def.cost ? def.cost(ctx, i, block.ap) : block.ap
  return { def, block, target, cost, timing: def.timing, pickHand: !!def.pickHand }
}

export function useEx(ctx, i, action) {
  const info = exInfoOf(ctx, i)
  if (!info) fail('이 캐릭터는 쓸 수 있는 EX 스킬이 없습니다.')
  if (info.timing === 'reaction') fail(`「${info.block.name}」은(는) 정해진 때에 반응으로만 씁니다.`)
  const p = ctx.s.players[i]
  if (!p.exReady) fail('EX 스킬이 소진되어 있습니다. 내 차례가 끝나면 준비됩니다.')
  if (info.target === 'none' && action.target != null) fail(`「${info.block.name}」은(는) 대상을 고르지 않습니다.`)
  info.def.validate(ctx, i, action)
  requireAp(ctx, i, info.cost)
  p.ap -= info.cost
  p.exReady = false
  const target = Number.isInteger(action.target) && info.target !== 'none' ? ` → ${nameOf(ctx, action.target)}` : ''
  log(ctx, `${nameOf(ctx, i)} EX 스킬 「${info.block.name}」${target} (AP ${info.cost})`, { t: 'ex', player: i, target: action.target })
  info.def.resolve(ctx, i, action)
}

// ── 직접 쓰는 능력 ──
function takeCards(ctx, i, cards, n) {
  const p = ctx.s.players[i]
  if (!Array.isArray(cards) || cards.length !== n || new Set(cards).size !== n) fail(`손패에서 카드 ${n}장을 고르세요.`)
  if (!cards.every((c) => p.hand.includes(c))) fail('손패에 없는 카드입니다.')
}


export const ABILITIES = {
  nonomi: {
    timing: 'turn',
    name: '리틀 머신건',
    cost: () => 0,
    validate(ctx, i, action) {
      if (ctx.s.turn.used?.nonomi) fail('리틀 머신건은 차례마다 1번만 쓸 수 있습니다.')
      takeCards(ctx, i, action.cards, 2)
    },
    resolve(ctx, i, action) {
      const p = ctx.s.players[i]
      ctx.s.turn.used = { ...(ctx.s.turn.used ?? {}), nonomi: true }
      for (const c of action.cards) {
        removeFromHand(p, c)
        discardCard(ctx, c)
      }
      log(ctx, `${nameOf(ctx, i)} 리틀 머신건: 카드 2장(${cardsLabel(ctx, action.cards)})을 버리고 모두에게 뱅!`, { t: 'ability', player: i, copyIds: action.cards })
      if (!declareAttack(ctx, i)) return
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '리틀 머신건' })))
    },
  },
  azusa: {
    timing: 'turn',
    name: '야전 정비',
    cost: () => 0,
    validate(ctx, i, action) {
      if (ctx.s.turn.used?.azusa) fail('야전 정비는 차례마다 1번만 쓸 수 있습니다.')
      if (!ctx.s.players[i].inPlay.includes(action.targetCard)) fail('내 앞에 놓인 카드 1장을 고르세요.')
    },
    resolve(ctx, i, action) {
      ctx.s.turn.used = { ...(ctx.s.turn.used ?? {}), azusa: true }
      log(ctx, `${nameOf(ctx, i)} 야전 정비: ${cardLabel(ctx, action.targetCard)}을(를) 버리고 카드 2장을 뽑습니다.`, { t: 'ability', player: i })
      discardFromPlay(ctx, i, action.targetCard)
      drawTo(ctx, i, 2)
    },
  },
  natsu: {
    timing: 'free',
    name: '디저트 타임',
    cost: () => 0,
    validate(ctx, i, action) {
      takeCards(ctx, i, action.cards, 2)
      const p = ctx.s.players[i]
      if (p.hp >= p.maxHp) fail('생명력이 이미 가득 찼습니다.')
    },
    resolve(ctx, i, action) {
      const p = ctx.s.players[i]
      for (const c of action.cards) {
        removeFromHand(p, c)
        discardCard(ctx, c)
      }
      log(ctx, `${nameOf(ctx, i)} 디저트 타임: 카드 2장(${cardsLabel(ctx, action.cards)})을 버리고 회복합니다.`, { t: 'ability', player: i, copyIds: action.cards })
      heal(ctx, i, 1)
    },
  },
}

export const abilityOf = (ctx, i) => ABILITIES[short(ctx, i)] ?? null

export function useAbility(ctx, i, action) {
  const a = abilityOf(ctx, i)
  if (!a) fail('직접 쓸 수 있는 능력이 없습니다.')
  a.validate(ctx, i, action)
  a.resolve(ctx, i, action)
}
