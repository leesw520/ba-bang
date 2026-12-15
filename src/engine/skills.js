/**
 * 캐릭터 EX 스킬과 직접 쓰는 능력.
 * (늘 적용되는 능력·반응 능력은 쓰이는 곳에 있다: 거리·사거리 helpers, 공격 attack.js, 피해 damage.js, 뽑기 turn.js)
 *
 * EX 스킬 = { type: 'EX', player, target?, targetCard?, mode? }
 *   AP를 내고 카드를 소진한다. 게임은 소진 상태로 시작하고, 내 차례가 끝나면 준비 상태로 돌아온다 (한 바퀴에 1번).
 *   timing: turn = 내 메인 페이즈 (반응·자유 타이밍 EX는 없앰. 직접 쓰는 능력만 free)
 * 능력 = { type: 'ABILITY', player, cards?, targetCard? } — 직접 쓰는 능력 (지금은 없음)
 */
import { declareAttack, gainFury, newAttack, pushInOrder } from './attack.js'
import { damage, giveHongwha, heal } from './damage.js'
import { equipWeapon, requireAp, requireInRange, requireTarget } from './effects/index.js'
import {
  cardLabel,
  cardsLabel,
  cardOf,
  charIdOf,
  discardCard,
  discardFromPlay,
  distance,
  drawCard,
  drawTo,
  fail,
  gainAp,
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
  hindranceCardsOf,
  removeFromHand,
  rollDice,
  skillCardOf,
  takeFromPile,
} from './helpers.js'
import { askHoshinoSecond, askYuukaQed, hoshinoStrike, ioriOptions, registerChoices } from './pending.js'
import { ABILITIES2, EX2 } from './skills2.js'

const short = (ctx, i) => charIdOf(ctx, i)?.replace(/^char-/, '')

/** 결속 더미에 그 카드가 남아 있는지 */
const inPile = (ctx, cardId) => !(ctx.copying && ctx.db.cardsById.get(cardId)?.type === 'bond') && ctx.s.bondPile.some((c) => cardOf(ctx.db, c)?.id === cardId)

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

// ── 아리스 빛이여!: 빔!에 붙일 효과 (AP 1마다 하나, 같은 효과는 1번) ──
export const BEAM_OPTS = [
  { id: 'damage', label: '① 피해 1' },
  { id: 'nododge', label: '② 빗나감!으로 회피 불가' },
  { id: 'nocover', label: '③ 엄폐 무시' },
  { id: 'discard', label: '④ 명중하면 손패 1장 무작위 버림' },
  { id: 'drain', label: '⑤ AP 1 흡수' },
  { id: 'range', label: '⑥ 사정거리 무시' },
]
function askBeam(ctx, i, t, picked) {
  const p = ctx.s.players[i]
  const left = (p.ap ?? 0) >= 1 ? BEAM_OPTS.filter((o) => !picked.includes(o.id) && o.id !== 'range') : []
  const opts = [...left.map((o) => ({ id: o.id, label: o.label })), ...(picked.length ? [{ id: 'fire', label: `빔! 발사 (AP ${picked.length})` }] : [])]
  if (!left.length) return fireBeam(ctx, i, t, picked)
  ctx.s.pending.push({ type: 'choice', id: nextId(ctx), player: i, kind: 'arisu_beam', prompt: `빛이여!: 빔!에 붙일 효과를 고르세요 (AP 1씩, 남은 AP ${p.ap}).`, options: opts, target: t, picked })
}
export function fireBeam(ctx, i, t, picked) {
  const s = ctx.s
  const has = (k) => picked.includes(k)
  const names = BEAM_OPTS.filter((o) => has(o.id)).map((o) => o.label).join(' · ')
  log(ctx, `${nameOf(ctx, i)} 빛이여! → ${nameOf(ctx, t)}: ${names} (AP ${picked.length})`, { t: 'ability', player: i, target: t })
  // ⑤ AP 흡수는 명중과 상관없이 쏠 때
  if (has('drain')) {
    const tp = s.players[t]
    if ((tp.ap ?? 0) > 0) {
      tp.ap -= 1
      gainAp(ctx, i, 1)
      log(ctx, `${nameOf(ctx, i)} ${nameOf(ctx, t)}의 AP 1을 흡수합니다.`, { t: 'refresh', player: i, target: t })
    }
  }
  if (declareAttack(ctx, i))
    s.pending.push(
      newAttack(ctx, i, t, {
        bang: true,
        beam: true,
        label: '빔!',
        noDamage: !has('damage'),
        noDodge: has('nododge'),
        noCover: has('nocover'),
        onHit: has('discard') ? ['beam_discard'] : [],
      }),
    )
}
export const ARISU_CHOICES = {
  arisu_beam(ctx, item, option) {
    const i = item.player
    const p = ctx.s.players[i]
    if (option === 'fire') return fireBeam(ctx, i, item.target, item.picked)
    if (!BEAM_OPTS.some((o) => o.id === option) || item.picked.includes(option) || (p.ap ?? 0) < 1) return askBeam(ctx, i, item.target, item.picked)
    p.ap -= 1
    askBeam(ctx, i, item.target, [...item.picked, option])
  },
}

export const EX = {
  shiroko: {
    timing: 'turn',
    target: 'none',
    validate(ctx) {
      if (!inPile(ctx, 'bond-drone-attack')) fail('결속 더미에 공격 드론이 없습니다.')
    },
    // 드론 소환: 결속 더미에서 공격 드론 2장 (남은 만큼)
    resolve(ctx, i) {
      let n = 0
      for (let k = 0; k < 2; k++) {
        const copyId = takeFromPile(ctx, 'bond-drone-attack')
        if (!copyId) break
        ctx.s.players[i].inPlay.push(copyId)
        ctx.s.placed = { ...(ctx.s.placed ?? {}), [copyId]: ctx.s.turn.number }
        n++
      }
      log(ctx, `${nameOf(ctx, i)} 앞에 공격 드론 ${n}장을 놓습니다.`, { t: 'place', player: i, target: i })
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
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '벌을 줄 시간이에요~♣', volley: true })))
    },
  },

  // 전술 진압: 사정거리 안의 최대 2명에게 해킹 효과 + 혼란 (피해 없음). 첫 대상은 action.target, 두 번째는 고르기로
  hoshino: {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      // 두 번째 대상 고르기를 먼저 올려, 첫 대상의 버릴 카드 고르기가 먼저 처리되게 한다
      askHoshinoSecond(ctx, i, action.target)
      hoshinoStrike(ctx, i, action.target)
    },
  },

  aru: {
    ...bangEx('하드보일드 샷'),
    // 하드보일드 샷: 뱅! — 명중하면 대상의 양옆 중 1명에게 피해 1 (attack.js aru_side)
    resolve(ctx, i, action) {
      if (!declareAttack(ctx, i)) return
      ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '하드보일드 샷', onHit: ['aru_side'] }))
    },
  },

  // 패닉 브링어: 뱅! — 명중하면 공포. 이미 공포 상태면 공포를 버리고 피해 1 추가
  kayoko: bangEx('패닉 브링어', ['panic']),

  hina: {
    timing: 'turn',
    target: 'none',
    variant: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-destroyer') ? 1 : 0),
    // 재장전: AP를 모두 쓴다 (X, 최소 3)
    cost: (ctx, i, ap) => (ap === 'X' ? Math.max(3, ctx.s.players[i].ap ?? 0) : ap),
    validate(ctx, i) {
      if (this.variant(ctx, i) === 0 && !inPile(ctx, 'bond-destroyer')) fail('결속 더미에 종막: 디스트로이어가 없습니다.')
      if (this.variant(ctx, i) === 1 && !readyInPlay(ctx, i, 'bond-destroyer').length) fail('종막: 디스트로이어가 소진되어 있습니다.')
    },
    resolve(ctx, i, action) {
      const s = ctx.s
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
      // 재장전: 쓴 AP(X)만큼 뽑는다. 이번 차례에는 손패 제한이 없다
      const n = drawTo(ctx, i, action.apSpent ?? 0)
      log(ctx, `${nameOf(ctx, i)} 재장전: 카드 ${n}장을 뽑습니다. 이번 차례에는 손패 제한이 없습니다.`, { t: 'draw', player: i, count: n })
      s.turn.noHandLimit = true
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
    timing: 'turn',
    target: 'none',
    // AP를 모두 쓴다 (X, 최소 1)
    cost: (ctx, i, ap) => (ap === 'X' ? Math.max(1, ctx.s.players[i].ap ?? 0) : ap),
    validate() {},
    // Q.E.D: 덱 위 X장을 보고 원하는 만큼 가져온다. 가져오지 않은 수만큼 보호막, 나머지는 원하는 순서로 덱 위에 (pending.js yuuka_qed)
    resolve(ctx, i, action) {
      const revealed = []
      for (let k = 0; k < (action.apSpent ?? 3); k++) {
        const c = drawCard(ctx)
        if (c) revealed.push(c)
      }
      if (!revealed.length) return
      log(ctx, `${nameOf(ctx, i)} Q.E.D: 덱 위 ${revealed.length}장을 봅니다.`, { t: 'ability', player: i })
      askYuukaQed(ctx, i, { revealed, taken: 0, top: [], phase: 'take' })
    },
  },

  // 뭐야? 죽고 싶냐?: 사정거리 안 1명에게 분노 수만큼 뱅!. 매번 주사위 1개 — 짝수가 아니면 빗나감 (attack.js neruShot).
  // 매번 분노 패시브로 뱅!을 찾고, 그 플레이어가 쓰러지면 분노를 모두 없앤다. 분노는 그대로 남는다
  neru: {
    timing: 'turn',
    target: 'inRange',
    validate(ctx, i, action) {
      if (!ctx.s.players[i].fury) fail('분노가 없습니다.')
      requireInRange(ctx, i, action)
    },
    resolve(ctx, i, action) {
      const fury = ctx.s.players[i].fury ?? 0
      if (!declareAttack(ctx, i)) return
      pushInOrder(
        ctx,
        Array.from({ length: fury }, (_, k) => newAttack(ctx, i, action.target, { bang: true, label: '뭐야? 죽고 싶냐?', neruShot: k + 1 })),
      )
    },
  },

  // 직감: 내 앞의 행운이 3장이 될 때까지 가져와 놓고 주사위 1개 — 홀수면 카드 1장, 짝수면 2장. 이번 차례에는 손패 제한이 없다
  asuna: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const s = ctx.s
      const p = s.players[i]
      let n = 0
      while (p.inPlay.filter((c) => cardOf(ctx.db, c)?.id === 'bond-luck').length < 3) {
        const copyId = takeFromPile(ctx, 'bond-luck')
        if (!copyId) break
        p.inPlay.push(copyId)
        n++
      }
      if (n) log(ctx, `${nameOf(ctx, i)} 앞에 행운 ${n}장을 놓습니다.`, { t: 'place', player: i })
      const [v] = rollDice(ctx, i, 1, '직감', (d) => (isEven(d[0]) ? '2장' : '1장'), (d) => isEven(d[0]))
      const got = drawTo(ctx, i, isEven(v) ? 2 : 1)
      log(ctx, `${nameOf(ctx, i)} 카드 ${got}장을 뽑습니다. 이번 차례에는 손패 제한이 없습니다.`, { t: 'draw', player: i, count: got })
      s.turn.noHandLimit = true
    },
  },
  // 아르바이트!: 알바비(녹색 결속 카드, 버려서 3장 뽑기)를 앞에 놓는다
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

  // 페인트볼 마킹: 나를 제외한 모두에게 피해 없는 뱅!. 명중한 플레이어마다 마키의 능력(카드 1장 소진) + 표식 상태 카드
  maki: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      if (!declareAttack(ctx, i)) return
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '페인트볼 마킹', onHit: ['maki', 'mark'], noDamage: true })))
    },
  },

  // 깨어나라, 슈퍼노바!: 슈퍼노바를 장착하고 보호막 3. 장착하고 있으면 빛이여! (AP X: 빔!에 붙일 효과를 AP 1마다 하나씩 고른다)
  arisu: {
    timing: 'turn',
    variant: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-supernova') ? 1 : 0),
    targetOf(ctx, i) {
      return this.variant(ctx, i) === 1 ? 'any' : 'none'
    },
    // 빛이여!의 AP는 효과를 고를 때마다 1씩 낸다
    cost: (ctx, i, ap) => (hasCardInPlay(ctx, i, 'bond-supernova') ? 0 : ap),
    costLabelOf: (ctx, i) => (hasCardInPlay(ctx, i, 'bond-supernova') ? 'X' : null),
    validate(ctx, i, action) {
      if (this.variant(ctx, i) === 0) {
        if (!inPile(ctx, 'bond-supernova')) fail('결속 더미에 빛의 검: 슈퍼노바가 없습니다.')
        return
      }
      if (!readyInPlay(ctx, i, 'bond-supernova').length) fail('빛의 검: 슈퍼노바가 소진되어 있습니다.')
      const t = requireTarget(ctx, i, action)
      if ((ctx.s.players[i].ap ?? 0) < 1) fail('AP가 부족합니다 (필요 1 이상).')
      if (!inRange(ctx, i, t) && (ctx.s.players[i].ap ?? 0) < 1) fail('사정거리 밖의 대상에게는 ⑥을 붙여야 합니다.')
    },
    resolve(ctx, i, action) {
      const s = ctx.s
      if (this.variant(ctx, i) === 0) {
        const copyId = takeFromPile(ctx, 'bond-supernova')
        const old = equipWeapon(ctx, i, copyId)
        log(ctx, `${nameOf(ctx, i)} 빛의 검: 슈퍼노바를 장착합니다${old ? ` (${cardOf(ctx.db, old).name} 버림)` : ''}.`, { t: 'equip', player: i, copyId })
        const p = s.players[i]
        p.shield = { amount: (p.shield?.amount ?? 0) + 3, turn: s.turn.number }
        log(ctx, `${nameOf(ctx, i)} 보호막 3을 얻습니다.`, { t: 'shield', player: i, amount: 3 })
        return
      }
      const t = action.target
      const picked = []
      // 사정거리 밖이면 ⑥(사정거리 무시)을 먼저 붙인다
      if (!inRange(ctx, i, t)) {
        s.players[i].ap -= 1
        picked.push('range')
      }
      askBeam(ctx, i, t, picked)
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

  // 죽음을 선사하마: 사정거리 안 1명에게 피해량 3의 뱅!
  azusa: {
    ...bangEx('죽음을 선사하마'),
    resolve(ctx, i, action) {
      if (declareAttack(ctx, i)) ctx.s.pending.push(newAttack(ctx, i, action.target, { bang: true, label: '죽음을 선사하마', amount: 3 }))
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
      pushInOrder(ctx, othersInOrder(ctx.s, i).map((t) => newAttack(ctx, i, t, { label: '스위트・파이어', volley: true })))
    },
  },

  natsu: {
    timing: 'turn',
    target: 'anyOrSelf',
    // 이럴 땐 이게 최고지: 그 플레이어를 정화(상태 카드 1장)하고 생명력 1 회복
    validate(ctx, i, action) {
      const t = requireTarget(ctx, i, action, { allowSelf: true })
      const tp = ctx.s.players[t]
      const st = statusCardsOf(ctx, t)
      if (action.targetCard != null && !st.includes(action.targetCard)) fail('없앨 수 없는 카드입니다.')
      if (!st.length && tp.hp >= (isChar(ctx, t, 'haruna') ? Infinity : tp.maxHp)) fail('그 플레이어는 상태 카드가 없고 생명력이 가득 찼습니다.')
    },
    resolve(ctx, i, action) {
      const t = action.target
      const copyId = action.targetCard ?? statusCardsOf(ctx, t)[0]
      if (copyId) {
        log(ctx, `${nameOf(ctx, t)} 정화: ${cardLabel(ctx, copyId)}을(를) 없앱니다.`, { t: 'dispel', player: t, copyId })
        discardFromPlay(ctx, t, copyId)
      }
      heal(ctx, t, 1)
    },
  },

  // 홍화점복: 다른 모든 플레이어의 손패에 홍화 카드를 1장씩 넣는다.
  // 홍화를 손패에서 사용하거나 버리면 그 플레이어가 피해 1 (helpers.discardCard → pending.settle)
  wakamo: {
    timing: 'turn',
    target: 'none',
    validate() {},
    resolve(ctx, i) {
      const got = othersInOrder(ctx.s, i).filter((t) => giveHongwha(ctx, t))
      log(ctx, `${nameOf(ctx, i)} 홍화점복: ${got.map((t) => nameOf(ctx, t)).join(', ')}의 손패에 홍화를 1장씩 넣습니다.`, { t: 'ability', player: i })
    },
  },
}

Object.assign(EX, EX2)

// ── 모모이 「모방은 창작의 어머니」: 플레이 중인 다른 캐릭터 1명의 EX 스킬을 복사해 사용한다 (AP = 그 EX의 비용) ──
// 효과만 베낀다: 스택(분노·소진해 둔 카드 등)은 모모이 자신의 것을 쓰므로 없는 것으로 치고,
// 원래 캐릭터의 결속 카드(드론·디스트로이어·페로로 인형 등)는 가져오지 않는다 (ctx.copying → takeFromPile·inPile).
// 원래 캐릭터의 능력과 연계하는 부분은 isChar 판정이 모모이라 따라오지 않는다.
const asCopy = (ctx) => ({ ...ctx, copying: true })
/** 모모이가 그 캐릭터의 EX를 쓴다면: 정의·블록·비용·대상 방식 (내 차례에 쓰는 EX만) */
function copyInfo(ctx0, i, sh) {
  const ctx = asCopy(ctx0)
  const def = EX[sh]
  if (!def || sh === 'momoi' || def.timing !== 'turn' || def.pickHand || def.freeAction) return null
  const skill = skillCardOf(ctx.db, `char-${sh}`)
  if (!skill?.ex?.length) return null
  const block = skill.ex[Math.min(def.variant ? def.variant(ctx, i) : 0, skill.ex.length - 1)]
  const cost = def.cost ? def.cost(ctx, i, block.ap) : block.ap
  if (typeof cost !== 'number') return null
  return { def, block, cost, target: def.targetOf ? def.targetOf(ctx, i) : def.target }
}
/** 복사한 EX를 쓸 수 있는 대상 조합 */
function copyActions(ctx0, i, info) {
  const ctx = asCopy(ctx0)
  const s = ctx.s
  const base = { type: 'EX', player: i }
  let list = [base]
  if (info.target !== 'none') {
    list = []
    for (const q of s.players) {
      if (!q.alive || (q.index === i && info.target !== 'anyOrSelf')) continue
      const st = info.target === 'anyOrSelf' ? statusCardsOf(ctx, q.index) : []
      if (!st.length) list.push({ ...base, target: q.index })
      for (const c of st) list.push({ ...base, target: q.index, targetCard: c })
    }
  }
  return list.filter((a) => {
    try {
      info.def.validate(ctx, i, a)
      return true
    } catch (e) {
      if (e?.name !== 'RuleError') throw e
      return false
    }
  })
}
/** 지금 복사할 수 있는 캐릭터: [{ seat, sh, info }] */
export function momoiCopyOptions(ctx, i) {
  const p = ctx.s.players[i]
  const out = []
  for (const q of ctx.s.players) {
    if (!q.alive || q.index === i) continue
    const sh = short(ctx, q.index)
    const info = copyInfo(ctx, i, sh)
    if (!info || info.cost > (p.ap ?? 0) || !copyActions(ctx, i, info).length) continue
    out.push({ seat: q.index, sh, info })
  }
  return out
}
function runCopy(ctx, i, info, action) {
  const p = ctx.s.players[i]
  p.ap -= info.cost
  const target = Number.isInteger(action.target) && info.target !== 'none' ? ` → ${nameOf(ctx, action.target)}` : ''
  log(ctx, `${nameOf(ctx, i)} 모방은 창작의 어머니: 「${info.block.name}」${target} (AP ${info.cost})`, { t: 'ability', player: i, target: action.target })
  info.def.resolve(asCopy(ctx), i, { ...action, apSpent: info.cost })
}
EX.momoi = {
  timing: 'turn',
  target: 'none',
  cost: () => 0,
  costLabel: 'X',
  validate(ctx, i) {
    if (!momoiCopyOptions(ctx, i).length) fail('복사해 쓸 수 있는 EX 스킬이 없습니다.')
  },
  resolve(ctx, i) {
    const opts = momoiCopyOptions(ctx, i).map((o) => ({ id: String(o.seat), label: `${nameOf(ctx, o.seat)} — ${o.info.block.name} (AP ${o.info.cost})`, kind: o.info.block.kind }))
    ctx.s.pending.push({ type: 'choice', id: nextId(ctx), player: i, kind: 'momoi_copy', prompt: '모방은 창작의 어머니: 복사할 EX 스킬을 고르세요.', options: opts })
  },
}
registerChoices(ARISU_CHOICES)
registerChoices({
  momoi_copy(ctx, item, option) {
    const i = item.player
    const o = momoiCopyOptions(ctx, i).find((x) => String(x.seat) === option)
    if (!o) return
    const acts = copyActions(ctx, i, o.info)
    if (acts.length === 1 && acts[0].target == null) return runCopy(ctx, i, o.info, acts[0])
    ctx.s.pending.push({
      type: 'choice',
      id: nextId(ctx),
      player: i,
      kind: 'momoi_copy_target',
      prompt: `모방은 창작의 어머니: 「${o.info.block.name}」의 대상을 고르세요.`,
      options: acts.map((a) => ({ id: a.targetCard ? `${a.target}:${a.targetCard}` : String(a.target), label: a.targetCard ? `${nameOf(ctx, a.target)} · ${cardLabel(ctx, a.targetCard)}` : nameOf(ctx, a.target) })),
      copyFrom: o.seat,
      copyKind: o.info.block.kind,
    })
  },
  momoi_copy_target(ctx, item, option) {
    const i = item.player
    const o = momoiCopyOptions(ctx, i).find((x) => x.seat === item.copyFrom)
    if (!o) return
    const [t, tc] = option.split(':')
    const a = copyActions(ctx, i, o.info).find((x) => x.target === Number(t) && (x.targetCard ?? undefined) === (tc ?? undefined))
    if (a) runCopy(ctx, i, o.info, a)
  },
})

/** 정화로 없앨 수 있는 카드: 방해 카드 (은신을 뺀 상태 카드와 감옥·다이너마이트) */
export const statusCardsOf = hindranceCardsOf

/** 지금 쓸 EX 스킬 블록 (히나·아리스는 전용 무기를 장착하면 뒷면 효과) */
export function exInfoOf(ctx, i) {
  const def = EX[short(ctx, i)]
  const skill = skillCardOf(ctx.db, charIdOf(ctx, i))
  if (!def || !skill?.ex?.length) return null
  const idx = def.variant ? def.variant(ctx, i) : 0
  const block = skill.ex[Math.min(idx, skill.ex.length - 1)]
  const target = def.targetOf ? def.targetOf(ctx, i) : def.target
  const cost = def.cost ? def.cost(ctx, i, block.ap) : block.ap
  return { def, block, target, cost, costLabel: def.costLabelOf?.(ctx, i) ?? def.costLabel ?? cost, timing: def.timing, pickHand: !!def.pickHand, freeAction: !!def.freeAction }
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
  const costLabel = info.def.costLabelOf?.(ctx, i) ?? info.costLabel
  log(ctx, `${nameOf(ctx, i)} EX 스킬 「${info.block.name}」${target} (AP ${costLabel})`, { t: 'ex', player: i, target: action.target })
  info.def.resolve(ctx, i, { ...action, apSpent: info.cost })
}

// ── 직접 쓰는 능력 ──
function takeCards(ctx, i, cards, n) {
  const p = ctx.s.players[i]
  if (!Array.isArray(cards) || cards.length !== n || new Set(cards).size !== n) fail(`손패에서 카드 ${n}장을 고르세요.`)
  if (!cards.every((c) => p.hand.includes(c))) fail('손패에 없는 카드입니다.')
}


// 나츠 디저트 타임은 쓰러질 때의 반응이라 damage.js 에 있다
export const ABILITIES = { ...ABILITIES2 }

/** 직접 쓰는 능력 (미도리 스케치로 고른 캐릭터의 능력도) */
export const abilityOf = (ctx, i) => ABILITIES[short(ctx, i)] ?? (short(ctx, i) === 'midori' ? ABILITIES[ctx.s.players[i]?.sketch] : null) ?? null

export function useAbility(ctx, i, action) {
  const a = abilityOf(ctx, i)
  if (!a) fail('직접 쓸 수 있는 능력이 없습니다.')
  a.validate(ctx, i, action)
  a.resolve(ctx, i, action)
}
