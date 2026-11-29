/**
 * 시드 고정 난수 (mulberry32). 상태에 정수 하나만 저장하므로 직렬화·재현이 쉽다.
 * 같은 시드 + 같은 행동 순서 = 항상 같은 게임.
 *
 * 정수 뽑기(randomInt)는 32비트 정수를 그대로 쓰고, 나누어떨어지지 않는 끝부분은 버리고 다시 뽑는다(거부 샘플링).
 * 2^32 은 6으로 나누어떨어지지 않아서, 그냥 나머지(% 6)나 floor(실수 × 6)를 쓰면 아주 미세하게(약 10억분의 1)
 * 일부 눈이 더 나온다. 끝부분을 버리면 모든 눈이 정확히 같은 개수의 정수에 대응해 완전히 고르게 나온다.
 */
const UINT32 = 4294967296 // 2^32

/** 시드 → [다음 32비트 부호 없는 정수, 다음 시드] */
export function nextUint32(seed) {
  const t = (seed + 0x6d2b79f5) | 0
  let r = Math.imul(t ^ (t >>> 15), 1 | t)
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
  return [(r ^ (r >>> 14)) >>> 0, t]
}

/** 시드 → [0 이상 1 미만의 수, 다음 시드] */
export function nextRandom(seed) {
  const [u, next] = nextUint32(seed)
  return [u / UINT32, next]
}

/** 상태(s.rng)를 한 단계 진행하고 32비트 정수를 돌려준다 */
function uint32(s) {
  const [u, next] = nextUint32(s.rng)
  s.rng = next
  return u
}

/** 상태(s.rng)를 한 단계 진행하고 0 이상 1 미만의 수를 돌려준다 (확률 비교용. 정수가 필요하면 randomInt) */
export function random(s) {
  return uint32(s) / UINT32
}

/**
 * 0 이상 n 미만의 정수를 치우침 없이 뽑는다 (거부 샘플링).
 * 2^32 을 n 으로 나눈 나머지만큼의 맨 끝 정수가 나오면 버리고 다시 뽑는다 (n=6 이면 2^32 개 중 4개라 다시 뽑을 일은 거의 없음).
 */
export function randomInt(s, n) {
  if (!Number.isInteger(n) || n < 1 || n > UINT32) throw new RangeError(`randomInt: n=${n}`)
  const limit = UINT32 - (UINT32 % n) // 이 값 미만만 받아들임
  let u
  do u = uint32(s)
  while (u >= limit)
  return u % n
}

/** 주사위 1개 (1~6, 치우침 없음) */
export function rollDie(s) {
  return randomInt(s, 6) + 1
}

/** 배열을 제자리에서 섞는다 (Fisher–Yates, 치우침 없는 정수 뽑기 사용) */
export function shuffleInPlace(s, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(s, i + 1)
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
