/** 모모이 「모방은 창작의 어머니」: 모든 캐릭터의 EX를 복사해 써도 오류 없이 끝나고, 결속 카드는 가져오지 않는다 */
import { describe, it, expect } from 'vitest'
import { chooseAction } from '../ai.js'
import { momoiCopyOptions } from '../skills.js'
import { engine, db, deck, newGame, scene, allCards, allPileCards } from './helpers.js'

const ALL = [...db.cardsById.values()].filter((c) => c.type === 'character').map((c) => c.id.replace(/^char-/, ''))
const OTHERS = ALL.filter((c) => c !== 'momoi')

/** 복사 → (대상) 까지 고르고, 나머지 대응은 AI 가 처리. 그 차례가 끝날 때까지 */
function runCopy(s, seat, targetPick = 0) {
  s = engine.apply(s, { type: 'EX', player: 0 })
  const ask = s.pending.at(-1)
  expect(ask.kind).toBe('momoi_copy')
  s = engine.apply(s, { type: 'CHOOSE', player: 0, option: String(seat) })
  if (s.pending.at(-1)?.kind === 'momoi_copy_target') {
    const opts = s.pending.at(-1).options
    s = engine.apply(s, { type: 'CHOOSE', player: 0, option: opts[targetPick % opts.length].id })
  }
  for (let k = 0; k < 400 && !s.winner && s.pending.length; k++) s = engine.apply(s, chooseAction(db, s, engine.actorOf(s)))
  return s
}

describe('모모이 복사 전수 점검', () => {
  for (const ch of OTHERS) {
    it(`${ch} EX 복사`, () => {
      for (const pick of [0, 1, 2]) {
        let s = scene(newGame(5, 11 + pick), { chars: { 0: 'momoi', 1: ch, 2: 'shiroko', 3: 'hina', 4: 'hifumi' }, ap: { 0: 6 } })
        const opt = momoiCopyOptions({ s, db }, 0).find((o) => o.seat === 1)
        if (!opt) continue // 쓸 수 없는 EX (스택이 필요하거나 결속 카드만 가져오는 EX, 반응 EX)
        const pileBonds = allPileCards(s).length
        s = runCopy(s, 1, pick)
        expect(allCards(s)).toHaveLength(80)
        expect(allPileCards(s)).toHaveLength(pileBonds)
        // 모모이 앞에 다른 캐릭터의 결속 카드가 오지 않는다
        expect(s.players[0].inPlay.some((c) => db.copiesById.get(c).card.startsWith('bond-'))).toBe(false)
      }
    })
  }

  it('복사 목록: 결속 카드만 가져오는 EX·스택이 필요한 EX·반응 EX는 빠진다', () => {
    const listed = new Set()
    for (const ch of OTHERS) {
      const s = scene(newGame(5, 11), { chars: { 0: 'momoi', 1: ch, 2: 'shiroko', 3: 'iori', 4: 'yuuka' }, ap: { 0: 6 } })
      if (momoiCopyOptions({ s, db }, 0).some((o) => o.seat === 1)) listed.add(ch)
    }
    // 분노가 필요한 네루, 결속 카드를 꺼내는 것이 효과의 중심인 시로코·히나·히후미·세리카·아리스
    for (const c of ['neru', 'shiroko', 'hina', 'hifumi', 'serika', 'arisu']) expect(listed.has(c), c).toBe(false)
    expect(listed.has('wakamo')).toBe(true)
  })
})
