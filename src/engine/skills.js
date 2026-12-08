/**
 * 캐릭터 EX 스킬과 직접 쓰는 능력.
 * (늘 적용되는 능력·반응 능력은 쓰이는 곳에 있다: 거리·사거리 helpers, 공격 attack.js, 피해 damage.js, 뽑기 turn.js)
 *
 * EX 스킬 = { type: 'EX', player, target?, targetCard?, mode? }
 *   AP를 내고 카드를 소진한다. 게임은 소진 상태로 시작하고, 내 차례가 끝나면 준비 상태로 돌아온다 (한 바퀴에 1번).
 *   timing: turn = 내 메인 페이즈, free = 내 메인 페이즈 또는 내가 대응할 때, reaction = 정해진 때에만 (세리카·아스나)
 * 능력 = { type: 'ABILITY', player, cards?, targetCard? } — 노노미·아즈사·나츠처럼 직접 쓰는 능력
 */
import { aruSplash, declareAttack, newAttack, pushInOrder } from './attack.js'
import { damage, heal, placeHongwha } from './damage.js'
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
  inRange,
  isChar,
  isEven,
  isShotCard,
  log,
  nameOf,
  nextId,
  othersInOrder,
  placeStatus,
  readyInPlay,
  removeFromHand,
  rollDice,
  skillCardOf,
  takeFromPile,
} from './helpers.js'
import { askHoshinoSecond, hoshinoStrike, ioriOptions } from './pending.js'

const short = (ctx, i) => charIdOf(ctx, i)?.replace(/^char-/, '')

/** 결속 더미에 그 카드가 남아 있는지 */
const inPile = (ctx, cardId) => ctx.s.bondPile.some((c) => cardOf(ctx.db, c)?.id === cardId)

/** 뱅!을 쓰는 EX 스킬 공통: 사정거리 안 1명 */
function bangEx(label, onHit = []) {
  return {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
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

  // 벌을 줄 시간이에요~♣: 기관총 효과 + 리틀 머신건 V(녹색 결속 카드, 기관총 효과)를 앞에 놓는다
  nonomi: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const copyId = takeFromPile(ctx, 'bond-nonomi-mg')
      if (copyId) {
        ctx.s.players[i].inPlay.push(copyId)
        log(ctx, `${nameOf(ctx, i)} 앞에 리틀 머신건 V를 놓습니다.`, { t: 'place', player: i, copyId })
      }
      if (!declareAttack(ctx, i)) return
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '벌을 줄 시간이에요~♣' })))
    },
  },

  // 전술 진압: 사정거리 안의 최대 2명에게 피해 1 + 혼란. 첫 대상은 action.target, 두 번째는 고르기로
  hoshino: {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      hoshinoStrike(ctx, i, action.target)
      askHoshinoSecond(ctx, i, action.target)
    },
  },

  aru: {
    ...bangEx('하드보일드 샷'),
    resolve(ctx, i, action) {
      if (!declareAttack(ctx, i)) return
      ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '하드보일드 샷' }))
      aruSplash(ctx, i, action.target)
    },
  },

  kayoko: bangEx('패닉 브링어', ['fear']),

  hina: {
    timing: 'turn',
    target: 'none',
    variant: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-destroyer') ? 1 : 0),
    validate(ctx, i) {
      if (this.variant(ctx, i) === 0 && !inPile(ctx, 'bond-destroyer')) fail('결속 더미에 종막: 디스트로이어가 없습니다.')
      if (this.variant(ctx, i) === 1 && !readyInPlay(ctx, i, 'bond-destroyer').length) fail('종막: 디스트로이어가 소진되어 있습니다.')
    },
    resolve(ctx, i) {
      const s = ctx.s
      const p = s.players[i]
      if (this.variant(ctx, i) === 0) {
        const copyId = takeFromPile(ctx, 'bond-destroyer')
        const old = equipWeapon(ctx, i, copyId)
        log(ctx, `${nameOf(ctx, i)} 종막: 디스트로이어를 장착합니다${old ? ` (${cardOf(ctx.db, old).name} 버림)` : ''}.`, { t: 'equip', player: i, copyId })
        // 장착하고 바로 뱅! 1번 (디스트로이어: 사정거리 안 모두에게 동시에)
        const targets = othersInOrder(s, i).filter((t) => inRange(ctx, i, t))
        if (!targets.length) return
        if (declareAttack(ctx, i)) pushInOrder(ctx, targets.map((t) => newAttack(ctx, i, t, { bang: true, label: '종막: 디스트로이어' })))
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
      if (!ctx.s.players[i].fury) fail('분노가 없습니다.')
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      const p = s.players[i]
      const fury = p.fury ?? 0
      log(ctx, `${nameOf(ctx, i)} 분노 ${fury}를 모두 없앱니다.`, { t: 'token', player: i })
      p.fury = 0
      if (!declareAttack(ctx, i)) return
      // 분노 수만큼 주사위를 1개씩 굴려 짝수마다 뱅!
      let count = 0
      for (let k = 0; k < fury; k++) {
        const [v] = rollDice(ctx, i, 1, '뭐야? 죽고 싶냐?', (d) => (isEven(d[0]) ? '뱅!' : '빗나감'))
        if (isEven(v)) count++
      }
      if (!count) return
      const capKey = `neru-${s.turn.number}-${action.target}`
      pushInOrder(
        ctx,
        Array.from({ length: count }, () => newAttack(ctx, i, action.target, { bang: true, label: '뭐야? 죽고 싶냐?', capKey })),
      )
    },
  },

  asuna: { timing: 'reaction' },
  // 아르바이트!: 알바비(녹색 결속 카드, 버려서 2장 뽑기)를 앞에 놓는다
  serika: {
    timing: 'turn',
    target: 'none',
    validate(ctx) {
      if (!inPile(ctx, 'bond-serika-pay')) fail('결속 더미에 알바비가 없습니다.')
    },
    resolve(ctx, i) {
      const copyId = takeFromPile(ctx, 'bond-serika-pay')
      ctx.s.players[i].inPlay.push(copyId)
      log(ctx, `${nameOf(ctx, i)} 앞에 알바비를 놓습니다.`, { t: 'place', player: i, copyId })
    },
  },

  // 페인트볼 마킹: 기관총 효과 + 명중한 플레이어마다 마키의 능력(카드 1장 소진)
  maki: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      if (!declareAttack(ctx, i)) return
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '페인트볼 마킹', onHit: ['maki'] })))
    },
  },

  arisu: {
    timing: 'turn',
    variant: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-supernova') ? 1 : 0),
    targetOf(ctx, i) {
      return this.variant(ctx, i) === 1 ? 'any' : 'none'
    },
    validate(ctx, i, action) {
      if (this.variant(ctx, i) === 0) {
        if (!inPile(ctx, 'bond-supernova')) fail('결속 더미에 빛의 검: 슈퍼노바가 없습니다.')
        return
      }
      if (!readyInPlay(ctx, i, 'bond-supernova').length) fail('빛의 검: 슈퍼노바가 소진되어 있습니다.')
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      if (this.variant(ctx, i) === 0) {
        const copyId = takeFromPile(ctx, 'bond-supernova')
        const old = equipWeapon(ctx, i, copyId)
        log(ctx, `${nameOf(ctx, i)} 빛의 검: 슈퍼노바를 장착합니다${old ? ` (${cardOf(ctx.db, old).name} 버림)` : ''}.`, { t: 'equip', player: i, copyId })
        return
      }
      // 빛이여!: 거리에 상관없이 1명에게 빔! 1번
      if (declareAttack(ctx, i)) s.pending.push(newAttack(ctx, i, action.target, { beam: true, label: '빔!' }))
    },
  },

  // 키리에 엘레이손: 자신은 다음 차례가 시작할 때까지 무적. 거리 무관 1명에게, 그 플레이어의 지금 생명력만큼 주사위를 굴려 6이 하나라도 나오면 피해 2, 아니면 피해 1의 뱅! (빗나감! 가능)
  mika: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const t = action.target
      // 자신은 다음 차례가 시작할 때까지 무적
      ctx.s.players[i].exInvincible = true
      log(ctx, `${nameOf(ctx, i)} 키리에 엘레이손: 다음 차례가 시작할 때까지 무적입니다.`, { t: 'ability', player: i })
      const n = Math.max(1, ctx.s.players[t].hp)
      const dice = rollDice(ctx, t, Math.min(n, 6), '키리에 엘레이손', (d) => (d.includes(6) ? '피해 2의 뱅!' : '피해 1의 뱅!'), (d) => !d.includes(6))
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, t, { bang: true, label: '키리에 엘레이손', amount: dice.includes(6) ? 2 : 1 }))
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

  // 죽음을 선사하마: 사정거리 안 1명에게 피해량 2의 뱅!
  azusa: {
    ...bangEx('죽음을 선사하마'),
    resolve(ctx, i, action) {
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '죽음을 선사하마', amount: 2 }))
    },
  },

  // 스위트・파이어: 생명력 1 회복 + 기관총 효과
  kazusa: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      heal(ctx, i, 1)
      if (!declareAttack(ctx, i)) return
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '스위트・파이어' })))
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

  // 홍화점복: 거리에 상관없이 1명에게 피해 1 + 홍화점복 상태 카드.
  // 그 플레이어가 생명력을 잃으면 카드가 뒤집히고, 와카모의 다음 차례가 시작할 때 피해 1 (damage.js)
  wakamo: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const t = action.target
      damage(ctx, t, 1, i)
      if (!ctx.s.winner) placeHongwha(ctx, i, t)
    },
  },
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
  return { def, block, target, cost, timing: def.timing, pickHand: !!def.pickHand, freeAction: !!def.freeAction }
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
