/**
 * 시드 고정 난수 (mulberry32). 상태에 정수 하나만 저장하므로 직렬화·재현이 쉽다.
 * 같은 시드 + 같은 행동 순서 = 항상 같은 게임.
 */
export function nextRandom(seed) {
  const t = (seed + 0x6d2b79f5) | 0
  let r = Math.imul(t ^ (t >>> 15), 1 | t)
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
  return [((r ^ (r >>> 14)) >>> 0) / 4294967296, t]
}

/** 상태(s.rng)를 한 단계 진행하고 0 이상 1 미만의 수를 돌려준다 */
export function random(s) {
  const [value, next] = nextRandom(s.rng)
  s.rng = next
  return value
}

/** 배열을 제자리에서 섞는다 (Fisher–Yates) */
export function shuffleInPlace(s, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
