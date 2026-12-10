/** 새 게임 만들기: 역할·캐릭터 배정, 생명력만큼 카드 분배, 결속 더미 준비, 보안관부터 시작 */
import { shuffleInPlace } from './rng.js'
import { cardOf, drawTo, fail, log, nameOf, takeFromPile } from './helpers.js'
import { beginTurn } from './turn.js'

/**
 * @param db { cardsById, copiesById }
 * @param opts { deck, playerCount, seed, picks? }
 *   picks : { [자리 번호]: 캐릭터 사본 id } — 캐릭터 고르기를 했을 때. 각 자리는 자기 후보(characterCandidates) 중에서 고른다.
 *           고르지 않은 자리는 후보의 첫 번째. picks 가 없으면 예전처럼 섞어서 1장씩.
 */
export function createGame(db, { deck, playerCount, seed = Date.now(), picks }) {
  const n = playerCount
  const s = {
    version: 2,
    seed: seed >>> 0,
    rng: seed >>> 0 || 1,
    deckId: deck.id,
    players: [],
    deck: [],
    discard: [],
    bondPile: [...(deck.bonds ?? [])],
    round: 0,
    seq: 0,
    placed: {},
    pending: [],
    turn: null,
    winner: null,
    log: [],
  }
  const ctx = { s, db }

  const { roleCopies, shuffled } = dealRolesAndCharacters(db, { deck, playerCount: n, seed }, s)

  // 캐릭터: 섞어서 1장씩 (캐릭터 고르기를 했으면 자리마다 후보 중 고른 것)
  let characters = shuffled.slice(0, n)
  if (picks) {
    const cands = candidatesFrom(shuffled, n, deck.characterChoices ?? CHARACTER_CHOICES)
    characters = cands.map((list, i) => {
      const pick = picks[i]
      if (pick == null) return list[0]
      if (!list.includes(pick)) fail(`P${i + 1}의 캐릭터 후보가 아닙니다: ${pick}`)
      return pick
    })
  }

  s.players = roleCopies.map((roleCopy, index) => {
    const role = cardOf(db, roleCopy).roleKind
    const maxHp = cardOf(db, characters[index]).hp + (role === 'leader' ? 1 : 0)
    return {
      index,
      roleCard: roleCopy,
      role,
      roleRevealed: role === 'leader',
      character: characters[index],
      maxHp,
      hp: maxHp,
      hand: [],
      inPlay: [],
      alive: true,
      ap: 0, // AP는 EX 스킬에만 쓴다. 차례마다 +1, 생명력을 잃으면 +1
      exReady: false, // 첫 차례가 끝나면 준비된다
      fury: 0,
      shield: null,
      timed: [],
      flipped: [],
      stash: [],
    }
  })

  s.deck = shuffleInPlace(s, [...deck.playCards])
  for (const p of s.players) drawTo(ctx, p.index, p.hp)
  // 호시노 대책위원장의 방패: 방탄 방패를 장착하고 시작 / 히후미 페로로 님이 지켜 줘요: 페로로 인형 1장을 놓고 시작
  const START_BOND = { 'char-hoshino': 'bond-hoshino-shield', 'char-hifumi': 'bond-peroro' }
  for (const p of s.players) {
    const bond = START_BOND[cardOf(db, p.character)?.id]
    if (!bond) continue
    const copyId = takeFromPile(ctx, bond)
    if (copyId) p.inPlay.push(copyId)
  }

  // 슌 모두 집중하세요!: 게임을 시작할 때 AP 2를 더 받는다
  for (const p of s.players) if (cardOf(db, p.character)?.id === 'char-shun') p.ap += 2

  const leader = s.players.find((p) => p.role === 'leader').index
  log(ctx, `게임 시작 — ${n}명, 시드 ${s.seed}. 보안관은 ${nameOf(ctx, leader)}입니다.`, { t: 'setup' })
  beginTurn(ctx, leader)
  return s
}

/** 캐릭터 고르기에서 자리마다 받는 후보 수 (원작은 2장 중 1장) */
export const CHARACTER_CHOICES = 3

function candidatesFrom(shuffled, n, k) {
  const per = Math.max(1, Math.min(k, Math.floor(shuffled.length / n)))
  return Array.from({ length: n }, (_, i) => shuffled.slice(i * per, i * per + per))
}

/**
 * 캐릭터 고르기 화면용: 같은 덱·인원·시드로 게임을 만들 때 각 자리가 받는 캐릭터 후보와 역할.
 * 역할은 캐릭터보다 먼저 정해지므로 무엇을 고르든 바뀌지 않는다.
 * @returns {{ roles: string[], roleCards: string[], candidates: string[][] }}
 */
export function characterCandidates(db, { deck, playerCount, seed }) {
  const { roleCopies, shuffled } = dealRolesAndCharacters(db, { deck, playerCount, seed })
  return {
    roles: roleCopies.map((c) => cardOf(db, c).roleKind),
    roleCards: roleCopies,
    candidates: candidatesFrom(shuffled, playerCount, deck.characterChoices ?? CHARACTER_CHOICES),
  }
}

/** 역할 섞기 → 캐릭터 섞기 (createGame 과 characterCandidates 가 같은 순서로 난수를 쓰도록 한 곳에서) */
function dealRolesAndCharacters(db, { deck, playerCount: n, seed }, s = { rng: (seed >>> 0) || 1 }) {
  const { min, max } = deck.playerCount
  if (!Number.isInteger(n) || n < min || n > max) fail(`이 덱은 ${min}~${max}명으로 할 수 있습니다.`)
  const kinds = deck.roleSetup?.[n]
  if (!kinds) fail(`덱에 ${n}인 역할 구성(roleSetup)이 없습니다.`)
  const pool = [...deck.roles]
  const roleCopies = kinds.map((kind) => {
    const idx = pool.findIndex((copyId) => cardOf(db, copyId)?.roleKind === kind)
    if (idx < 0) fail(`역할 카드가 부족합니다: ${kind}`)
    return pool.splice(idx, 1)[0]
  })
  shuffleInPlace(s, roleCopies)
  const shuffled = shuffleInPlace(s, [...deck.characters])
  return { roleCopies, shuffled }
}
