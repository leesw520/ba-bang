/**
 * 화면 쪽(시험 버튼 등)에서 쓰는 치우침 없는 난수. 게임 판정은 엔진의 시드 난수(src/engine/rng.js)를 쓴다.
 * 브라우저 암호용 난수(crypto.getRandomValues)로 32비트 정수를 뽑고, 끝부분은 버리고 다시 뽑는다(거부 샘플링).
 */
const UINT32 = 4294967296

function uint32() {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0]
}

/** 0 이상 n 미만의 정수 (치우침 없음) */
export function secureRandomInt(n) {
  const limit = UINT32 - (UINT32 % n)
  let u
  do u = uint32()
  while (u >= limit)
  return u % n
}

/** 주사위 1개 (1~6) */
export const secureRollDie = () => secureRandomInt(6) + 1
