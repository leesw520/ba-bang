// 터치 조작인지: 마지막으로 누른 입력이 손가락이면 true (마우스로 바꾸면 다시 false).
// 터치 화면에서는 마우스 올리기(hover)가 없으므로, 카드를 한 번 누르면 크게 보고 다시 누르면 고른다.
let last = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches ? 'touch' : 'mouse'

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => (last = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse'), true)
}

export const isTouch = () => last === 'touch'
