/** 새 게임 만들기: 역할·캐릭터 배정, 체력만큼 카드 분배, 회장부터 시작 */
import { shuffleInPlace } from './rng.js'
import { cardOf, drawTo, fail, log, nameOf } from './helpers.js'
import { beginTurn } from './turn.js'

/**
 * @param db { cardsById, printsBySerial }
 * @param opts { deck, playerCount, seed }
 */
export function createGame(db, { deck, playerCount, seed = Date.now() }) {
  const n = playerCount
  const { min, max } = deck.playerCount
  if (!Number.isInteger(n) || n < min || n > max) fail(`이 덱은 ${min}~${max}명으로 할 수 있습니다.`)
  const kinds = deck.roleSetup?.[n]
  if (!kinds) fail(`덱에 ${n}인 역할 구성(roleSetup)이 없습니다.`)

  const s = {
    version: 1,
    seed: seed >>> 0,
    rng: seed >>> 0 || 1,
    deckId: deck.id,
    players: [],
    deck: [],
    discard: [],
    pending: [],
    turn: null,
    winner: null,
    log: [],
  }
  const ctx = { s, db }

  // 역할: 인원 구성에 맞는 역할 카드를 골라 섞는다
  const pool = [...deck.roles]
  const roleSerials = kinds.map((kind) => {
    const idx = pool.findIndex((serial) => cardOf(db, serial)?.roleKind === kind)
    if (idx < 0) fail(`역할 카드가 부족합니다: ${kind}`)
    return pool.splice(idx, 1)[0]
  })
  shuffleInPlace(s, roleSerials)

  // 캐릭터: 섞어서 1장씩
  const characters = shuffleInPlace(s, [...deck.characters]).slice(0, n)

  s.players = roleSerials.map((roleSerial, index) => {
    const role = cardOf(db, roleSerial).roleKind
    const maxHp = cardOf(db, characters[index]).hp + (role === 'leader' ? 1 : 0)
    return {
      index,
      roleCard: roleSerial,
      role,
      roleRevealed: role === 'leader',
      character: characters[index],
      maxHp,
      hp: maxHp,
      hand: [],
      inPlay: [],
      alive: true,
    }
  })

  s.deck = shuffleInPlace(s, [...deck.playCards])
  for (const p of s.players) drawTo(ctx, p.index, p.hp)

  const leader = s.players.find((p) => p.role === 'leader').index
  log(ctx, `게임 시작 — ${n}명, 시드 ${s.seed}. 회장은 ${nameOf(ctx, leader)}입니다.`, { t: 'setup' })
  beginTurn(ctx, leader)
  return s
}
