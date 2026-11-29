import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { formatDeck, findDeckFile, formatSerials, findSerialEntry } from './scripts/deck-file.mjs'

const DECKS_DIR = path.resolve('content/decks')
const SERIALS_DIR = path.resolve('content/serials')

/**
 * 개발 서버 전용: 덱 뷰어에서 고른 내용을 content/ 파일에 바로 저장한다.
 * POST /__api/deck-serials { deckId, cardId, serials: [...] }  → content/decks/*.json 의 serials (덱에 넣은 시리얼)
 * POST /__api/serial-main  { serial, main | null }             → content/serials/*.json 의 main (대표 일러스트)
 * 저장한 파일은 화면이 이미 알고 있으므로 새로고침(HMR)을 일으키지 않는다.
 */
function contentSaveApi() {
  const justWritten = new Map() // file → 저장 시각
  return {
    name: 'content-save-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__api/deck-serials', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end()
        }
        let body = ''
        req.on('data', (c) => (body += c))
        req.on('end', () => {
          try {
            const { deckId, cardId, serials } = JSON.parse(body)
            if (!Array.isArray(serials) || !serials.every((s) => typeof s === 'string')) throw new Error('serials는 문자열 배열이어야 합니다')
            const found = findDeckFile(DECKS_DIR, deckId)
            if (!found) throw new Error(`덱 "${deckId}"를 찾을 수 없습니다`)
            const entry = ['playCards', 'characters', 'roles'].flatMap((k) => found.deck[k] ?? []).find((e) => e.card === cardId)
            if (!entry) throw new Error(`덱에 카드 "${cardId}"가 없습니다`)
            if (serials.length) entry.serials = serials
            else delete entry.serials
            justWritten.set(found.file, Date.now())
            fs.writeFileSync(found.file, formatDeck(found.deck))
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true }))
          } catch (e) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: e.message }))
          }
        })
      })
      server.middlewares.use('/__api/serial-main', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end()
        }
        let body = ''
        req.on('data', (c) => (body += c))
        req.on('end', () => {
          try {
            const { serial, main } = JSON.parse(body)
            if (!/^[A-Z][0-9]{2}-[0-9]{3}$/.test(serial ?? '')) throw new Error('serial 형식이 잘못되었습니다')
            if (main != null && !String(main).startsWith(`${serial}-`)) throw new Error('main은 이 시리얼의 일러스트여야 합니다')
            const { file, list, entry } = findSerialEntry(SERIALS_DIR, serial)
            if (main == null) delete entry.main
            else entry.main = main
            justWritten.set(file, Date.now())
            fs.writeFileSync(file, formatSerials(list))
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true }))
          } catch (e) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: e.message }))
          }
        })
      })
    },
    handleHotUpdate({ file }) {
      const t = justWritten.get(path.resolve(file))
      if (t && Date.now() - t < 3000) return []
    },
  }
}

export default defineConfig({
  // GitHub Pages 는 https://<계정>.github.io/<저장소>/ 아래에서 열리므로 빌드 시 경로를 맞춘다 (워크플로가 PAGES_BASE 지정)
  base: process.env.PAGES_BASE ?? '/',
  plugins: [react(), contentSaveApi()],
})
