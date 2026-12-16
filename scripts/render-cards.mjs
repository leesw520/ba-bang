/**
 * 완성 카드 이미지 찍기: 원본 일러스트(content/art/cards, 로컬 전용) + 카드 글자 층 → content/images/cards/<시리얼>.jpg (750×1050)
 *
 *   1) npm run dev 로 개발 서버를 켠다 (http://localhost:5173)
 *   2) node scripts/render-cards.mjs            — 전부
 *      node scripts/render-cards.mjs P01 B04    — 카드 코드(또는 시리얼 앞부분)로 골라서
 *
 * 크롬(또는 엣지)을 헤드리스로 띄워 render.html 을 열고, 시리얼마다 window.__show() → 화면 찍기.
 * 카드 데이터(이름·효과·대사)나 원본 그림이 바뀌면 다시 돌린다.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, unlinkSync, rmSync, copyFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = process.env.RENDER_URL ?? 'http://localhost:5173'
const OUT = 'content/images/cards'
const W = 750
const H = 1050
const QUALITY = 90
const filters = process.argv.slice(2)

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]
const exe = process.env.CHROME ?? BROWSERS.find((p) => existsSync(p))
if (!exe) throw new Error('크롬/엣지를 찾지 못했습니다 (CHROME 환경 변수로 경로 지정)')

const profile = mkdtempSync(join(tmpdir(), 'render-cards-'))
const stage = mkdtempSync(join(tmpdir(), 'render-cards-out-'))
const port = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function targetWs() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {}
    await sleep(200)
  }
  throw new Error('브라우저 연결 실패')
}

const ws = new WebSocket(await targetWs())
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let nextId = 0
const waiting = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && waiting.has(m.id)) {
    const { resolve, reject } = waiting.get(m.id)
    waiting.delete(m.id)
    m.error ? reject(new Error(m.error.message)) : resolve(m.result)
  }
})
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId
    waiting.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}

try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
  await send('Page.enable')
  await send('Page.navigate', { url: `${BASE}/render.html` })
  let serials = null
  for (let i = 0; i < 100 && !serials; i++) {
    await sleep(200)
    serials = await evaluate('window.__serials ?? null').catch(() => null)
  }
  if (!serials) throw new Error('render.html 이 준비되지 않았습니다 (개발 서버가 켜져 있는지 확인)')
  // 처음 열 때 개발 서버가 의존성을 정리하며 페이지를 한 번 새로 고칠 수 있어 잠시 기다렸다 다시 확인
  await sleep(3000)
  for (let i = 0; i < 50; i++) {
    if (await evaluate('!!window.__show').catch(() => false)) break
    await sleep(200)
  }
  const pick = filters.length ? serials.filter((s) => filters.some((f) => s.startsWith(f))) : serials
  console.log(`${pick.length}장 찍기`)
  let n = 0
  for (const s of pick) {
    // 개발 서버가 페이지를 새로 고치는 경우가 있어, 그림이 실제로 떠 있는지 확인하고 찍는다
    let ok = false
    for (let t = 0; t < 5 && !ok; t++) {
      await evaluate(`window.__show(${JSON.stringify(s)})`).catch(async (e) => { if (process.env.DEBUG) console.log("  show 실패", s, e.message); await sleep(1000) })
      await sleep(150)
      ok = await evaluate(`(() => { const i = document.querySelector('#card img'); return !!i && i.complete && i.naturalWidth > 0 && decodeURIComponent(i.src).includes(${JSON.stringify(`/${s}.`)}) })()`).catch(() => false)
    }
    if (!ok) throw new Error(`${s}: 그림을 띄우지 못했습니다`)
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: QUALITY, fromSurface: true, captureBeyondViewport: false, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } })
    // 찍는 동안은 임시 폴더에 (content/images 를 바꾸면 개발 서버가 페이지를 새로 고쳐 찍기가 끊김)
    writeFileSync(join(stage, `${s}.jpg`), Buffer.from(data, 'base64'))
    if (++n % 20 === 0) console.log(`  ${n} / ${pick.length}`)
  }
  for (const f of readdirSync(stage)) {
    copyFileSync(join(stage, f), join(OUT, f))
    // 원본이 png 였던 시리얼은 완성본(jpg)만 남긴다
    const png = join(OUT, f.replace(/\.jpg$/, '.png'))
    if (existsSync(png)) unlinkSync(png)
  }
  console.log(`완료: ${n}장 → ${OUT}`)
} finally {
  ws.close()
  chrome.kill()
  await sleep(500)
  try {
    rmSync(profile, { recursive: true, force: true })
    rmSync(stage, { recursive: true, force: true })
  } catch {}
}
