/**
 * 차례 진행 (T1~T6)
 *   start : T1 AP 회복·EX 준비, T2 시작 판정(다이너마이트 → 감옥). ADVANCE 로 다음 단계
 *   draw  : T3 카드 2장 뽑기 (DRAW). 뽑은 뒤 ADVANCE 로 메인 페이즈
 *   play  : T4 카드·능력·EX 스킬 사용. END_TURN 으로 T5 버리기 + T6 차례 끝
 * 라운드는 보안관의 차례가 시작할 때 1 늘어난다. 최대 AP = 라운드 + 1 (최대 6).
 */
import { damage } from './damage.js'
import { randomInt } from './rng.js'
import {
  apMax,
  apGainOf,
  becomeStealthed,
  cardLabel,
  cardsLabel,
  cardOf,
  discardCard,
  discardFromPlay,
  drawCard,
  drawTo,
  fail,
  isChar,
  log,
  nameOf,
  nextAlive,
  nextId,
  removeFromHand,
  SCROLL_MAX,
  endHooks,
  removeFromPlay,
  rollDice,
  runCheck,
} from './helpers.js'

/** 판정 결과 목록 적용. 돌려주는 값: { skip: 차례를 건너뛰는지 } */
export function applyOutcomes(ctx, i, copyId, outcomes = []) {
  const s = ctx.s
  const p = s.players[i]
  let skip = false
  for (const o of outcomes) {
    switch (o.do) {
      case 'damage':
        damage(ctx, i, o.amount, null, { cause: cardOf(ctx.db, copyId)?.id })
        break
      case 'discard_self':
        discardFromPlay(ctx, i, copyId)
        break
      case 'pass_left': {
        if (!removeFromPlay(p, copyId)) break
        const to = nextAlive(s, i)
        s.players[to].inPlay.push(copyId)
        log(ctx, `${cardLabel(ctx, copyId)}이(가) ${nameOf(ctx, to)}에게 넘어갑니다.`, { t: 'pass', from: i, to })
        break
      }
      case 'skip_turn':
        skip = true
        break
    }
  }
  return { skip }
}

/** status 카드 중 판정이 필요한 것 (placeOn self = 다이너마이트류 먼저, other_player = 감옥류 나중) */
const statusWithCheck = (placeOn) => (card) =>
  card.equip?.slot === 'status' && card.equip.placeOn === placeOn && card.equip.check?.when === 'turn_start'

/**
 * i 의 차례를 시작한다. T1 AP 회복·EX 준비 → T2 다이너마이트 → 감옥 판정.
 * 전투 불능이 되거나 차례를 건너뛰면 다음 사람으로 넘어간다.
 * 미도리 스케치: T1에서 따라 그릴 캐릭터를 고른 뒤(고르기 항목) T2로 넘어간다 (resumeTurnStart).
 */
export function beginTurn(ctx, i) {
  const s = ctx.s
  for (let guard = 0; guard <= s.players.length * 3 && !s.winner; guard++) {
    const p = s.players[i]
    if (p.role === 'leader') {
      s.round = (s.round ?? 0) + 1
      log(ctx, `━━ 라운드 ${s.round} ━━`, { t: 'round' })
    }
    s.turn = {
      player: i,
      phase: 'start',
      shotsUsed: 0,
      number: (s.turn?.number ?? 0) + 1,
      drawn: false,
      healed: false,
      mustEnd: false,
      caps: {},
      used: {},
    }
    log(ctx, `── ${nameOf(ctx, i)}의 차례 ──`, { t: 'turn_start', player: i })

    // T1
    const before = p.ap ?? 0
    p.ap = Math.min(apMax(ctx), before + apGainOf())
    log(ctx, `${nameOf(ctx, i)} AP +${p.ap - before} (AP ${p.ap}/${apMax(ctx)})`, { t: 'refresh', player: i })
    // 미카 키리에 엘레이손의 무적은 다음 차례가 시작할 때 풀림
    if (p.exInvincible) {
      p.exInvincible = false
      log(ctx, `${nameOf(ctx, i)}의 무적이 풀립니다.`, { t: 'ability', player: i })
    }
    // 은신은 다음 자기 차례가 시작할 때 버린다
    for (const c of p.inPlay.filter((c) => cardOf(ctx.db, c)?.id === 'status-stealth')) {
      discardFromPlay(ctx, i, c)
      log(ctx, `${nameOf(ctx, i)}의 은신 상태가 끝납니다.`, { t: 'status_end', player: i, copyId: c })
    }
    // 미도리 스케치: 다른 캐릭터 1명을 골라 다음 내 차례가 시작할 때까지 그 능력을 쓴다
    if (cardOf(ctx.db, p.character)?.id === 'char-midori') {
      // 이전 차례에 고른 캐릭터는 고를 수 없다
      const prev = p.sketch
      p.sketch = null
      const others = s.players.filter((q) => q.alive && q.index !== i && cardOf(ctx.db, q.character)?.id !== `char-${prev}`)
      if (others.length) {
        s.pending.push({
          type: 'choice',
          id: nextId(ctx),
          player: i,
          kind: 'midori_sketch',
          prompt: '스케치: 다음 내 차례가 시작할 때까지 능력을 쓸 캐릭터를 고르세요.',
          options: others.map((q) => ({ id: String(q.index), label: nameOf(ctx, q.index) })),
        })
        return
      }
    }
    if (turnChecks(ctx, i)) return
    i = nextAlive(s, i)
  }
}

/** 미도리 스케치를 고른 뒤 T2부터 이어 간다 */
export function resumeTurnStart(ctx, i) {
  if (ctx.s.winner) return
  if (!turnChecks(ctx, i)) beginTurn(ctx, nextAlive(ctx.s, i))
}

/** T2 시작 판정. 이 차례를 계속하면 true, 전투 불능·차례 건너뛰기면 false */
function turnChecks(ctx, i) {
  const s = ctx.s
  const p = s.players[i]
  const bomb = p.inPlay.find((copyId) => statusWithCheck('self')(cardOf(ctx.db, copyId)))
  if (bomb) {
    const card = cardOf(ctx.db, bomb)
    // 아카네 철거 전문: 내가 하는 다이너마이트 판정은 언제나 성공한다 (터지지 않고 다음 플레이어에게)
    if (isChar(ctx, i, 'akane')) {
      log(ctx, `${nameOf(ctx, i)} 철거 전문: ${card.name} 판정에 성공합니다.`, { t: 'ability', player: i })
      applyOutcomes(ctx, i, bomb, card.equip.check.onMiss)
    } else {
      // 폭탄은 조건에 맞으면 터지므로 맞지 않기를 바란다
      const ok = runCheck(ctx, i, card.equip.check, card.name, { want: !card.equip.check.onMatch.some((o) => o.do === 'damage') })
      applyOutcomes(ctx, i, bomb, ok ? card.equip.check.onMatch : card.equip.check.onMiss)
    }
    if (s.winner) return true
    if (!p.alive) return false
  }

  const jail = p.inPlay.find((copyId) => statusWithCheck('other_player')(cardOf(ctx.db, copyId)))
  if (jail) {
    const card = cardOf(ctx.db, jail)
    // 와카모 칠수인의 탈옥: 감옥 판정 없이 언제나 탈출
    const wakamo = isChar(ctx, i, 'wakamo')
    if (wakamo) log(ctx, `${nameOf(ctx, i)} 칠수인의 탈옥: ${card.name}에서 탈출합니다.`, { t: 'ability', player: i })
    const ok = wakamo || runCheck(ctx, i, card.equip.check, card.name)
    if (s.winner) return true
    if (!p.alive) return false
    const { skip } = applyOutcomes(ctx, i, jail, ok ? card.equip.check.onMatch : card.equip.check.onMiss)
    if (skip) {
      log(ctx, `${nameOf(ctx, i)} ${card.name} 상태라 이번 차례를 건너뜁니다.`, { t: 'skip', player: i })
      expireTimed(ctx, i)
      return false
    }
  }
  return true
}

/** 단계 넘기기: start → draw → play */
export function advance(ctx, i) {
  const t = ctx.s.turn
  if (t.phase === 'start') {
    t.phase = 'draw'
    log(ctx, `${nameOf(ctx, i)} 드로우 페이즈`, { t: 'phase', player: i, phase: 'draw' })
    return
  }
  if (t.phase === 'draw') {
    if (!t.drawn) fail('먼저 카드를 뽑아야 합니다.')
    // 세리카 대책위원회의 회계: 카드 뽑기 단계가 끝나면 1장 더
    if (isChar(ctx, i, 'serika')) {
      const n = drawTo(ctx, i, 1)
      if (n) log(ctx, `${nameOf(ctx, i)} 대책위원회의 회계: 카드 1장을 더 뽑습니다.`, { t: 'draw', player: i, count: n })
    }
    t.phase = 'play'
    log(ctx, `${nameOf(ctx, i)} 메인 페이즈`, { t: 'phase', player: i, phase: 'play' })
    return
  }
  fail('지금은 넘길 단계가 없습니다.')
}

/**
 * T3 카드 뽑기.
 *   opts.from      : 시로코 — 첫 장을 그 플레이어의 손패에서 무작위로
 * 유우카는 덱 위 3장을 보고 2장을 고른다 (고르기 항목을 올림).
 */
export function drawPhase(ctx, i, opts = {}) {
  const s = ctx.s
  const p = s.players[i]
  if (s.turn.drawn) fail('이미 카드를 뽑았습니다.')

  if (opts.from != null) {
    if (!isChar(ctx, i, 'shiroko')) fail('다른 플레이어의 손패에서 뽑을 수 없습니다.')
    const t = opts.from
    const tp = s.players[t]
    if (!tp || t === i || !tp.alive) fail('손패를 가져올 플레이어를 고르세요.')
    if (!tp.hand.length) fail('그 플레이어는 손패가 없습니다.')
  }
  s.turn.drawn = true

  if (isChar(ctx, i, 'yuuka') && opts.from == null) {
    const revealed = []
    for (let k = 0; k < 3; k++) {
      const c = drawCard(ctx)
      if (c) revealed.push(c)
    }
    if (revealed.length >= 3) {
      log(ctx, `${nameOf(ctx, i)} 최적해 도출: 덱 위 3장을 봅니다.`, { t: 'ability', player: i })
      s.pending.push({
        type: 'choice',
        id: nextId(ctx),
        player: i,
        kind: 'yuuka_draw',
        prompt: '최적해 도출: 덱 위에 되돌릴 카드 1장을 고르세요 (나머지 2장을 가져옵니다).',
        revealed,
        options: revealed.map((copyId) => ({ id: copyId, label: cardLabel(ctx, copyId), copyId })),
      })
    } else {
      p.hand.push(...revealed)
      log(ctx, `${nameOf(ctx, i)} 카드 ${revealed.length}장을 뽑습니다.`, { t: 'draw', player: i, count: revealed.length })
    }
  } else if (isChar(ctx, i, 'miyu') && opts.from == null) {
    // 미유 노숙 생활: 덱 대신 버린 더미에서 가져온다 (버린 더미에 카드가 없으면 덱에서)
    let fromPile = 0
    let n = 0
    for (let k = 0; k < 2; k++) {
      if (s.discard.length) {
        p.hand.push(s.discard.pop())
        fromPile++
        n++
      } else n += drawTo(ctx, i, 1)
    }
    log(ctx, `${nameOf(ctx, i)} 노숙 생활: ${fromPile ? `버린 더미에서 ${fromPile}장` : ''}${fromPile && n > fromPile ? ', ' : ''}${n > fromPile ? `덱에서 ${n - fromPile}장` : ''}을 가져옵니다.`, { t: 'draw', player: i, count: n })
  } else if (isChar(ctx, i, 'nonomi') && opts.from == null) {
    const n = drawTo(ctx, i, 3)
    log(ctx, `${nameOf(ctx, i)} 골드 카드: 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
  } else {
    let n = 0
    if (opts.from != null) {
      const tp = s.players[opts.from]
      const k = randomInt(ctx.s, tp.hand.length)
      p.hand.push(tp.hand.splice(k, 1)[0])
      log(ctx, `${nameOf(ctx, i)} 은행을 털자: ${nameOf(ctx, opts.from)}의 손패에서 1장을 가져옵니다.`, { t: 'steal', player: i, target: opts.from })
      n = 1 + drawTo(ctx, i, 1)
    } else n = drawTo(ctx, i, 2)
    log(ctx, `${nameOf(ctx, i)} 카드 ${n}장을 뽑습니다.`, { t: 'draw', player: i, count: n })
  }

}

/** T6: 다음 자기 차례가 끝나면 사라지는 것들 (혼란·공포, 보호막, 소진된 카드). 소진된 EX 스킬은 차례가 끝나면 준비된다 */
export function expireTimed(ctx, i) {
  const s = ctx.s
  const p = s.players[i]
  const now = s.turn.number
  if (p.alive && !p.exReady) {
    p.exReady = true
    log(ctx, `${nameOf(ctx, i)} EX 스킬 준비`, { t: 'refresh', player: i })
  }
  for (const x of [...(p.timed ?? [])]) {
    if (x.turn >= now) continue
    log(ctx, `${nameOf(ctx, i)} 앞의 ${cardLabel(ctx, x.copyId)} 상태가 끝납니다.`, { t: 'status_end', player: i, copyId: x.copyId })
    discardFromPlay(ctx, i, x.copyId)
  }
  if (p.shield && p.shield.turn < now) {
    log(ctx, `${nameOf(ctx, i)} 보호막이 사라집니다.`, { t: 'shield', player: i })
    p.shield = null
  }
  const back = (p.flipped ?? []).filter((x) => x.turn < now)
  if (back.length) {
    p.flipped = p.flipped.filter((x) => x.turn >= now)
    log(ctx, `${nameOf(ctx, i)}의 소진된 카드가 다시 앞면이 됩니다 (${cardsLabel(ctx, back.map((x) => x.copyId))}).`, { t: 'flip', player: i })
  }
}

/**
 * 차례가 끝날 때 버려야 하는 장수: T5 손패 정리 (생명력보다 많은 만큼)
 * + 세리카 대책위원회의 회계 (T6, 손패 정리 뒤 남은 손패가 있으면 1장)
 */
export function endDiscardCount(ctx, i) {
  const p = ctx.s.players[i]
  // 아스나 직감을 쓴 차례에는 손패 제한이 없다
  const excess = ctx.s.turn.noHandLimit ? 0 : Math.max(0, p.hand.length - p.hp)
  const account = isChar(ctx, i, 'serika') && p.hand.length - excess > 0 ? 1 : 0
  return { excess, account, total: excess + account }
}

/** 차례 종료. 손패가 현재 생명력보다 많으면 그만큼 (세리카는 1장 더) discard 로 골라 버려야 한다 */
export function endTurn(ctx, i, discard = [], scroll = null) {
  const p = ctx.s.players[i]
  // 이즈나 닌닌!: 손패 정리 전에 손패 1장을 두루마리로 (최대 4장)
  if (scroll != null) {
    if (!isChar(ctx, i, 'izuna')) fail('두루마리를 놓을 수 없습니다.')
    if ((p.stash ?? []).length >= SCROLL_MAX) fail(`두루마리는 최대 ${SCROLL_MAX}장입니다.`)
    if (!p.hand.includes(scroll) || discard.includes(scroll)) fail('두루마리로 놓을 손패를 고르세요.')
    removeFromHand(p, scroll)
    p.stash = [...(p.stash ?? []), { copyId: scroll, turn: ctx.s.turn.number }]
    log(ctx, `${nameOf(ctx, i)} 닌닌!: 손패 1장을 두루마리로 놓습니다 (두루마리 ${p.stash.length}장).`, { t: 'ability', player: i })
  }
  const { excess, account, total } = endDiscardCount(ctx, i)
  if (new Set(discard).size !== discard.length) fail('같은 카드를 두 번 고를 수 없습니다.')
  if (discard.length !== total)
    fail(
      account
        ? `대책위원회의 회계: ${total}장을 골라 버리세요.`
        : excess
          ? `손패가 생명력보다 ${excess}장 많습니다. ${excess}장을 골라 버리세요.`
          : '버릴 카드가 없습니다.',
    )
  for (const copyId of discard) {
    removeFromHand(p, copyId)
    discardCard(ctx, copyId)
  }
  if (excess) log(ctx, `${nameOf(ctx, i)} 손패 ${excess}장을 버립니다 (${cardsLabel(ctx, discard.slice(0, excess))}).`, { t: 'discard', player: i, copyIds: discard.slice(0, excess) })
  if (account) log(ctx, `${nameOf(ctx, i)} 대책위원회의 회계: 카드 1장을 버립니다 (${cardsLabel(ctx, discard.slice(excess))}).`, { t: 'discard', player: i, copyIds: discard.slice(excess) })
  expireTimed(ctx, i)
  // 우이 어둠의 아이?: 내 차례에 카드를 사용하지 않았으면 차례가 끝날 때 은신
  if (isChar(ctx, i, 'ui') && !ctx.s.turn.used?.cardPlayed) becomeStealthed(ctx, i, `${nameOf(ctx, i)} 어둠의 아이?`)
  // 이즈나 닌닌!: 소진해 둔 카드를 준비시킬지 고른다 (고르기가 끝나면 finishEndTurn)
  if (endHooks.izuna?.(ctx, i)) return
  finishEndTurn(ctx, i)
}

/** 차례 끝 마무리: 다음 플레이어의 차례로 */
export function finishEndTurn(ctx, i) {
  if (ctx.s.winner) return
  log(ctx, `${nameOf(ctx, i)} 차례 끝`, { t: 'turn_end', player: i })
  beginTurn(ctx, nextAlive(ctx.s, i))
}
