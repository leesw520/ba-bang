/**
 * 한국어 조사 고르기. "와카모이(가)" 처럼 양쪽을 다 쓴 표기를 앞 낱말의 받침에 맞게 하나로 바꾼다.
 *   josa('와카모', '이/가') → '와카모가'
 *   fixJosa('P1 와카모이(가) 뱅!(5♣)을(를) 냅니다') → 'P1 와카모가 뱅!(5♣)을 냅니다'
 * 받침은 마지막 한글 글자로 본다. 끝에 붙은 괄호 묶음(무늬·숫자 표기)·기호(!, 」 등)는 건너뛴다.
 * 숫자로 끝나면 읽는 소리(일·이·삼…)로 정한다.
 */
const PAIRS = {
  '이(가)': ['이', '가'],
  '을(를)': ['을', '를'],
  '은(는)': ['은', '는'],
  '과(와)': ['과', '와'],
  '와(과)': ['과', '와'],
  '아(야)': ['아', '야'],
  '(으)로': ['으로', '로'],
}
// 0~9 를 읽었을 때: [받침 있음, ㄹ 받침]
const DIGIT = { 0: [1, 0], 1: [1, 1], 2: [0, 0], 3: [1, 0], 4: [0, 0], 5: [0, 0], 6: [1, 0], 7: [1, 1], 8: [1, 1], 9: [0, 0] }

/** 낱말 끝소리: { batchim, rieul } 또는 모르면 null */
function lastSound(word) {
  let w = word
  // 끝의 괄호 묶음 (…)·[…] 과 기호는 건너뛴다
  for (;;) {
    const t = w.replace(/\s*[([][^()[\]]*[)\]]$/, '').replace(/[!?.,」』"'’”~\s♠♣♥♦]+$/, '')
    if (t === w) break
    w = t
  }
  const ch = w.at(-1)
  if (!ch) return null
  const code = ch.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28
    return { batchim: jong !== 0, rieul: jong === 8 }
  }
  if (/[0-9]/.test(ch)) {
    const [b, r] = DIGIT[ch]
    return { batchim: !!b, rieul: !!r }
  }
  return null
}

export function josa(word, pair) {
  const [withB, without] = PAIRS[pair.replace('/', '(').replace(/$/, ')')] ?? pair.split('/')
  const s = lastSound(word)
  if (!s) return `${word}${pair.includes('/') ? withB : pair}`
  if (without === '로') return word + (s.batchim && !s.rieul ? '으로' : '로')
  return word + (s.batchim ? withB : without)
}

const RE = /(이\(가\)|을\(를\)|은\(는\)|과\(와\)|와\(과\)|아\(야\)|\(으\)로)/g

/** 문장 안의 "X이(가)" 표기를 모두 고친다. 앞 낱말을 모르면 그대로 둔다 */
export function fixJosa(text) {
  if (typeof text !== 'string' || !text.includes('(')) return text
  let out = ''
  let last = 0
  for (const m of text.matchAll(RE)) {
    const before = out + text.slice(last, m.index)
    const s = lastSound(before)
    const [withB, without] = PAIRS[m[0]]
    let pick = m[0]
    if (s) pick = without === '로' ? (s.batchim && !s.rieul ? '으로' : '로') : s.batchim ? withB : without
    out = before + pick
    last = m.index + m[0].length
  }
  return out + text.slice(last)
}
