import Card3D from './ui/components/Card3D/Card3D.jsx'

// 임시 화면: 실제 샘플 카드가 준비되기 전까지 Card3D 동작 확인용
const placeholderCard = (label, color) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880"><rect width="100%" height="100%" rx="32" fill="${color}"/><text x="50%" y="50%" fill="#fff" font-size="64" font-family="sans-serif" text-anchor="middle">${label}</text></svg>`,
  )

export default function App() {
  return (
    <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem' }}>
      <h1>BA Bang</h1>
      <Card3D name="샘플 카드" frontImage={placeholderCard('FRONT', '#2563eb')} backImage={placeholderCard('BACK', '#334155')} />
    </main>
  )
}
