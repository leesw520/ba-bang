/**
 * EX 스킬 흐름 분석 (AI_SIM=1 일 때만).
 * 캐릭터 고르기 쏠림(무법자가 와카모를 고르는 등)을 없애려고 캐릭터를 돌려 가며 강제로 배정하고,
 * 와카모·네루는 매 판 넣는다. 캐릭터마다 다음을 센다.
 *   - 역할 보정 승률: 그 역할의 평균 승률을 기대값으로 두고 실제로 몇 판 더(덜) 이겼는지
 *   - EX: 판당 사용 횟수, EX 피해(와카모는 홍화점복 예약 피해 포함), EX로 쓰러뜨림, 그중 보안관
 *   - 보안관이 EX 한 번에 쓰러진 판
 */
import { it } from 'vitest'
import { chooseAction } from '../../ai.js'
import { engine, db, deck } from '../helpers.js'
import { save } from './runner.js'

const CHARS = [...db.cardsById.values()].filter((c) => c.type === 'character').map((c) => c.id)
const OTHERS = CHARS.filter((c) => c !== 'char-wakamo' && c !== 'char-neru')
const charCopy = (id) => [...db.copiesById.values()].find((c) => c.card === id).copyId
const shortOf = (s, i) => db.copiesById.get(s.players[i].character).card.replace('char-', '')

it.skipIf(!process.env.AI_SIM)('exflow', () => {
  const games = Number(process.env.AI_SIM_GAMES ?? 300)
  const level = process.env.AI_SIM_LEVEL ?? 'advanced'
  const st = {}
  const roleTot = {}
  // 홍화: 넣은 장수 / 사용 / 피해 / 그 피해로 탈락 / 넣은 대상이 와카모의 적·아군
  const hw = { given: 0, used: 0, dmg: 0, kills: 0, dmgFoe: 0, dmgAlly: 0 }
  const S = (k) => (st[k] ??= { n: 0, win: 0, exp: 0, ex: 0, exDmg: 0, exKill: 0, exKillLeader: 0, roles: {}, exOnLeader: 0, firstExRound: [] })
  for (let k = 0; k < games; k++) {
    const seed = 52000 + k * 7741
    const n = 4 + (k % 4)
    const c = engine.characterCandidates({ deck, playerCount: n, seed })
    let s = engine.newGame({ deck, playerCount: n, seed, picks: Object.fromEntries(c.candidates.map((l, i) => [i, l[0]])) })
    s.players.forEach((p, i) => (p.character = charCopy(OTHERS[(k * 5 + i * 7) % OTHERS.length])))
    s.players[k % n].character = charCopy('char-wakamo')
    s.players[(k + 2) % n].character = charCopy('char-neru')
    const opts = { level }
    for (let t = 0; t < 3000 && !s.winner; t++) s = engine.apply(s, chooseAction(db, s, engine.actorOf(s), undefined, opts))
    if (!s.winner) continue
    const won = new Set(s.winner.players)
    for (const p of s.players) {
      roleTot[`${n}:${p.role}`] ??= [0, 0]
      roleTot[`${n}:${p.role}`][1]++
      if (won.has(p.index)) roleTot[`${n}:${p.role}`][0]++
    }
    s._won = won
    s._n = n
    // 로그 훑기: EX 구간 / 와카모 차례 시작 구간(홍화점복)
    let exBy = null
    let startOf = null
    const leader = s.players.find((p) => p.role === 'leader').index
    const wk = s.players.find((p) => shortOf(s, p.index) === 'wakamo').index
    const sideOf = (r) => (r === 'leader' || r === 'guard' ? 'L' : r)
    const foe = (j) => sideOf(s.players[j].role) !== sideOf(s.players[wk].role) || s.players[wk].role === 'renegade'
    let lastHw = null
    for (const e of s.log) {
      if (e.t === 'play' && /홍화를 사용합니다/.test(e.msg ?? '')) hw.used++
      if (e.t === 'ability' && /홍화: 피해 1/.test(e.msg ?? '')) {
        hw.dmg++
        lastHw = e.player
        if (foe(e.player)) hw.dmgFoe++
        else hw.dmgAlly++
        continue
      }
      if (e.t === 'eliminated' && e.player === lastHw && e.killer == null) hw.kills++
      if (e.t !== 'damage' && e.t !== 'hp') lastHw = null
      if (e.t === 'ex') {
        exBy = e.player
        const r = S(shortOf(s, e.player))
        r.ex++
        if (e.target === leader) r.exOnLeader++
        continue
      }
      if (e.t === 'ability' && /홍화점복/.test(e.msg ?? '')) {
        exBy = e.player
        continue
      }
      if (e.t === 'turn_start') {
        exBy = null
        startOf = e.player
        continue
      }
      // EX 처리 중에 생기는 능력·카드 기록(준코 생명력 잃음, 하루카·슌의 뱅! 등)은 EX 구간으로 둔다
      if (e.t === 'phase' || e.t === 'turn_end' || (e.t === 'play' && e.player !== exBy)) {
        exBy = null
        if (e.t !== 'turn_end') startOf = null
      }
      const by = exBy ?? (startOf != null && shortOf(s, startOf) === 'wakamo' ? startOf : null)
      if (by == null) continue
      if (e.t === 'damage' && e.source === by && e.player !== by) S(shortOf(s, by)).exDmg += e.amount
      if (e.t === 'eliminated' && e.killer === by && e.player !== by) {
        S(shortOf(s, by)).exKill++
        if (e.player === leader) S(shortOf(s, by)).exKillLeader++
      }
    }
    // 넣은 장수: EX 1번에 살아 있던 다른 플레이어 수 (로그 대상 대신 계산)
    for (const e of s.log) if (e.t === 'ability' && /손패에 홍화를 1장씩/.test(e.msg ?? '')) {
      const n2 = (e.msg.match(/, /g) ?? []).length + 1
      hw.given += n2
    }
    for (const p of s.players) {
      const r = S(shortOf(s, p.index))
      r.n++
      r.roles[p.role] = (r.roles[p.role] ?? 0) + 1
      if (won.has(p.index)) r.win++
    }
    st._games = (st._games ?? []).concat([{ n, roles: s.players.map((p) => [shortOf(s, p.index), p.role, won.has(p.index)]) }])
  }
  // 기대 승률 = 같은 인원·역할의 평균
  for (const g of st._games) for (const [ch, role] of g.roles) {
    const [w, t] = roleTot[`${g.n}:${role}`]
    S(ch).exp += w / t
  }
  delete st._games
  const rows = Object.entries(st)
    .map(([ch, r]) => ({
      ch,
      n: r.n,
      win: +(r.win / r.n).toFixed(2),
      edge: +((r.win - r.exp) / r.n).toFixed(3),
      exPerGame: +(r.ex / r.n).toFixed(2),
      exDmgPerUse: r.ex ? +(r.exDmg / r.ex).toFixed(2) : 0,
      exKillPerGame: +(r.exKill / r.n).toFixed(2),
      exKillLeader: r.exKillLeader,
      exOnLeader: r.exOnLeader,
      roles: r.roles,
    }))
    .sort((a, b) => b.edge - a.edge)
  for (const r of rows) console.log(JSON.stringify(r))
  console.log('HONGWHA ' + JSON.stringify(hw))
  save(`exflow-${level}`, rows)
}, 7_200_000)
