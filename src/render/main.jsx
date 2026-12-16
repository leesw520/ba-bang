/**
 * 완성 카드 이미지 렌더 페이지 (개발 서버 전용: http://localhost:5173/render.html).
 * 원본 일러스트(content/art/cards, 로컬 전용) 위에 카드 글자 층(CardFace)을 그려 750×1050 한 장으로 보여 준다.
 * scripts/render-cards.mjs 가 window.__show(시리얼)를 부르고 화면을 찍어 content/images/cards 에 저장한다.
 */
import { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import CardFace from '../ui/components/CardFace/CardFace.jsx'
import { cardsByCode, serialsOf } from '../content/index.js'
import '../index.css'

const art = {}
for (const [file, url] of Object.entries(import.meta.glob('/content/art/cards/*.{jpg,png}', { eager: true, import: 'default', query: '?url' })))
  art[file.split('/').pop().replace(/\.\w+$/, '')] = url

export const W = 750
export const H = 1050

function RenderCard() {
  const [serial, setSerial] = useState(null)
  const [done, setDone] = useState(null)
  useEffect(() => {
    window.__serials = Object.keys(art).sort()
    window.__show = (s) =>
      new Promise((resolve, reject) => {
        if (!art[s]) return reject(new Error(`원본 없음: ${s}`))
        const timer = setTimeout(() => reject(new Error(`시간 초과: ${s}`)), 4000)
        setDone(() => (v) => {
          clearTimeout(timer)
          resolve(v)
        })
        setSerial(s)
      })
  }, [])
  const code = serial?.split('-')[0]
  const card = code ? cardsByCode.get(code) : null
  const info = card ? serialsOf(card).find((x) => x.serial === serial) : null
  const onLoad = async (e) => {
    await e.currentTarget.decode().catch(() => {})
    await document.fonts.ready
    requestAnimationFrame(() => requestAnimationFrame(() => done?.({ serial, name: card?.name })))
  }
  if (!serial || !card) return null
  return (
    <div id="card" style={{ position: 'relative', width: W, height: H, overflow: 'hidden', background: '#000' }}>
      <img key={serial} src={art[serial]} onLoad={onLoad} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      <CardFace card={card} serial={serial} line={info?.line} faction={info?.faction} club={info?.club} bake />
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(<RenderCard />)
