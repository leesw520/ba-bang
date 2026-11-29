/** 피해·탈락·승리 판정 */
import { alivePlayers, cardOf, drawTo, isLifesaverCard, log, nameOf, removeFromHand } from './helpers.js'

/**
 * i 에게 피해. 체력이 0 이하가 되면 손패의 응급 처치(Beer)로 자동으로 버티고(살아 있는 인원 3명 이상일 때),
 * 부족하면 탈락한다. source = 피해를 준 플레이어 (없으면 null, 예: 시한폭탄)
 */
export function damage(ctx, i, amount, source) {
  const p = ctx.s.players[i]
  if (!p.alive || ctx.s.winner) return
  p.hp -= amount
  log(ctx, `${nameOf(ctx, i)} 체력 −${amount} (남은 체력 ${Math.max(p.hp, 0)}/${p.maxHp})`, {
    t: 'damage',
    player: i,
    amount,
    source,
  })
  if (p.hp > 0) return

  const need = 1 - p.hp
  const savers = p.hand.filter((serial) => isLifesaverCard(cardOf(ctx.db, serial)))
  if (alivePlayers(ctx.s).length > 2 && savers.length >= need) {
    for (const serial of savers.slice(0, need)) {
      removeFromHand(p, serial)
      ctx.s.discard.push(serial)
    }
    p.hp += need
    log(ctx, `${nameOf(ctx, i)} 응급 처치 ${need}장으로 버팁니다 (체력 ${p.hp})`, { t: 'lifesaver', player: i })
    return
  }
  eliminate(ctx, i, source)
}

const ROLE_NAME = { leader: '회장', guard: '호위', outlaw: '불량배', renegade: '배신자' }

export function eliminate(ctx, i, killer) {
  const s = ctx.s
  const p = s.players[i]
  p.alive = false
  p.hp = 0
  p.roleRevealed = true
  s.discard.push(...p.hand, ...p.inPlay)
  p.hand = []
  p.inPlay = []
  log(ctx, `${nameOf(ctx, i)} 탈락! 정체는 ${ROLE_NAME[p.role]}였습니다.`, { t: 'eliminated', player: i, killer })

  if (killer != null && killer !== i && s.players[killer].alive) {
    if (p.role === 'outlaw') {
      const n = drawTo(ctx, killer, 3)
      log(ctx, `${nameOf(ctx, killer)} 불량배 처치 보상으로 카드 ${n}장을 뽑습니다.`, { t: 'reward', player: killer })
    }
    if (p.role === 'guard' && s.players[killer].role === 'leader') {
      const k = s.players[killer]
      s.discard.push(...k.hand, ...k.inPlay)
      k.hand = []
      k.inPlay = []
      log(ctx, `${nameOf(ctx, killer)} 아군(호위)을 처치한 벌로 모든 카드를 버립니다.`, { t: 'penalty', player: killer })
    }
  }
  checkWin(ctx)
}

const TEAM = {
  leader: { roles: ['leader', 'guard'], label: '회장 팀(회장·호위)' },
  outlaw: { roles: ['outlaw'], label: '불량배' },
  renegade: { roles: ['renegade'], label: '배신자' },
}

export function checkWin(ctx) {
  const s = ctx.s
  if (s.winner) return
  const living = alivePlayers(s)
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
