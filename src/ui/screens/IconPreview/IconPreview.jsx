import { useEffect, useState } from 'react'
import Card3D from '../../components/Card3D/Card3D.jsx'
import { cardsById, serialsOf, backImageOf, factionEmblemOf } from '../../../content/index.js'
import '../../components/CardFace/CardFace.css'
import './IconPreview.css'

/**
 * 아이콘 미리보기 (개발용 화면, npm run dev 에서만 보임).
 * bluearchive.wiki 의 게임 UI 아이콘을 카드 글자 층에 넣어 보면 어떤지 3D 카드로 확인한다.
 * 아이콘은 git 에 올리지 않는 참고 폴더(content/reference/bluearchive/icons)에 있다 — scripts/fetch-ui-icons.py 로 받는다.
 */
const files = import.meta.glob('../../../../content/reference/bluearchive/icons/*/*.{png,webp}', { eager: true, query: '?url', import: 'default' })
const icons = {} // 'skill/COMMON_SKILLICON_HEAL' → url
for (const [p, url] of Object.entries(files)) {
  const m = p.match(/icons\/([^/]+)\/([^/]+)\.\w+$/)
  if (m) icons[`${m[1]}/${m[2]}`] = url
}
const folder = (f) =>
  Object.keys(icons)
    .filter((k) => k.startsWith(`${f}/`))
    .sort()
const ic = (key) => icons[key]

/** 글자 사이에 넣는 아이콘 */
function I({ k, big = false }) {
  const src = ic(k)
  if (!src) return <span className="ip-missing">[{k.split('/')[1]}]</span>
  return <img className={`ip-inline ${big ? 'big' : ''}`} src={src} alt="" draggable={false} />
}

/** 카드 앞면(card-face-overlay)을 흉내 낸 예시: 이름·글자·오른쪽 위 표시를 마음대로 넣는다 */
function ExampleFace({ type, emblem, name, corner, children, foot }) {
  return (
    <div className={`card-face-overlay type-${type}`} aria-hidden="true">
      <div className="cf-corner has-emblem">{emblem && <img src={emblem} alt="" draggable={false} />}</div>
      {corner}
      <div className="cf-band">
        <div className="cf-name">{name}</div>
        <div className="cf-rule" />
        <p className="cf-text ip-text">{children}</p>
        <div className="cf-foot">
          <span>{foot}</span>
          <span className="cf-serial">아이콘 미리보기</span>
        </div>
      </div>
    </div>
  )
}

/**
 * 아이콘을 크게 보여 주는 카드: 아래 띠에 카드 이름 → 큰 아이콘 → 작은 보충 설명.
 * layout: 'below'(설명을 아이콘 아래) | 'side'(설명을 아이콘 옆)
 */
function BigFace({ type, emblem, name, icons: keys, corner, children, foot, size = 22, layout = 'below' }) {
  const row = (
    <div className="ip-bigrow">
      {keys.map((k) => (
        <img key={k} className={whiteClass(k)} src={ic(k)} alt="" draggable={false} style={{ height: `${size}cqw` }} />
      ))}
    </div>
  )
  return (
    <div className={`card-face-overlay type-${type}`} aria-hidden="true">
      <div className="cf-corner has-emblem">{emblem && <img src={emblem} alt="" draggable={false} />}</div>
      {corner}
      <div className={`cf-band ip-band ip-layout-${layout}`}>
        <div className="cf-name">{name}</div>
        <div className="cf-rule" />
        {/* 아이콘·설명 뒤 반투명 검은 판: 그림이 밝거나 아이콘이 반투명해도 잘 보이게 */}
        <div className={`ip-panel ${layout === 'side' ? 'ip-side' : ''}`}>
          {row}
          <p className="cf-text">{children}</p>
        </div>
        <div className="cf-foot">
          <span>{foot}</span>
          <span className="cf-serial">아이콘 미리보기</span>
        </div>
      </div>
    </div>
  )
}

/** 후보 아이콘을 크게 늘어놓은 판 */
const shortName = (k) =>
  k
    .split('/')[1]
    .replace('COMMON_SKILLICON_', '')
    .replace('TimeAttackGeas_Icon_', '')
    .replace(/_/g, ' ')
/** atlas(진한 색) 아이콘은 흰색으로 바꿔서 보여 준다 */
const whiteClass = (k) => (k.startsWith('atlas/') ? 'ip-white' : '')

function ShowcaseFace({ title, groups, size, debug = false }) {
  return (
    <div className={`card-face-overlay ip-catalog ip-showcase ${debug ? 'ip-debug' : ''}`} aria-hidden="true" style={size ? { '--ip-show': `${size}cqw` } : undefined}>
      <div className="ip-cat-title">{title}</div>
      {groups.map(([label, keys]) => (
        <section key={label}>
          <h3>{label}</h3>
          <ul>
            {keys.map((k) => (
              <li key={k}>
                <img className={whiteClass(k)} src={ic(k)} alt="" draggable={false} />
                <span>{shortName(k)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** 아이콘 목록 한 장: 어두운 바탕에 아이콘과 파일 이름 */
function CatalogFace({ title, keys, cols, label = true, strip = '', light = false }) {
  return (
    <div className={`card-face-overlay ip-catalog ${light ? 'light' : ''}`} aria-hidden="true">
      <div className="ip-cat-title">{title}</div>
      <ul className="ip-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {keys.map((k) => (
          <li key={k}>
            <img src={ic(k)} alt="" draggable={false} />
            {label && <span>{k.split('/')[1].replace(strip, '').replaceAll('_', ' ')}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

const BLANK = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#0b1020"/></linearGradient></defs><rect width="630" height="880" fill="url(#g)"/></svg>',
)}`

const artOf = (id, serial) => {
  const list = serialsOf(cardsById.get(id))
  const s = list.find((x) => x.serial === serial) ?? list[0]
  return { url: s?.url, faction: s?.faction }
}

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))

function buildCards(layout) {
  const hearts = (n, k) => (
    <div className="ip-hp">
      {Array.from({ length: n }, (_, i) => (
        <img key={i} src={ic(k)} alt="" />
      ))}
    </div>
  )
  const range = (n, k, wk) => (
    <div className="ip-range">
      <div className="ip-range-icons">
        {wk && <img className="ip-range-weapon" src={ic(wk)} alt="" />}
        {k && <img src={ic(k)} alt="" />}
      </div>
      <b>{n}</b>
    </div>
  )
  const S = (n) => `skill/COMMON_SKILLICON_${n}`
  // 위치를 바로잡은 아이콘 (scripts/fetch-ui-icons.py 의 derived)
  const FIX = { TARGET: 'derived/TARGET_shifted', EVASION: 'derived/EVASION_centered' }
  const F = (n) => FIX[n] ?? S(n)
  const ONE = 'derived/SUMMON_single_centered'
  const ALL = 'derived/SUMMON_everyone_dashed' // 자신 제외 모든 플레이어 (가운데 점선 = 빠지는 자신)
  const EVERYONE = 'derived/SUMMON_single_x3_centered' // 자신 포함 모든 플레이어
  const DICE = 'tbg/TBG_Item_DiceResultConfirm'
  const ex = []
  // ── 위치 점검 (빨간 점선 = 아이콘 파일 영역, 파란 선 = 가운데 높이) ──
  ex.push({
    id: 'show-person',
    title: '아이콘 위치 점검 · 고치기 전/후',
    face: (
      <ShowcaseFace
        title="아이콘 위치 점검"
        size={15}
        debug
        groups={[
          ['고치기 전 (원본 위치)', ['derived/SUMMON_single', 'derived/SUMMON_single_x3', S('TARGET'), S('HEAL'), S('EVASION'), S('DUALBUFF')]],
          ['고친 뒤 (사람·회피는 위아래 가운데, TARGET 은 왼쪽으로)', [ONE, ALL, F('TARGET'), S('HEAL'), F('EVASION'), S('DUALBUFF')]],
        ]}
      />
    ),
  })
  ex.push({
    id: 'show-main',
    title: '정한 아이콘 크게 보기',
    face: (
      <ShowcaseFace
        title="정한 아이콘"
        groups={[
          ['사정거리 내의 대상 · 뱅! 공격', [S('DAMAGEBYHIT_DAMAGED'), F('TARGET')]],
          ['단일 대상 · 자신 제외 모든 플레이어 · 자신 포함 모든 플레이어(후보)', [ONE, ALL, EVERYONE]],
          ['회복 · 결투 · 회피', [S('HEAL'), S('DUALBUFF'), F('EVASION')]],
          ['엄폐물(맞을 때 회피) · Cloud(쏠 때 빗나감) · 주사위', [S('OBSTACLE'), S('CLOUD'), DICE]],
        ]}
      />
    ),
  })
  ex.push({
    id: 'show-dice-weapon',
    title: '주사위 · 무기 아이콘 크게 보기',
    face: (
      <ShowcaseFace
        title="주사위 · 무기"
        groups={[
          ['주사위 (DiceResultConfirm · 비교용 다른 주사위 아이콘)', [DICE, 'tbg/TBG_Item_DiceResultValue', 'tbg/TBG_Item_DiceResultPlus', 'tbg/TBG_Dice_8D']],
          ['무기 (Icon_Weapon · Icon_UW)', ['stat/Icon_Weapon', 'stat/Icon_UW']],
          ['총기 종류 (SMG · AR · SR)', ['weapon/Weapon_Icon_SMG', 'weapon/Weapon_Icon_AR', 'weapon/Weapon_Icon_SR']],
        ]}
      />
    ),
  })
  const card = (id, serial, type, name, keys, text, extra = {}) => {
    const art = artOf(id, serial)
    {
      ex.push({
        id: `ex-${id}-${name}`,
        title: extra.title ?? name,
        front: art.url,
        back: backImageOf(cardsById.get(id)),
        face: (
          <BigFace type={type} emblem={factionEmblemOf(art.faction)} name={name} icons={keys} layout={layout} foot={extra.foot ?? (type === 'action' ? '행동' : '장비')} corner={extra.corner} size={extra.size}>
            {text}
          </BigFace>
        ),
      })
    }
  }
  card('act-shot', 'P01-shiroko-01', 'action', '뱅! (단일 대상 표시)', [ONE, F('TARGET')], '사정거리 안의 플레이어 1명을 공격합니다.', { title: '인영 예시 · 단일 대상' })
  card('act-volley', undefined, 'action', '기관총 (모든 플레이어 표시)', [ALL, F('TARGET')], '다른 모든 플레이어를 공격합니다.', { title: '인영 예시 · 모든 플레이어' })
  card('act-shot', 'P01-natsu-01', 'action', '뱅!', [S('DAMAGEBYHIT_DAMAGED'), F('TARGET')], '사정거리 안의 플레이어 1명을 공격합니다. 빗나감!으로 피할 수 있습니다.')
  card('act-dodge', undefined, 'action', '빗나감!', [F('EVASION')], '뱅! 1장을 막습니다. 기관총의 공격도 피할 수 있습니다.')
  card('act-heal', 'P03-serina-01', 'action', '회복', [S('HEAL')], '생명력 1점을 회복합니다.', { corner: hearts(4, 'stat/Icon_affection') })
  card('act-break', undefined, 'action', '온천 (자신 포함 아이콘 후보)', [EVERYONE, S('HEAL')], '모든 플레이어의 생명력을 1 회복', { title: '온천 · 점선 인영 한 줄 (후보)' })
  card('act-duel', undefined, 'action', '결투', [S('DUALBUFF')], '한 명을 지목해 번갈아 뱅!을 냅니다. 먼저 못 낸 쪽이 생명력 1점을 잃습니다.')
  card('eq-shield', undefined, 'equipment', '엄폐물', [S('OBSTACLE')], '뱅!의 표적이 되면 주사위를 굴려, 성공하면 공격을 피합니다.')
  card('act-barrage', undefined, 'action', '연막 (스킬 예시)', [S('CLOUD'), DICE], '이 상태인 플레이어가 뱅!을 쓰면 주사위를 굴려, 실패하면 공격이 빗나갑니다.', { title: 'Cloud 스킬 예시', foot: '스킬 (카드 아님)' })
  card('wpn-sr', undefined, 'equipment', '호크아이', ['weapon/Weapon_Icon_SR'], '사정거리 5', { foot: '무기 · SR', corner: range(5, S('DAMAGEBYHIT_DAMAGED')), size: 13 })

  const cat = []
  chunk(folder('skill'), 35).forEach((keys, i, all) =>
    cat.push({ id: `cat-skill-${i}`, title: `스킬 효과 아이콘 ${i + 1}/${all.length}`, face: <CatalogFace title={`COMMON_SKILLICON_* (${i + 1}/${all.length})`} keys={keys} cols={5} strip="COMMON_SKILLICON_" /> }),
  )
  cat.push({ id: 'cat-stat', title: '능력치·역할·기타 (Icon_*)', face: <CatalogFace title="Icon_*" keys={folder('stat')} cols={6} strip="Icon_" /> })
  cat.push({ id: 'cat-tbg', title: '보드게임 아이템 · 총기 종류', face: <CatalogFace title="TBG_* · Weapon_Icon_*" keys={[...folder('tbg'), ...folder('weapon')]} cols={5} strip="" /> })
  chunk(folder('atlas'), 80).forEach((keys, i, all) =>
    cat.push({ id: `cat-atlas-${i}`, title: `전투 버프 아이콘 모음 ${i + 1}/${all.length}`, face: <CatalogFace title={`Combat_Icon_Atlas (${i + 1}/${all.length}) · 행-열 번호`} keys={keys} cols={8} strip="atlas-" light /> }),
  )
  return { ex, cat }
}

const LAYOUTS = [
  ['below', '설명 아래'],
  ['side', '설명 옆'],
]

export default function IconPreview() {
  const [open, setOpen] = useState(null)
  const [layout, setLayout] = useState(() => {
    try {
      return localStorage.getItem('ip-layout') ?? 'below'
    } catch {
      return 'below'
    }
  })
  const pickLayout = (v) => {
    setLayout(v)
    try {
      localStorage.setItem('ip-layout', v)
    } catch {
      /* 저장 못 해도 화면은 바뀜 */
    }
  }
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!Object.keys(icons).length) {
    return (
      <p className="ip-empty">
        아이콘이 없습니다. <code>python -I scripts/fetch-ui-icons.py content/reference/bluearchive/icons</code> 로 먼저 받으세요.
      </p>
    )
  }
  const { ex, cat } = buildCards(layout)
  const all = [...ex, ...cat]
  const shown = all.find((c) => c.id === open)
  const tile = (c) => (
    <li key={c.id}>
      <button className="ip-tile" onClick={() => setOpen(c.id)}>
        <Card3D preview previewScale={1} size={360} frontImage={c.front ?? BLANK} backImage={c.back} overlay={c.face} />
        <span>{c.title}</span>
      </button>
    </li>
  )
  return (
    <div className="icon-preview">
      <h1>아이콘 미리보기</h1>
      <p className="ip-desc">bluearchive.wiki 게임 아이콘을 카드 글자 층에 넣어 본 시안입니다. 카드를 누르면 크게 3D로 봅니다. (개발용 화면 · 아이콘은 참고 폴더에만 있음)</p>
      <div className="ip-toolbar">
        <h2>카드 예시 (카드 이름 → 큰 아이콘 → 보충 설명)</h2>
        <div className="view-toggle" role="group" aria-label="설명 위치">
          {LAYOUTS.map(([v, label]) => (
            <button key={v} className={layout === v ? 'active' : ''} aria-pressed={layout === v} onClick={() => pickLayout(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul className="ip-cards">{ex.map(tile)}</ul>
      <h2>아이콘 목록</h2>
      <ul className="ip-cards">{cat.map(tile)}</ul>
      {shown && (
        <div className="viewer-backdrop" onClick={() => setOpen(null)} role="dialog" aria-modal="true" aria-label={shown.title}>
          <div onClick={(e) => e.stopPropagation()}>
            <Card3D size={Math.round(window.innerHeight * 0.82)} frontImage={shown.front ?? BLANK} backImage={shown.back} overlay={shown.face} onSingleClick={() => setOpen(null)} doubleClickFlips />
          </div>
          <p className="viewer-hint">{shown.title} · 클릭: 돌아가기 · 더블클릭: 뒤집기</p>
        </div>
      )}
    </div>
  )
}
