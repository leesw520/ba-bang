/**
 * C21~C35 캐릭터의 EX 스킬·직접 쓰는 능력과 그 고르기 처리.
 * (skills.js 의 EX·ABILITIES 표에 합쳐진다. 늘 적용되는 능력·반응 능력은 쓰이는 곳에 있다)
 */
import { declareAttack, newAttack, pushInOrder, requireNoFear } from './attack.js'
import { damage, heal } from './damage.js'
import { EFFECT_HANDLERS, needsTarget, requireInRange, requireTarget } from './effects/index.js'
import { registerChoices } from './pending.js'
import { finishEndTurn, resumeTurnStart } from './turn.js'
import { shuffleInPlace } from './rng.js'
import {
  alivePlayers,
  becomeStealthed,
  cardLabel,
  cardOf,
  discardCard,
  discardFromPlay,
  drawCard,
  drawTo,
  fail,
  gainAp,
  inRange,
  isChar,
  isDodgeCard,
  isShotCard,
  isStealthed,
  log,
  nameOf,
  nextId,
  othersInOrder,
  placeStatus,
  purify,
  removeFromHand,
  removeFromPlay,
  rollDice,
  rollHooks,
  endHooks,
} from './helpers.js'

const ask = (ctx, player, kind, prompt, options, extra = {}) =>
  ctx.s.pending.push({ type: 'choice', id: nextId(ctx), player, kind, prompt, options, ...extra })

const handOpts = (ctx, cards) => cards.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId }))

/** AP를 모두 쓰는 X 스킬 (최소 1) */
const allAp = (ctx, i, ap) => (ap === 'X' ? Math.max(1, ctx.s.players[i].ap ?? 0) : ap)

/** 덱·버린 더미에서 그 카드(id 또는 조건)를 찾아 꺼낸다. 버린 더미를 먼저 보고, 덱에서 찾았으면 덱을 섞는다 */
function searchPiles(ctx, pred, { pileFirst = true } = {}) {
  const s = ctx.s
  const fromList = (list) => {
    for (let k = list.length - 1; k >= 0; k--) if (pred(cardOf(ctx.db, list[k]))) return list.splice(k, 1)[0]
    return null
  }
  const order = pileFirst ? ['discard', 'deck'] : ['deck', 'discard']
  for (const where of order) {
    const got = fromList(s[where])
    if (got) {
      if (where === 'deck') shuffleInPlace(s, s.deck)
      return { copyId: got, where }
    }
  }
  return null
}

/** 뱅! 카드로 치는 카드인지 (모모이 치트키: 빗나감! 카드도) */
const bangLike = (ctx, i, card) => isShotCard(card) || (isChar(ctx, i, 'momoi') && isDodgeCard(card))

// ── 하루카 펌프 패닝: 손패의 뱅! 카드를 원하는 만큼 (사정거리 지킴) ──
const harukaTargets = (ctx, i) => othersInOrder(ctx.s, i).filter((t) => inRange(ctx, i, t) && !isStealthed(ctx, t))
const harukaBang = (ctx, i) => ctx.s.players[i].hand.find((c) => isShotCard(cardOf(ctx.db, c)))
function askHaruka(ctx, i) {
  const s = ctx.s
  if (s.winner || !s.players[i].alive || !harukaBang(ctx, i)) return
  if (s.players[i].inPlay.some((c) => cardOf(ctx.db, c)?.id === 'status-fear')) return
  const ts = harukaTargets(ctx, i)
  if (!ts.length) return
  const n = s.players[i].hand.filter((c) => isShotCard(cardOf(ctx.db, c))).length
  ask(ctx, i, 'haruka_bang', `펌프 패닝: 뱅!을 쓸 대상을 고르세요 (손패의 뱅! ${n}장).`, [
    ...ts.map((t) => ({ id: String(t), label: nameOf(ctx, t) })),
    { id: 'done', label: '그만 쓰기' },
  ])
}

// ── 미도리 드로잉 아트: 다른 플레이어마다 1장씩 주고 남은 카드는 내 손패로 ──
function askMidori(ctx, i, revealed, order) {
  const s = ctx.s
  const live = order.filter((j) => s.players[j].alive)
  if (!live.length || !revealed.length) {
    s.players[i].hand.push(...revealed)
    if (revealed.length) log(ctx, `${nameOf(ctx, i)} 드로잉 아트: 남은 ${revealed.length}장을 손패로 가져옵니다.`, { t: 'draw', player: i, count: revealed.length })
    return
  }
  ask(ctx, i, 'midori_give', `드로잉 아트: ${nameOf(ctx, live[0])}에게 줄 카드를 고르세요.`, handOpts(ctx, revealed), { revealed, order: live, secret: true })
}

// ── 노아 완전기억능력: 마지막으로 사용한 행동 카드의 효과를 한 번 더 ──
const recallCard = (ctx, i) => (ctx.s.players[i].lastAction ? ctx.db.cardsById.get(ctx.s.players[i].lastAction) : null)

/** 다시 쓸 때 고를 대상 목록 (대상 + 대상 카드). 검사를 통과하는 것만 */
function recallTargets(ctx, i, card) {
  const s = ctx.s
  const tryAction = (extra) => {
    try {
      for (const e of card.effects) EFFECT_HANDLERS[e.kind].validate(ctx, i, e, { type: 'PLAY', player: i, ...extra }, card)
      return true
    } catch (err) {
      if (err?.name === 'RuleError') return false
      throw err
    }
  }
  if (!needsTarget(ctx, i, card)) return tryAction({}) ? [{ id: 'none', label: '대상 없음' }] : []
  const pool = card.effects.some((e) => e.target === 'chosen_player') ? s.players.filter((q) => q.alive) : s.players.filter((q) => q.alive && q.index !== i)
  const needsCard = card.effects.some((e) => e.kind === 'steal' || e.kind === 'force_discard')
  const out = []
  for (const q of pool) {
    if (!needsCard) {
      if (tryAction({ target: q.index })) out.push({ id: String(q.index), label: nameOf(ctx, q.index) })
      continue
    }
    for (const tc of ['hand', ...q.inPlay])
      if (tryAction({ target: q.index, targetCard: tc }))
        out.push({ id: `${q.index}:${tc}`, label: `${nameOf(ctx, q.index)} — ${tc === 'hand' ? '손패 무작위' : cardLabel(ctx, tc)}` })
  }
  return out
}

function runRecall(ctx, i, card, action) {
  log(ctx, `${nameOf(ctx, i)} 완전기억능력: ${card.name}의 효과를 한 번 더 씁니다${Number.isInteger(action.target) && action.target !== i ? ` → ${nameOf(ctx, action.target)}` : ''}.`, {
    t: 'ability',
    player: i,
    target: action.target,
  })
  for (const e of card.effects) EFFECT_HANDLERS[e.kind].validate(ctx, i, e, action, card)
  for (const e of card.effects) EFFECT_HANDLERS[e.kind].resolve(ctx, i, e, action, card)
}

/** 체리노 숙청!: 버릴 수 있는 내 앞의 장착 카드 (파란 카드: 무기·장비) */
const purgeable = (ctx, i) => ctx.s.players[i].inPlay.filter((c) => {
  const card = cardOf(ctx.db, c)
  return card?.type === 'equipment' && (card.equip?.slot === 'weapon' || card.equip?.slot === 'gear')
})

/** 혁명!으로 바꾸는 앞의 카드: 결속 카드(소유권이 바뀌지 않음)와 상태 카드를 뺀 것 */
const swappable = (ctx, i) => ctx.s.players[i].inPlay.filter((c) => {
  const card = cardOf(ctx.db, c)
  return card && card.type !== 'bond' && card.type !== 'status'
})

export const EX2 = {
  // 폭탄 선물: 덱이나 버린 더미에서 다이너마이트 1장을 찾아 다른 플레이어 1명 앞에 (거리 무관). 없으면 불발
  mutsuki: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      const t = requireTarget(ctx, i, action)
      if (ctx.s.players[t].inPlay.some((c) => cardOf(ctx.db, c)?.id === 'eq-bomb')) fail('그 플레이어 앞에 이미 다이너마이트가 있습니다.')
    },
    resolve(ctx, i, action) {
      const t = action.target
      const got = searchPiles(ctx, (c) => c?.id === 'eq-bomb')
      if (!got) {
        log(ctx, `${nameOf(ctx, i)} 폭탄 선물: 다이너마이트를 찾지 못해 불발입니다.`, { t: 'fizzle', player: i })
        return
      }
      ctx.s.players[t].inPlay.push(got.copyId)
      log(ctx, `${nameOf(ctx, i)} 폭탄 선물: ${got.where === 'deck' ? '덱' : '버린 더미'}에서 찾은 다이너마이트를 ${nameOf(ctx, t)} 앞에 놓습니다.`, {
        t: 'place',
        player: i,
        target: t,
        copyId: got.copyId,
      })
    },
  },

  haruka: {
    timing: 'turn',
    target: 'none',
    validate(ctx, i) {
      requireNoFear(ctx, i)
      if (!harukaBang(ctx, i)) fail('손패에 뱅! 카드가 없습니다.')
      if (!harukaTargets(ctx, i).length) fail('사정거리 안에 다른 플레이어가 없습니다.')
    },
    resolve(ctx, i) {
      askHaruka(ctx, i)
    },
  },

  // 공복의 분노: 생명력 1을 잃고, 사정거리 안 1명에게 피해 2의 뱅!
  junko: {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      log(ctx, `${nameOf(ctx, i)} 공복의 분노: 생명력 1을 잃습니다.`, { t: 'ability', player: i })
      damage(ctx, i, 1, null, { selfCost: true })
      if (ctx.s.winner || !ctx.s.players[i].alive) return
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '공복의 분노', amount: 2 }))
    },
  },

  // 우아하게, 제거합니다.: 거리 무관 1명 앞의 카드 1장을 버리고, 버린 더미에 다이너마이트가 있으면 그 카드를 쓴다
  akane: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      const t = requireTarget(ctx, i, action)
      if (!ctx.s.players[t].inPlay.length) fail('그 플레이어 앞에 카드가 없습니다.')
    },
    resolve(ctx, i, action) {
      const t = action.target
      ask(ctx, i, 'akane_clean', `우아하게, 제거합니다.: ${nameOf(ctx, t)} 앞의 카드 1장을 고르세요.`, handOpts(ctx, ctx.s.players[t].inPlay), { target: t })
    },
  },

  // 드로잉 아트: 살아 있는 플레이어 수 + 1장을 뽑아 다른 플레이어마다 1장씩 주고, 남은 2장은 내 손패로
  midori: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const n = alivePlayers(ctx.s).length + 1
      const revealed = []
      for (let k = 0; k < n; k++) {
        const c = drawCard(ctx)
        if (c) revealed.push(c)
      }
      log(ctx, `${nameOf(ctx, i)} 드로잉 아트: 덱에서 ${revealed.length}장을 뽑습니다.`, { t: 'ability', player: i })
      askMidori(ctx, i, revealed, othersInOrder(ctx.s, i))
    },
  },

  // 창작의 고통: 왼쪽부터 시계 방향으로 각자 뱅! 카드 1장을 버린다. 처음으로 못 버린 플레이어가 피해 1
  momoi: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const s = ctx.s
      let j = i
      for (let guard = 0; guard < 200; guard++) {
        j = othersInOrder(s, j)[0] ?? j
        const p = s.players[j]
        const card = p.hand.find((c) => isShotCard(cardOf(ctx.db, c))) ?? p.hand.find((c) => bangLike(ctx, j, cardOf(ctx.db, c)))
        if (!card) {
          log(ctx, `${nameOf(ctx, j)} 창작의 고통: 뱅! 카드를 버리지 못했습니다.`, { t: 'ability', player: j })
          damage(ctx, j, 1, i)
          return
        }
        removeFromHand(p, card)
        discardCard(ctx, card)
        log(ctx, `${nameOf(ctx, j)} 창작의 고통: ${cardLabel(ctx, card)}을(를) 버립니다.`, { t: 'discard', player: j, copyIds: [card] })
      }
    },
  },

  // 기록의 생명은 속도랍니다: 거리 무관 1명의 손패를 모두 보고 1장을 버리게 하고, 표식
  noa: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const t = action.target
      const hand = ctx.s.players[t].hand
      log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, t)}의 손패 ${hand.length}장을 봅니다.`, { t: 'ability', player: i, target: t })
      placeStatus(ctx, t, 'status-mark', `${nameOf(ctx, i)} 기록의 생명은 속도랍니다`)
      if (hand.length) ask(ctx, i, 'noa_discard', `기록의 생명은 속도랍니다: ${nameOf(ctx, t)}이(가) 버릴 카드를 고르세요.`, handOpts(ctx, hand), { target: t, secret: true })
    },
  },

  // 뜻 밖의 변수: 주사위 X개 (X = 소모한 AP). 기적을 믿나요?가 적용된다
  koyuki: {
    timing: 'turn',
    target: 'none',
    cost: allAp,
    validate() {},
    resolve(ctx, i, action) {
      rollDice(ctx, i, Math.max(1, action.apSpent ?? 1), '뜻 밖의 변수')
    },
  },

  // 아머 피어싱 샷: 사정거리 안 1명에게 피해 2의 뱅!. 엄폐 효과를 무시한다
  hasumi: {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '아머 피어싱 샷', amount: 2, noCover: true }))
    },
  },

  // 사제 섬광탄: 사정거리 안의 모든 플레이어 앞에 혼란 (이미 혼란이면 건너뜀)
  suzumi: {
    timing: 'turn',
    target: 'none',
    validate(ctx, i) {
      if (!othersInOrder(ctx.s, i).some((t) => inRange(ctx, i, t))) fail('사정거리 안에 다른 플레이어가 없습니다.')
    },
    resolve(ctx, i) {
      for (const t of othersInOrder(ctx.s, i).filter((t) => inRange(ctx, i, t))) placeStatus(ctx, t, 'status-confusion', `${nameOf(ctx, i)} 사제 섬광탄`)
    },
  },

  // 고서 전문가: 덱에서 원하는 카드 1장을 찾아 손패로 (그 뒤 덱을 섞음)
  ui: {
    timing: 'turn',
    target: 'none',
    validate(ctx) {
      if (!ctx.s.deck.length && !ctx.s.discard.length) fail('덱에 카드가 없습니다.')
    },
    resolve(ctx, i) {
      const s = ctx.s
      if (!s.deck.length) {
        s.deck = shuffleInPlace(s, s.discard)
        s.discard = []
        log(ctx, '덱이 비어 버림 더미를 섞어 새 덱을 만들었습니다.', { t: 'reshuffle' })
      }
      const seen = new Map()
      for (const c of s.deck) {
        const card = cardOf(ctx.db, c)
        if (card && !seen.has(card.id)) seen.set(card.id, { id: card.id, label: card.name })
      }
      ask(ctx, i, 'ui_search', '고서 전문가: 덱에서 가져올 카드를 고르세요.', [...seen.values()], { secret: true })
    },
  },

  // 이즈나 인법첩!: 카드 1장을 뽑고 은신
  // 이즈나 인법첩!: 소진해 둔 행동 카드를 모두 버리고 (효과 없음), 종류 수에 따라
  //   0장: 1장 뽑고 은신 / 1종: 회복 1 + 1장 / 2종: 사정거리 안 1명에게 뱅! (명중하면 손패 1장 무작위로 버림) / 3종 이상: 다른 모두에게 엄폐 무시 뱅!
  izuna: {
    timing: 'turn',
    targetOf: (ctx, i) => (stashKinds(ctx, i) === 2 ? 'inRange' : 'none'),
    validate(ctx, i, action) {
      if (stashKinds(ctx, i) === 2) requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      const p = s.players[i]
      const kinds = stashKinds(ctx, i)
      const cards = (p.stash ?? []).map((x) => x.copyId)
      p.stash = []
      for (const c of cards) discardCard(ctx, c)
      if (cards.length) log(ctx, `${nameOf(ctx, i)} 이즈나 인법첩!: 소진해 둔 카드 ${cards.length}장을 버립니다 (${kinds}종: ${cards.map((c) => cardLabel(ctx, c)).join(', ')}).`, { t: 'discard', player: i, copyIds: cards })
      if (kinds === 0) {
        const n = drawTo(ctx, i, 1)
        if (n) log(ctx, `${nameOf(ctx, i)} 이즈나 인법첩!: 카드 1장을 뽑습니다.`, { t: 'draw', player: i, count: 1 })
        becomeStealthed(ctx, i, `${nameOf(ctx, i)} 이즈나 인법첩!`)
      } else if (kinds === 1) {
        log(ctx, `${nameOf(ctx, i)} 무럭무럭의 술!`, { t: 'ability', player: i })
        heal(ctx, i, 1)
        const n = drawTo(ctx, i, 1)
        if (n) log(ctx, `${nameOf(ctx, i)} 카드 1장을 뽑습니다.`, { t: 'draw', player: i, count: 1 })
      } else if (kinds === 2) {
        log(ctx, `${nameOf(ctx, i)} 따끔따끔의 술! → ${nameOf(ctx, action.target)}`, { t: 'ability', player: i, target: action.target })
        if (declareAttack(ctx, i)) s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '따끔따끔의 술!', onHit: ['sting'] }))
      } else {
        log(ctx, `${nameOf(ctx, i)} 비기! 폭발 수리검!`, { t: 'ability', player: i })
        if (declareAttack(ctx, i)) pushInOrder(ctx, othersInOrder(s, i).map((t) => newAttack(ctx, i, t, { bang: true, label: '비기! 폭발 수리검!', noCover: true })))
      }
    },
  },

  // 나쁜 아이는 어디 있나요?: 거리 무관 1명의 손패를 보고, 뱅! 카드가 있으면 그중 1장으로 그 플레이어에게 뱅!
  shun: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      requireTarget(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const t = action.target
      const tp = ctx.s.players[t]
      log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, t)}의 손패 ${tp.hand.length}장을 봅니다.`, { t: 'ability', player: i, target: t })
      const card = tp.hand.find((c) => isShotCard(cardOf(ctx.db, c)))
      if (!card) {
        log(ctx, `${nameOf(ctx, t)}의 손패에 뱅! 카드가 없습니다.`, { t: 'fizzle', player: i })
        return
      }
      removeFromHand(tp, card)
      discardCard(ctx, card)
      log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, t)}의 ${cardLabel(ctx, card)}(으)로 뱅!을 씁니다.`, { t: 'play', player: i, target: t, copyId: card })
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, t, { bang: true, label: '나쁜 아이는 어디 있나요?' }))
    },
  },

  // 혁명!: 나보다 생명력이 높은 1명과 손패를 서로 바꾸고, 앞에 놓인 카드도 서로 바꾼다 (결속·상태 카드는 그대로)
  cherino: {
    timing: 'turn',
    target: 'any',
    validate(ctx, i, action) {
      const t = requireTarget(ctx, i, action)
      if (ctx.s.players[t].hp <= ctx.s.players[i].hp) fail('나보다 생명력이 높은 플레이어만 고를 수 있습니다.')
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      const t = action.target
      const p = s.players[i]
      const tp = s.players[t]
      ;[p.hand, tp.hand] = [tp.hand, p.hand]
      const mine = swappable(ctx, i)
      const theirs = swappable(ctx, t)
      const flipsOf = (q, cards) => (q.flipped ?? []).filter((x) => cards.includes(x.copyId))
      const myFlips = flipsOf(p, mine)
      const theirFlips = flipsOf(tp, theirs)
      for (const c of mine) removeFromPlay(p, c)
      for (const c of theirs) removeFromPlay(tp, c)
      p.inPlay.push(...theirs)
      tp.inPlay.push(...mine)
      p.flipped = [...(p.flipped ?? []), ...theirFlips]
      tp.flipped = [...(tp.flipped ?? []), ...myFlips]
      log(ctx, `${nameOf(ctx, i)} 혁명!: ${nameOf(ctx, t)}와(과) 손패와 앞에 놓인 카드를 서로 바꿉니다.`, { t: 'ability', player: i, target: t })
    },
  },

  // 저격 포인트 확보: 버린 더미나 덱에서 뱅! 카드 1장과 무기 카드 1장을 찾아 손패로, 은신
  miyu: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const s = ctx.s
      const p = s.players[i]
      const bang = searchPiles(ctx, (c) => isShotCard(c))
      if (bang) {
        p.hand.push(bang.copyId)
        log(ctx, `${nameOf(ctx, i)} 저격 포인트 확보: ${bang.where === 'deck' ? '덱' : '버린 더미'}에서 뱅! 1장을 가져옵니다.`, { t: 'draw', player: i, count: 1 })
      }
      const weapons = new Map()
      for (const c of [...s.discard, ...s.deck]) {
        const card = cardOf(ctx.db, c)
        if (card?.type === 'equipment' && card.equip?.slot === 'weapon' && !weapons.has(card.id)) weapons.set(card.id, { id: card.id, label: card.name })
      }
      if (weapons.size > 1) ask(ctx, i, 'miyu_weapon', '저격 포인트 확보: 가져올 무기 카드를 고르세요.', [...weapons.values()])
      else if (weapons.size === 1) CHOICES2.miyu_weapon(ctx, { player: i }, [...weapons.keys()][0])
      becomeStealthed(ctx, i, `${nameOf(ctx, i)} 저격 포인트 확보`)
    },
  },
}

// ── 이즈나 닌닌!: 행동 카드를 효과 없이 소진 상태로 내려놓고, 내 차례가 끝날 때 준비시켜 효과를 처리한다 ──
/** 소진해 둔 카드의 종류 수 (카드 이름이 같으면 같은 종류) */
export const stashKinds = (ctx, i) => new Set((ctx.s.players[i].stash ?? []).map((x) => cardOf(ctx.db, x.copyId)?.id)).size
const stashable = (ctx, i) => ctx.s.players[i].hand.filter((c) => cardOf(ctx.db, c)?.type === 'action')
/** 지금 준비시킬 수 있는 카드: 이번 차례에 놓지 않았고, 손패에서 내는 것처럼 쓸 수 있는 것 (대응 카드·두 번째 뱅!은 제외) */
export function readyable(ctx, i) {
  const s = ctx.s
  const p = s.players[i]
  return (p.stash ?? []).filter((x) => {
    if (x.turn >= s.turn.number) return false
    const card = cardOf(ctx.db, x.copyId)
    if (!card || card.reaction || isDodgeCard(card)) return false
    if (card.cost && !p.hand.length) return false
    return recallTargets(ctx, i, card).length > 0
  })
}

function askIzunaReady(ctx, i) {
  const opts = readyable(ctx, i).map((x) => ({ id: x.copyId, label: cardLabel(ctx, x.copyId), copyId: x.copyId }))
  ask(ctx, i, 'izuna_ready', '닌닌!: 준비시킬 카드를 고르세요. 준비된 카드는 바로 효과를 처리합니다.', [...opts, { id: 'done', label: '그만 (차례 끝)' }], { secret: true })
}

endHooks.izuna = (ctx, i) => {
  if (!isChar(ctx, i, 'izuna') || !readyable(ctx, i).length) return false
  askIzunaReady(ctx, i)
  return true
}

function runReady(ctx, i, copyId, action) {
  const card = cardOf(ctx.db, copyId)
  log(ctx, `${nameOf(ctx, i)} 닌닌!: ${cardLabel(ctx, copyId)}을(를) 준비해 사용합니다${Number.isInteger(action.target) && action.target !== i ? ` → ${nameOf(ctx, action.target)}` : ''}.`, {
    t: 'play',
    player: i,
    copyId,
    target: action.target,
  })
  const p = ctx.s.players[i]
  p.stash = (p.stash ?? []).filter((x) => x.copyId !== copyId)
  discardCard(ctx, copyId)
  try {
    for (const e of card.effects) EFFECT_HANDLERS[e.kind].validate(ctx, i, e, action, card)
    for (const e of card.effects) EFFECT_HANDLERS[e.kind].resolve(ctx, i, e, action, card)
  } catch (err) {
    if (err?.name !== 'RuleError') throw err
    log(ctx, `${nameOf(ctx, i)} 닌닌!: ${err.message}`, { t: 'fizzle', player: i })
  }
}

export const ABILITIES2 = {
  // 닌닌!: 손패의 행동 카드를 효과 없이 내 앞에 소진 상태로 놓는다 (뒷면 — 다른 플레이어는 볼 수 없음)
  izuna: {
    name: '닌닌!',
    timing: 'turn',
    pickTitle: '닌닌!: 소진 상태로 놓을 카드',
    candidates: (ctx, i) => stashable(ctx, i).map((c) => ({ type: 'ABILITY', player: i, targetCard: c })),
    validate(ctx, i, action) {
      if (!stashable(ctx, i).includes(action.targetCard)) fail('손패의 행동 카드를 고르세요.')
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      const p = s.players[i]
      removeFromHand(p, action.targetCard)
      p.stash = [...(p.stash ?? []), { copyId: action.targetCard, turn: s.turn.number }]
      s.turn.used = { ...(s.turn.used ?? {}), cardPlayed: true }
      log(ctx, `${nameOf(ctx, i)} 닌닌!: 행동 카드 1장을 소진 상태로 내려놓습니다 (소진 ${p.stash.length}장).`, { t: 'ability', player: i })
    },
  },
  // 완전기억능력: 차례마다 1번, 손패 1장을 버리고 마지막으로 사용한 행동 카드의 효과를 한 번 더
  noa: {
    name: '완전기억능력',
    timing: 'turn',
    candidates: (ctx, i) => [{ type: 'ABILITY', player: i }],
    validate(ctx, i) {
      const p = ctx.s.players[i]
      if (ctx.s.turn.used?.noaRecall) fail('완전기억능력은 차례마다 1번만 쓸 수 있습니다.')
      if (!p.hand.length) fail('버릴 손패가 없습니다.')
      const card = recallCard(ctx, i)
      if (!card) fail('사용한 행동 카드가 없습니다.')
      if (card.cost && p.hand.length < 2) fail(`${card.name}은(는) 대가로 손패 1장을 더 버려야 합니다.`)
      // 버릴 1장을 뺀 손패로도 쓸 수 있어야 한다 (대상이 하나라도 있으면 됨)
      if (!recallTargets(ctx, i, card).length) fail(`지금은 ${card.name}의 효과를 쓸 수 없습니다.`)
    },
    resolve(ctx, i) {
      ctx.s.turn.used = { ...(ctx.s.turn.used ?? {}), noaRecall: true }
      const card = recallCard(ctx, i)
      ask(ctx, i, 'noa_recall_discard', `완전기억능력: 버릴 카드를 고르세요 (${card.name}의 효과를 한 번 더 씁니다).`, handOpts(ctx, ctx.s.players[i].hand))
    },
  },
  // 숙청!: 차례마다 1번, 내 앞의 장착 카드(파란 카드) 1장을 버리고 카드 2장을 뽑는다
  cherino: {
    name: '숙청!',
    timing: 'turn',
    candidates: (ctx, i) => purgeable(ctx, i).map((c) => ({ type: 'ABILITY', player: i, targetCard: c })),
    validate(ctx, i, action) {
      if (ctx.s.turn.used?.purge) fail('숙청!은 차례마다 1번만 쓸 수 있습니다.')
      if (!purgeable(ctx, i).includes(action.targetCard)) fail('내 앞의 장착 카드(무기·장비)를 고르세요.')
    },
    resolve(ctx, i, action) {
      ctx.s.turn.used = { ...(ctx.s.turn.used ?? {}), purge: true }
      const c = action.targetCard
      log(ctx, `${nameOf(ctx, i)} 숙청!: ${cardLabel(ctx, c)}을(를) 버립니다.`, { t: 'ability', player: i, copyId: c })
      discardFromPlay(ctx, i, c)
      const n = drawTo(ctx, i, 2)
      log(ctx, `${nameOf(ctx, i)} 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
    },
  },
}

const CHOICES2 = {
  haruka_bang(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    if (option === 'done') return
    const t = Number(option)
    const card = harukaBang(ctx, i)
    if (!card || !s.players[t]?.alive || !harukaTargets(ctx, i).includes(t)) return askHaruka(ctx, i)
    removeFromHand(s.players[i], card)
    discardCard(ctx, card)
    log(ctx, `${nameOf(ctx, i)} 펌프 패닝: ${cardLabel(ctx, card)} → ${nameOf(ctx, t)}`, { t: 'play', player: i, target: t, copyId: card })
    // 다음 고르기를 먼저 올리고 그 위에 이번 뱅!을 올려, 뱅!이 먼저 처리되게 한다
    s.pending.push({ type: 'choice', id: nextId(ctx), player: i, kind: 'haruka_next', prompt: '', options: [{ id: 'go', label: '계속' }], auto: true })
    if (declareAttack(ctx, i)) s.pending.push(newAttack(ctx, i, t, { bang: true, label: card ? cardLabel(ctx, card) : '뱅!', cardCopy: card }))
  },
  izuna_ready(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    const p = s.players[i]
    if (option === 'done') return finishEndTurn(ctx, i)
    const entry = readyable(ctx, i).find((x) => x.copyId === option)
    if (!entry) return askIzunaReady(ctx, i)
    // 효과(공격·대응)가 다 끝나면 다음 카드를 고른다
    s.pending.push({ type: 'choice', id: nextId(ctx), player: i, kind: 'izuna_next', prompt: '', options: [{ id: 'go', label: '계속' }], auto: true })
    const card = cardOf(ctx.db, option)
    const targets = recallTargets(ctx, i, card)
    if (targets.length === 1 && targets[0].id === 'none' && !card.cost) return runReady(ctx, i, option, { type: 'PLAY', player: i })
    ask(ctx, i, 'izuna_ready_target', `닌닌!: ${card.name}의 대상을 고르세요.`, targets, { readyCopy: option })
  },
  izuna_ready_target(ctx, item, option, cost) {
    const i = item.player
    const card = cardOf(ctx.db, item.readyCopy)
    const [t, tc] = option === 'none' ? [] : option.split(':')
    const action = { type: 'PLAY', player: i, target: t != null ? Number(t) : undefined, targetCard: tc }
    if (card.cost && cost == null) {
      const p = ctx.s.players[i]
      if (!p.hand.length) return
      return ask(ctx, i, 'izuna_ready_cost', `닌닌!: ${card.name}의 대가로 버릴 카드를 고르세요.`, handOpts(ctx, p.hand), { readyCopy: item.readyCopy, readyOption: option })
    }
    runReady(ctx, i, item.readyCopy, action)
  },
  izuna_ready_cost(ctx, item, option) {
    const p = ctx.s.players[item.player]
    if (!p.hand.includes(option)) return
    removeFromHand(p, option)
    discardCard(ctx, option)
    log(ctx, `${nameOf(ctx, item.player)} 대가: ${cardLabel(ctx, option)}을(를) 버립니다.`, { t: 'discard', player: item.player, copyIds: [option] })
    CHOICES2.izuna_ready_target(ctx, item, item.readyOption, option)
  },
  izuna_next(ctx, item) {
    if (ctx.s.winner) return
    if (readyable(ctx, item.player).length) askIzunaReady(ctx, item.player)
    else finishEndTurn(ctx, item.player)
  },
  haruka_next(ctx, item) {
    askHaruka(ctx, item.player)
  },
  akane_clean(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    const t = item.target
    if (!s.players[t].inPlay.includes(option)) return
    log(ctx, `${nameOf(ctx, i)} 우아하게, 제거합니다.: ${nameOf(ctx, t)}의 ${cardLabel(ctx, option)}을(를) 버립니다.`, { t: 'force_discard', player: i, target: t, copyId: option })
    discardFromPlay(ctx, t, option)
    // 버린 더미에 다이너마이트가 있으면 그 카드를 쓴다 (철거 전문: 다른 플레이어 앞에 놓을 수 있음)
    const bomb = s.discard.findLast((c) => cardOf(ctx.db, c)?.id === 'eq-bomb')
    if (!bomb) return
    const where = s.players.filter((q) => q.alive && (q.index === i || !isStealthed(ctx, q.index)) && !q.inPlay.some((c) => cardOf(ctx.db, c)?.id === 'eq-bomb'))
    if (!where.length) return
    ask(
      ctx,
      i,
      'akane_bomb',
      '우아하게, 제거합니다.: 버린 더미의 다이너마이트를 놓을 플레이어를 고르세요.',
      where.map((q) => ({ id: String(q.index), label: q.index === i ? `${nameOf(ctx, q.index)} (나)` : nameOf(ctx, q.index) })),
    )
  },
  akane_bomb(ctx, item, option) {
    const s = ctx.s
    const t = Number(option)
    const idx = s.discard.findLastIndex((c) => cardOf(ctx.db, c)?.id === 'eq-bomb')
    if (idx < 0 || !s.players[t]?.alive) return
    const [bomb] = s.discard.splice(idx, 1)
    s.players[t].inPlay.push(bomb)
    log(ctx, `${nameOf(ctx, item.player)} 다이너마이트를 ${t === item.player ? '내' : `${nameOf(ctx, t)}`} 앞에 놓습니다.`, { t: 'place', player: item.player, target: t, copyId: bomb })
  },
  midori_give(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    const [to, ...rest] = item.order
    const revealed = item.revealed.filter((c) => c !== option)
    if (s.players[to]?.alive) {
      s.players[to].hand.push(option)
      log(ctx, `${nameOf(ctx, i)} 드로잉 아트: ${nameOf(ctx, to)}에게 카드 1장을 줍니다.`, { t: 'give', player: i, target: to })
    } else revealed.push(option)
    askMidori(ctx, i, revealed, rest)
  },
  midori_sketch(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    const t = Number(option)
    const short = cardOf(ctx.db, s.players[t]?.character)?.id?.replace(/^char-/, '')
    s.players[i].sketch = short ?? null
    if (short) log(ctx, `${nameOf(ctx, i)} 스케치: 다음 차례가 시작할 때까지 ${nameOf(ctx, t)}의 능력을 씁니다.`, { t: 'ability', player: i, target: t })
    resumeTurnStart(ctx, i)
  },
  noa_discard(ctx, item, option) {
    const tp = ctx.s.players[item.target]
    if (!tp.hand.includes(option)) return
    removeFromHand(tp, option)
    discardCard(ctx, option)
    log(ctx, `${nameOf(ctx, item.target)}의 손패 ${cardLabel(ctx, option)}이(가) 버려집니다.`, { t: 'force_discard', player: item.player, target: item.target, copyId: option })
  },
  noa_recall_discard(ctx, item, option) {
    const s = ctx.s
    const i = item.player
    const p = s.players[i]
    if (!p.hand.includes(option)) return
    removeFromHand(p, option)
    discardCard(ctx, option)
    log(ctx, `${nameOf(ctx, i)} 완전기억능력: ${cardLabel(ctx, option)}을(를) 버립니다.`, { t: 'discard', player: i, copyIds: [option] })
    const card = recallCard(ctx, i)
    const targets = recallTargets(ctx, i, card)
    if (!targets.length) return log(ctx, `${nameOf(ctx, i)} 완전기억능력: ${card.name}의 효과를 쓸 수 없습니다.`, { t: 'fizzle', player: i })
    if (targets.length === 1 && targets[0].id === 'none') return CHOICES2.noa_recall_target(ctx, item, 'none')
    ask(ctx, i, 'noa_recall_target', `완전기억능력: ${card.name}의 대상을 고르세요.`, targets)
  },
  noa_recall_target(ctx, item, option, cost) {
    const s = ctx.s
    const i = item.player
    const card = recallCard(ctx, i)
    const [t, tc] = option === 'none' ? [] : option.split(':')
    const action = { type: 'PLAY', player: i, target: t != null ? Number(t) : undefined, targetCard: tc }
    if (card.cost && cost == null) {
      const p = s.players[i]
      if (!p.hand.length) return log(ctx, `${nameOf(ctx, i)} 완전기억능력: 대가로 버릴 카드가 없습니다.`, { t: 'fizzle', player: i })
      return ask(ctx, i, 'noa_recall_cost', `완전기억능력: ${card.name}의 대가로 버릴 카드를 고르세요.`, handOpts(ctx, p.hand), { recallOption: option })
    }
    try {
      runRecall(ctx, i, card, action)
    } catch (err) {
      if (err?.name !== 'RuleError') throw err
      log(ctx, `${nameOf(ctx, i)} 완전기억능력: ${err.message}`, { t: 'fizzle', player: i })
    }
  },
  noa_recall_cost(ctx, item, option) {
    const p = ctx.s.players[item.player]
    if (!p.hand.includes(option)) return
    removeFromHand(p, option)
    discardCard(ctx, option)
    log(ctx, `${nameOf(ctx, item.player)} 대가: ${cardLabel(ctx, option)}을(를) 버립니다.`, { t: 'discard', player: item.player, copyIds: [option] })
    CHOICES2.noa_recall_target(ctx, item, item.recallOption, option)
  },
  ui_search(ctx, item, option) {
    const s = ctx.s
    const idx = s.deck.findIndex((c) => cardOf(ctx.db, c)?.id === option)
    if (idx < 0) return
    const [c] = s.deck.splice(idx, 1)
    s.players[item.player].hand.push(c)
    shuffleInPlace(s, s.deck)
    log(ctx, `${nameOf(ctx, item.player)} 고서 전문가: 덱에서 카드 1장을 찾아 손패로 가져오고 덱을 섞습니다.`, { t: 'draw', player: item.player, count: 1 })
  },
  miyu_weapon(ctx, item, option) {
    const got = searchPiles(ctx, (c) => c?.id === option)
    if (!got) return
    ctx.s.players[item.player].hand.push(got.copyId)
    log(ctx, `${nameOf(ctx, item.player)} 저격 포인트 확보: ${got.where === 'deck' ? '덱' : '버린 더미'}에서 ${cardLabel(ctx, got.copyId)}을(를) 가져옵니다.`, {
      t: 'draw',
      player: item.player,
      count: 1,
    })
  },
}
registerChoices(CHOICES2)

/** 코유키 기적을 믿나요?: 굴린 주사위마다 눈에 따라 추가 효과 (눈이 작은 것부터) */
rollHooks.koyuki = (ctx, i, dice) => {
  const s = ctx.s
  const p = s.players[i]
  const by = `${nameOf(ctx, i)} 기적을 믿나요?`
  for (const v of dice) {
    if (s.winner || !p.alive) return
    if (v === 1) {
      log(ctx, `${by} [1]: 생명력 1을 회복합니다.`, { t: 'ability', player: i })
      heal(ctx, i, 1)
    } else if (v === 2) {
      const n = drawTo(ctx, i, 1)
      if (n) log(ctx, `${by} [2]: 카드 1장을 뽑습니다.`, { t: 'draw', player: i, count: 1 })
    } else if (v === 3) {
      const before = p.ap
      gainAp(ctx, i, 1)
      if (p.ap > before) log(ctx, `${by} [3]: AP +1 (AP ${p.ap})`, { t: 'refresh', player: i })
    } else if (v === 4) {
      const c = s.discard.pop()
      if (c) {
        p.hand.push(c)
        log(ctx, `${by} [4]: 버린 더미 맨 위의 ${cardLabel(ctx, c)}을(를) 손패로 가져옵니다.`, { t: 'draw', player: i, count: 1 })
      }
    } else if (v === 5) {
      purify(ctx, i, null, `${by} [5]`)
    }
  }
}
