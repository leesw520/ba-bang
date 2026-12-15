import { useEffect, useMemo, useRef, useState } from 'react'
import { actorOf, viewFor } from '../../../engine/index.js'
import { rateGame } from '../../../engine/ai-mind.js'
import { backImageOf, skillCardOf } from '../../../content/index.js'
import GameCard from '../../components/GameCard/GameCard.jsx'
import Hand, { cardWidthFor } from './Hand.jsx'
import { isPhoneLayout, useUiLayout } from './uiScale.js'
import Seat, { ExFireFilter } from './Seat.jsx'
import TargetArrow from '../../components/TargetArrow/TargetArrow.jsx'
import DiceRoll from '../../components/Dice/DiceRoll.jsx'
import DiscardView from './DiscardView.jsx'
import ExCutscene from './ExCutscene.jsx'
import { CharacterSheet, PlayArea, PlayStrip, PlayerSummary, StatusBoard } from './PlayerViews.jsx'
import { SPEEDS, useDirector } from './useDirector.js'
import { CardFlight, DrawFlight, PlayArrow, TurnBanner } from './TableFx.jsx'
import {
  PHASES,
  PHASE_LABEL,
  apMaxOfState,
  cardOfCopy,
  describePending,
  describeIncoming,
  fixJosa,
  distanceInfo,
  groupActions,
  playerName,
  seatPositions,
  seatSlotsPortrait,
} from './gameView.js'
import { playCues, playSfx, setSfxMuted, sfxAvailable, sfxCues, sfxMuted } from '../../sfx.js'
import './GameTable.css'

const TEAM_LABEL = { leader: '보안관 팀 (보안관·부관)', outlaw: '무법자', renegade: '배신자', twins: '게임개발부 (미도리·모모이)' }
/** 연출로 보여 줄 로그 종류 (카드가 있으면 카드 그림과 함께) */
const SPOT_TYPES = new Set(['play', 'ex', 'respond', 'equip', 'place', 'ability', 'eliminated', 'status', 'steal', 'force_discard', 'fizzle', 'turn_start'])
/** 카드가 연출 끝에 들어갈 곳: 장착은 쓴 사람 앞, 놓기는 대상 앞, 나머지는 버림 더미 */
const flightDest = (e) => (e.t === 'equip' || e.t === 'steal' ? e.player : e.t === 'place' && Number.isInteger(e.target) ? e.target : 'discard')
/** 자리 위에서 짧게 보여 줄 반응 (피해 숫자·회복·보호막) — 카드 연출과 같은 순서로 재생 */
const FX_TYPES = new Set(['damage', 'heal', 'shield', 'draw'])
const isShownLog = (e) => (e.t === 'check' && e.dice) || SPOT_TYPES.has(e.t) || FX_TYPES.has(e.t)

/**
 * 게임 테이블.
 *   싱글(single): 나 + 컴퓨터. 페이즈가 끝날 때마다 "다음"으로 넘긴다 (단계마다 멈춤을 끄면 자동)
 *   핫시트(hotseat): 모든 자리를 사람이. 시점은 행동할 플레이어로 바뀌고, 진행은 천천히 자동으로
 *   관전(watch): 모든 자리를 컴퓨터가
 * 화면에는 viewFor 로 걸러진 정보만 그린다. 돌려보기 중에는 지난 상태를 읽기 전용으로 그린다.
 *   g : useGame() 결과
 */
export default function GameTable({ g, onExit }) {
  const { db, act, error, clearError, history, seats, mode, engine } = g
  const live = g.state
  const n = live.players.length
  const { scale, layout } = useUiLayout()
  const phone = layout !== 'desktop'

  // ── 돌려보기 ──
  const [viewIndex, setViewIndex] = useState(null) // null = 지금, 숫자 = history 의 그 단계
  const reviewing = viewIndex != null
  const shown = reviewing ? history[viewIndex] : live
  useEffect(() => {
    if (!reviewing) return
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') setViewIndex((k) => Math.max(0, (k ?? history.length - 1) - 1))
      if (e.key === 'ArrowRight') setViewIndex((k) => (k == null || k + 1 >= history.length - 1 ? null : k + 1))
      if (e.key === 'Escape') setViewIndex(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reviewing, history.length])

  // ── 진행 설정 ──
  const [speed, setSpeed] = useState(mode === 'hotseat' ? 'slow' : 'normal')
  const [stepMode, setStepMode] = useState(mode !== 'hotseat')
  const [paused, setPaused] = useState(false)
  const [menu, setMenu] = useState(null) // null 닫힘 | 'open' 메뉴 | 'title'·'setup'·'restart' 확인 단계

  // ── 시점 ──
  const humanSeat = g.game.options.humanSeat ?? 0
  const [viewMode, setViewMode] = useState('auto') // 핫시트: 'auto' | 'all' | 플레이어 번호
  const actor = actorOf(shown)
  const me =
    mode === 'single' ? humanSeat : typeof viewMode === 'number' ? viewMode : mode === 'watch' ? (actor ?? shown.turn.player) : (actor ?? shown.turn.player)
  const seeAll = viewMode === 'all' || mode === 'watch'
  const view = useMemo(() => viewFor(shown, seeAll ? null : me), [shown, me, seeAll])
  const liveActor = actorOf(live)
  const canAct = !reviewing && liveActor === me && seats[me] === 'human' && !live.winner
  const ga = useMemo(() => groupActions(canAct ? g.actions : []), [g.actions, canAct])
  const top = shown.pending.at(-1) ?? null
  const myView = view.players[me]
  const apMax = apMaxOfState(shown)

  // ── 조작 상태 (게임 상태가 바뀌면 초기화) ──
  const [selected, setSelected] = useState(null) // 대상 고르는 중인 카드 (손패·공격 드론)
  const [exTargeting, setExTargeting] = useState(false) // EX 스킬 대상 고르는 중
  const [pickCards, setPickCards] = useState(null) // { n, min?, title, sel: [], make: (cards) => action } — min 이 있으면 min~n장
  const [discardMode, setDiscardMode] = useState(false)
  const [discardSel, setDiscardSel] = useState([])
  const [endScroll, setEndScroll] = useState(null) // 이즈나 닌닌!: 차례 끝에 두루마리로 놓을 손패
  const [cardPick, setCardPick] = useState(null) // { copyId, target, options }
  const [optionPick, setOptionPick] = useState(null) // { title, options: [{ label, action, copyId? }] }
  // 로그: 데스크톱은 오른쪽에 붙은 칸, 폰은 화면 위에 뜨는 창 (처음엔 접혀 있음)
  const [showLog, setShowLog] = useState(() => !isPhoneLayout())
  useEffect(() => setShowLog(!phone), [phone])
  const logDocked = showLog && !phone
  const [sfxOff, setSfxOff] = useState(sfxMuted)
  const [zoom, setZoom] = useState(null)
  const [pileOpen, setPileOpen] = useState(false) // 버림 더미 보기
  const [storeZoom, setStoreZoom] = useState(null) // 잡화점: 크게 보는 카드 (확정 전)
  const [inspect, setInspect] = useState(null)
  const [confirm, setConfirm] = useState(null) // { title, copyId?, detail?, action }
  const [lowerSignal, setLowerSignal] = useState(0)
  const [playOpen, setPlayOpen] = useState(true) // 내 플레이 영역 띠 펼침
  const [panel, setPanel] = useState(null) // 플레이어 번호 — 그 플레이어의 플레이 영역 창
  const [board, setBoard] = useState(false) // 모든 플레이어 현황
  const [sheet, setSheet] = useState(null) // 캐릭터 카드 + 스킬 카드 창 (플레이어 번호)
  useEffect(() => {
    setSelected(null)
    setExTargeting(false)
    setPickCards(null)
    setDiscardMode(false)
    setDiscardSel([])
    setEndScroll(null)
    setCardPick(null)
    setOptionPick(null)
    setInspect(null)
    setConfirm(null)
  }, [live])

  // ── 연출: 주사위·카드 사용·피해·드로우 (새로 생긴 로그만, 돌려보기 중에는 없음) ──
  // 같은 행동에서 나온 로그는 같은 묶음 번호(b)를 단다. 카드 사용 바로 뒤의 효과(드로우·회복 등)는
  // 카드가 가운데 머무는 동안 차례로 보여 주고, 다 끝나면 카드가 버림 더미로 간다.
  const [queue, setQueue] = useState([])
  const prevLog = useRef(live.log.length)
  const prevHand = useRef(live.players[me]?.hand ?? [])
  const batch = useRef(0)
  const sfxMem = useRef({ volley: 0, seen: new Set() })
  useEffect(() => {
    const fresh = live.log.length > prevLog.current ? live.log.slice(prevLog.current) : []
    prevLog.current = live.log.length
    const hand = live.players[me]?.hand ?? []
    const gained = hand.filter((c) => !prevHand.current.includes(c))
    prevHand.current = hand
    const b = ++batch.current
    // 효과음: 연출로 보여 주는 로그에 달아 그 장면에 울린다
    const { cues, now } = fresh.length ? sfxCues(fresh, { isShown: isShownLog, pending: live.pending, mem: sfxMem.current }) : { cues: new Map(), now: [] }
    now.forEach(playSfx)
    const shows = fresh
      .filter(isShownLog)
      .map((e) => {
        const sfx = cues.get(e.n)
        // 내가 뽑은 카드: 손패에 새로 생긴 카드를 드로우 로그 순서대로 나눠 단다 (연출에서 1장씩 손패에 보임)
        if (e.t === 'draw' && e.player === me) return { ...e, b, sfx, cards: gained.splice(0, e.count ?? 0) }
        return { ...e, b, sfx }
      })
    if (shows.length) setQueue((q) => [...q, ...shows].slice(-20))
  }, [live])
  const head = queue[0]
  const roll = head?.t === 'check' ? head : null
  const turnHead = head?.t === 'turn_start' ? head : null
  const headFx = head && FX_TYPES.has(head.t) ? head : null
  const spot = head && head.t !== 'check' && !headFx && !turnHead ? head : null
  const base = SPEEDS[speed].base
  // 시간 (ms)
  const T = {
    in: Math.max(300, base * 0.35),
    show: Math.max(650, base * 0.95), // 효과 전에 카드를 보여 주는 시간
    after: Math.max(250, base * 0.3),
    out: Math.max(300, base * 0.4),
    fx: Math.max(420, base * 0.6),
    drawStep: Math.max(260, base * 0.32),
  }
  const fxMs = (e) => (e.t === 'draw' ? (e.count ?? 1) * T.drawStep + 300 : T.fx)
  // 카드 사용에 딸린 효과 (같은 묶음, 바로 이어지는 드로우·회복·피해·보호막)
  const group = useMemo(() => {
    if (!spot?.copyId || spot.t !== 'play') return []
    const out = []
    for (const e of queue.slice(1)) {
      if (e.b !== spot.b || !FX_TYPES.has(e.t)) break
      out.push(e)
    }
    return out
  }, [queue, spot])
  const flight = spot?.copyId
    ? (() => {
        const starts = []
        let t = T.in + T.show
        for (const e of group) {
          starts.push(t)
          t += fxMs(e)
        }
        const total = t + T.after + T.out
        return { starts, total, inFrac: T.in / total, outFrac: (total - T.out) / total }
      })()
    : null
  const headMs = flight ? flight.total : headFx ? fxMs(headFx) : turnHead ? Math.max(900, base * 1.2) : spot ? Math.max(450, base * 0.7) : 0
  const [sub, setSub] = useState(-1) // 카드에 딸린 효과 중 지금 보여 주는 것
  useEffect(() => {
    setSub(-1)
    if (!headMs) return
    const timers = (flight?.starts ?? []).map((t, k) => setTimeout(() => setSub(k), t))
    const used = 1 + group.length
    timers.push(setTimeout(() => setQueue((q) => q.slice(used)), headMs))
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [head, headMs])
  const shiftQueue = () => setQueue((q) => q.slice(1))
  useEffect(() => {
    if (reviewing) setQueue([])
  }, [reviewing])
  const fx = headFx ?? (sub >= 0 ? group[sub] : null)
  // 효과음: 장면(카드·주사위·자리 반응)이 나올 때
  const sceneSfx = fx ?? head
  useEffect(() => {
    playCues(sceneSfx?.sfx) // 장면이 빨리 넘어가도 이미 시작한 소리는 끝까지
  }, [sceneSfx])
  // 드로우 연출 중 아직 손에 들어오지 않은 내 카드는 손패에서 숨긴다
  const [landed, setLanded] = useState(() => new Set())
  const hiddenCards = new Set(queue.flatMap((e) => (e.cards ?? []).filter((c) => !landed.has(c))))
  const onLand = (c) => c && setLanded((cur) => new Set(cur).add(c))
  useEffect(() => {
    if (!queue.length && landed.size) setLanded(new Set())
  }, [queue.length, landed.size])
  // 자리 반응: 피격(흔들림·붉은 번쩍임 + 숫자), 회복(초록 + 숫자), 보호막, 막기(회피!)
  const flashes = {}
  const seatFx = {}
  if (fx?.t === 'damage') {
    flashes[fx.player] = 'hit'
    seatFx[fx.player] = { key: fx.n, text: `−${fx.amount ?? 1}`, tone: 'hit' }
  } else if (fx?.t === 'heal') {
    flashes[fx.player] = 'heal'
    seatFx[fx.player] = { key: fx.n, text: '+1', tone: 'heal' }
  } else if (fx?.t === 'shield') {
    flashes[fx.player] = 'shield'
    seatFx[fx.player] = { key: fx.n, text: '보호막', tone: 'shield' }
  } else if (spot?.t === 'respond' && spot.player != null) {
    seatFx[spot.player] = { key: spot.n, text: '막음!', tone: 'block' }
  }
  // 공격 궤적: 대상이 있는 카드·EX 사용
  const shot = spot && (spot.t === 'play' || spot.t === 'ex') && spot.player != null && Number.isInteger(spot.target) && spot.target !== spot.player ? spot : null
  const busy = queue.length > 0

  const director = useDirector({ g, live, reviewing, speed, stepMode, busy, paused: paused || menu != null })
  useEffect(() => {
    if (!director.waitNext) return
    const onKey = (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.target.closest?.('input, select, textarea, button')) {
        e.preventDefault()
        director.next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [director])

  const playBack = useMemo(() => {
    for (const c of db.copiesById.values()) {
      const card = db.cardsById.get(c.card)
      if (card && card.type !== 'character' && card.type !== 'role' && card.type !== 'bond' && card.type !== 'status') return backImageOf(card)
    }
    return null
  }, [db])

  // ── 지금 할 일 ──
  const phase = shown.turn?.phase
  const responding = canAct && top && (top.type === 'attack' || top.type === 'duel')
  // 남이 대응하는 중일 때 테이블 가운데 안내 (두 줄)
  const pendingInfo = !reviewing && !live.winner && !canAct && top ? describePending(db, live, top) : null
  const storePick = canAct && top?.type === 'store'
  const choosing = canAct && top?.type === 'choice'
  const drawing = canAct && !top && phase === 'draw' && !live.turn.drawn
  const playing = canAct && !top && phase === 'play'
  const excessAll = myView.hand ? engine.endDiscards(live, me) : 0
  // 두루마리로 놓을 카드를 골랐으면 손패가 1장 줄어 버릴 장수도 줄어든다
  const excess = Math.max(0, excessAll - (endScroll && excessAll > 0 ? 1 : 0))
  const exInfo = engine.exInfo(live, me)
  // EX 불꽃 테두리: 누구든(나 포함) 자기 차례였다면 쓸 수 있는 상태(준비·AP·대상·조건)면 켠다. 반응 EX는 준비·AP만 본다.
  // 실제로 지금 누를 수 있는지는 내 EX 버튼이 따로 보여 준다
  const exUsableSet = useMemo(
    () => (reviewing ? new Set() : new Set(shown.players.filter((p) => engine.exUsableAsMain(shown, p.index)).map((p) => p.index))),
    [engine, shown, reviewing],
  )
  const exUsableOf = (i) => exUsableSet.has(i)
  const ability = engine.ability(live, me)

  const selOpts = (selected && ga.plays.get(selected)) || []
  const exTargets = exTargeting ? ga.ex.filter((a) => a.target != null) : []
  const targetSet = new Set([...selOpts, ...exTargets].filter((a) => a.target != null).map((a) => a.target))

  const handCards = (myView.hand ?? []).filter((c) => !hiddenCards.has(c)).map((copyId) => ({ copyId, copy: db.copiesById.get(copyId), card: cardOfCopy(db, copyId) }))

  const stateOf = (copyId) => {
    if (!canAct) return 'idle'
    if (pickCards) return pickCards.exclude === copyId ? 'disabled' : pickCards.sel.includes(copyId) ? 'selected' : 'playable'
    if (discardMode) return copyId === endScroll ? 'disabled' : discardSel.includes(copyId) ? 'selected' : 'playable'
    if (responding) return ga.responses.has(copyId) ? 'playable' : 'disabled'
    if (playing) return selected === copyId ? 'selected' : ga.plays.has(copyId) ? 'playable' : 'disabled'
    return 'idle'
  }

  const onCardClick = (copyId) => {
    clearError()
    if (!canAct) return setZoom(copyId)
    if (pickCards) {
      if (pickCards.exclude === copyId) return
      setPickCards((pc) => ({
        ...pc,
        sel: pc.sel.includes(copyId) ? pc.sel.filter((x) => x !== copyId) : pc.sel.length < pc.n ? [...pc.sel, copyId] : pc.sel,
      }))
      return
    }
    if (discardMode) {
      if (copyId === endScroll) return
      setDiscardSel((cur) => (cur.includes(copyId) ? cur.filter((x) => x !== copyId) : cur.length < excess ? [...cur, copyId] : cur))
      return
    }
    // 대응: 낼 수 있는 카드는 크게 보기를 건너뛰고 바로 확인 창 (확인 창에도 카드가 보임)
    if (responding && ga.responses.has(copyId)) return startCardUse(copyId)
    if (responding || playing) {
      setSelected(null)
      setInspect(copyId)
      return
    }
    setZoom(copyId)
  }

  const inspectUsable = inspect != null && ((responding && ga.responses.has(inspect)) || (playing && ga.plays.has(inspect)))

  const startCardUse = (copyId) => {
    if (responding) return setConfirm({ copyId, detail: '대응으로 냅니다', action: ga.responses.get(copyId) })
    const opts = ga.plays.get(copyId) ?? []
    const noTarget = opts.find((a) => a.target == null)
    if (opts.some((a) => a.target != null)) {
      setSelected(copyId)
      setLowerSignal((k) => k + 1)
      return
    }
    if (noTarget) setConfirm({ copyId, action: noTarget })
  }

  // 대가 카드: 함께 버릴 손패 1장을 고른 뒤 쓴다
  const actPlay = (a) => {
    const card = a?.type === 'PLAY' ? cardOfCopy(db, a.copyId) : null
    if (card?.cost && live.players[me].hand.includes(a.copyId))
      return setPickCards({ n: 1, title: `${card.name}: 대가로 버릴 카드`, sel: a.cost ? [a.cost] : [], exclude: a.copyId, make: (cs) => ({ ...a, cost: cs[0] }) })
    act(a)
  }

  // 크게 보기 창에서 "사용"을 누른 것 자체가 확인이므로, 대상이 필요 없는 카드·대응은 바로 쓴다
  const useInspected = () => {
    const copyId = inspect
    setInspect(null)
    if (responding) return act(ga.responses.get(copyId))
    const opts = ga.plays.get(copyId) ?? []
    if (!opts.some((a) => a.target != null) && opts[0]) return actPlay(opts[0])
    startCardUse(copyId)
  }

  const onSeatPick = (idx) => {
    if (exTargeting) {
      const a = exTargets.find((x) => x.target === idx)
      if (a) setConfirm({ skill: true, title: `EX 스킬 「${exInfo.block.name}」`, detail: `AP ${exInfo.costLabel}`, target: idx, action: a })
      return
    }
    const opts = selOpts.filter((a) => a.target === idx)
    if (!opts.length) return
    if (opts.some((a) => a.targetCard != null)) setCardPick({ copyId: selected, target: idx, options: opts })
    else setConfirm({ copyId: selected, target: idx, action: opts[0] })
  }

  const onCardPickChoose = (a) => {
    const detail = a.targetCard === 'hand' ? '손패에서 무작위 1장' : cardOfCopy(db, a.targetCard)?.name
    setConfirm({ copyId: cardPick.copyId, target: cardPick.target, detail, action: a })
    setCardPick(null)
  }

  const startEx = () => {
    clearError()
    if (!ga.ex.length) return
    if (exInfo.pickHand) {
      setSelected(null)
      return setPickCards({
        n: live.players[me].hand.length,
        min: 0,
        title: `EX 스킬 「${exInfo.block.name}」 (AP ${exInfo.costLabel}) · 버리고 다시 뽑을 카드`,
        sel: [],
        make: (cards) => ({ ...ga.ex[0], cards }),
      })
    }
    if (exInfo.target === 'none') return setConfirm({ skill: true, title: `EX 스킬 「${exInfo.block.name}」`, detail: `AP ${exInfo.costLabel}`, action: ga.ex[0] })
    if (exInfo.target === 'anyOrSelf') {
      return setOptionPick({
        title: `EX 스킬 「${exInfo.block.name}」 (AP ${exInfo.costLabel})`,
        options: ga.ex.map((a) => ({
          label: `${playerName(db, live.players[a.target])} — ${a.targetCard == null ? '생명력 1 회복' : `정화: ${cardOfCopy(db, a.targetCard)?.name} + 생명력 1 회복`}`,
          action: a,
        })),
      })
    }
    setSelected(null)
    setExTargeting(true)
    setLowerSignal((k) => k + 1)
  }

  const startAbility = () => {
    clearError()
    if (!ga.ability.length) return
    const a0 = ga.ability[0]
    // 고를 것이 없는 능력 (노아 완전기억능력: 버릴 카드·대상은 쓰고 나서 고름)
    if (a0.cards == null && a0.targetCard == null) return setConfirm({ skill: true, title: `능력 「${ability.name}」`, action: a0 })
    if (a0.cards)
      return setPickCards({
        n: 2,
        title: `${ability.name}: 버릴 카드 2장`,
        sel: [],
        make: (cards) => ({ ...a0, cards }),
      })
    setOptionPick({
      title: ability.pickTitle ?? `${ability.name}: 버릴 카드 1장 → 카드 2장 뽑기`,
      options: ga.ability.map((a) => ({ label: cardOfCopy(db, a.targetCard)?.name, copyId: a.targetCard, action: a })),
    })
  }

  const finishTurn = (scroll) => {
    const left = Math.max(0, excessAll - (scroll && excessAll > 0 ? 1 : 0))
    if (left > 0) {
      setSelected(null)
      setEndScroll(scroll)
      setDiscardMode(true)
    } else act({ type: 'END_TURN', player: me, discard: [], ...(scroll ? { scroll } : {}) })
  }
  const endTurn = () => {
    clearError()
    // 이즈나 닌닌!: 손패 정리 전에 손패 1장을 두루마리로 놓을 수 있다
    const p = live.players[me]
    const izuna = cardOfCopy(db, p.character)?.id === 'char-izuna'
    if (izuna && p.hand.length && (p.stash ?? []).length < 4)
      return setOptionPick({
        title: '닌닌!: 두루마리로 놓을 카드',
        options: [
          ...p.hand.map((c) => ({ label: cardOfCopy(db, c)?.name, copyId: c, run: () => finishTurn(c) })),
          { label: '놓지 않음', run: () => finishTurn(null) },
        ],
      })
    finishTurn(null)
  }

  // ── 안내 문구와 버튼 ──
  let prompt = null
  let buttons = []
  let centerBtn = null // 덱·버림 더미 아래: 차례 끝 / 다음
  const nextBtn = director.waitNext && { label: `다음 ▶ ${director.waitNext.label}`, onClick: director.next, primary: true, next: true }
  const exBtn =
    exInfo && exInfo.timing !== 'reaction' && ga.ex.length > 0
      ? { label: `EX 스킬: ${exInfo.block.name} (AP ${exInfo.costLabel})`, onClick: startEx, ex: true }
      : null
  const abBtn = ability && ga.ability.length > 0 ? { label: `능력: ${ability.name}${ability.cost?.({ s: live, db }, me) ? ` (AP ${ability.cost({ s: live, db }, me)})` : ''}`, onClick: startAbility } : null

  if (reviewing) {
    prompt = `돌려보기 중 — ${viewIndex} / ${history.length - 1} 단계. 로그에서 강조된 줄이 이 단계에서 일어난 일입니다.`
    buttons = [{ label: '실시간으로 돌아가기', primary: true, onClick: () => setViewIndex(null) }]
  } else if (live.winner) {
    prompt = '게임이 끝났습니다.'
  } else if (!canAct) {
    prompt = null
    if (nextBtn) centerBtn = nextBtn
    if (mode === 'watch') buttons.push({ label: paused ? '▶ 계속' : '⏸ 멈춤', onClick: () => setPaused((v) => !v) })
  } else if (pickCards) {
    prompt = pickCards.min != null ? `${pickCards.title} (${pickCards.sel.length}장)` : `${pickCards.title} (${pickCards.sel.length}/${pickCards.n})`
    buttons = [
      {
        label: '확인',
        primary: true,
        disabled: pickCards.min != null ? pickCards.sel.length < pickCards.min : pickCards.sel.length !== pickCards.n,
        onClick: () => {
          const a = pickCards.make(pickCards.sel)
          setPickCards(null)
          act(a)
        },
      },
      { label: '취소', onClick: () => setPickCards(null) },
    ]
  } else if (storePick || choosing) {
    prompt = null
  } else if (responding) {
    const inc = describeIncoming(db, live, top, me)
    const canBlock = ga.responses.size > 0
    prompt = inc.title
    const peroro = ga.responses.size && [...ga.responses.keys()].filter((c) => live.players[me].inPlay.includes(c))
    buttons = [
      ...(peroro?.length ? peroro.map((c) => ({ label: `${cardOfCopy(db, c).name}로 막기`, onClick: () => setConfirm({ copyId: c, detail: '빗나감!으로 냅니다', action: ga.responses.get(c) }) })) : []),
      { label: `${top.type === 'duel' ? '포기' : '막지 않음'} (${inc.pass})`, onClick: () => act(ga.pass), danger: true, primary: !canBlock },
    ]
  } else if (drawing) {
    buttons = ga.draws.map((a) => ({
      label: a.from != null ? `은행을 털자: ${playerName(db, live.players[a.from])}의 손패에서 첫 장` : '카드 2장 뽑기',
      primary: a.from == null,
      onClick: () => act(a),
    }))
  } else if (discardMode) {
    prompt = `버릴 카드 ${excess}장 (${discardSel.length}/${excess})`
    buttons = [
      { label: '버리고 차례 끝', primary: true, disabled: discardSel.length !== excess, onClick: () => act({ type: 'END_TURN', player: me, discard: discardSel, ...(endScroll ? { scroll: endScroll } : {}) }) },
      { label: '취소', onClick: () => (setDiscardMode(false), setEndScroll(null)) },
    ]
  } else if (playing && (selected || exTargeting)) {
    prompt = `${selected ? cardOfCopy(db, selected).name : `EX 스킬 「${exInfo.block.name}」`} — 대상 선택`
    buttons = [{ label: '취소', onClick: () => (setSelected(null), setExTargeting(false)) }]
  } else if (playing) {
    prompt = live.turn.mustEnd ? '재장전을 써서 차례를 끝내야 합니다.' : null
    centerBtn = { label: excess ? `차례 끝 (${excess}장 버리기)` : '차례 끝', onClick: endTurn, primary: true }
  } else if (nextBtn) {
    centerBtn = nextBtn
  }
  // EX 스킬·능력 버튼은 내 캐릭터 아래 (쓸 수 있을 때만)
  const dockBtns = reviewing || !canAct || discardMode || pickCards || (playing && (selected || exTargeting)) ? [] : [exBtn, abBtn].filter(Boolean)

  const positions = layout === 'portrait' ? seatSlotsPortrait(n, me) : seatPositions(n, me)
  const discardTop = view.discard.at(-1)
  const cardW = cardWidthFor(window.innerWidth / scale)
  const targeting = playing && (selected || exTargeting) && targetSet.size > 0 && !confirm && !cardPick
  const spotSource = spot?.player
  const spotTarget = spot?.target

  // 돌려보기용: 이 단계에서 생긴 로그 범위
  const stepFrom = reviewing && viewIndex > 0 ? history[viewIndex - 1].log.length + 1 : reviewing ? 1 : null
  const stepTo = reviewing ? history[viewIndex].log.length : null
  const jumpToLog = (num) => {
    const k = history.findIndex((h) => h.log.length >= num)
    if (k < 0 || k >= history.length - 1) setViewIndex(null)
    else setViewIndex(k)
  }

  const myPlayable = (copyId) => ga.plays.has(copyId)
  const onPlayAreaCard = (copyId) => {
    if (playing && myPlayable(copyId)) return startCardUse(copyId)
    setZoom(copyId)
  }

  return (
    <div className={`game-table layout-${layout} ${targeting ? 'targeting' : ''} ${reviewing ? 'reviewing' : ''}`} style={{ zoom: scale, '--zoom': scale, '--card-w': `${cardW}px`, '--card-h': `${Math.round((cardW * 880) / 630)}px` }}>
      <ExFireFilter />
      <ExCutscene log={shown.log} players={shown.players} db={db} disabled={reviewing} self={me} />
      <div className="table-toolbar">
        {mode === 'hotseat' && (
          <label>
            시점
            <select
              value={String(viewMode)}
              onChange={(e) => {
                const v = e.target.value
                setViewMode(v === 'auto' || v === 'all' ? v : Number(v))
              }}
            >
              <option value="auto">자동 (행동할 플레이어)</option>
              {live.players.map((p) => (
                <option key={p.index} value={p.index}>
                  {playerName(db, p)} 고정
                </option>
              ))}
              <option value="all">전체 공개 (디버그)</option>
            </select>
          </label>
        )}
        <label>
          속도
          <select value={speed} onChange={(e) => setSpeed(e.target.value)}>
            {Object.entries(SPEEDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        {mode !== 'hotseat' && (
          <label className="toolbar-check" title="페이즈가 끝날 때마다 “다음” 버튼을 눌러야 넘어갑니다">
            <input type="checkbox" checked={stepMode} onChange={(e) => setStepMode(e.target.checked)} />
            {phone ? '단계 멈춤' : '단계마다 멈춤'}
          </label>
        )}
        {sfxAvailable && (
          <button className="toolbar-sfx" onClick={() => setSfxOff((v) => (setSfxMuted(!v), !v))} title={sfxOff ? '효과음 켜기' : '효과음 끄기'} aria-label={sfxOff ? '효과음 켜기' : '효과음 끄기'} aria-pressed={sfxOff}>
            {sfxOff ? '🔇' : '🔊'}
          </button>
        )}
        <span className="toolbar-sep" />
        <button onClick={() => setBoard(true)}>플레이어 현황</button>
        <button className={showLog ? 'active' : ''} onClick={() => setShowLog((v) => !v)}>
          로그
        </button>
        <span className="toolbar-seed">시드 {live.seed}</span>
        <button className={`toolbar-menu ${menu ? 'active' : ''}`} onClick={() => setMenu('open')} aria-haspopup="dialog">
          ☰ 메뉴
        </button>
      </div>

      <div className={`table-area ${logDocked ? 'with-log' : ''}`}>
        <div className="felt" />
        {reviewing && (
          <div className="review-banner">
            돌려보기 {viewIndex}/{history.length - 1} — 읽기 전용
            <button type="button" onClick={() => setViewIndex(null)}>
              지금 장면으로
            </button>
          </div>
        )}

        {shown.players.map((sp) => {
          if (sp.index === me) return null
          const p = view.players[sp.index]
          const pos = positions[sp.index]
          const d = sp.alive && shown.players[me].alive ? distanceInfo(shown, db, me, sp.index) : null
          return (
            <Seat
              key={sp.index}
              p={p}
              state={shown}
              db={db}
              back={playBack}
              apMax={apMax}
              isTurn={shown.turn?.player === sp.index}
              isActor={actor === sp.index}
              distance={d?.distance}
              inRange={d && d.distance <= d.range}
              targetable={targeting && targetSet.has(sp.index)}
              onPick={() => onSeatPick(sp.index)}
              onOpen={() => setPanel(sp.index)}
              onCharacter={() => setSheet(sp.index)}
              flash={flashes[sp.index]}
              fx={seatFx[sp.index]}
              spot={spotSource === sp.index ? 'source' : spotTarget === sp.index ? 'target' : null}
              isHuman={seats[sp.index] === 'human' && mode !== 'single'}
              exUsable={exUsableOf(sp.index)}
              style={layout === 'portrait' ? { left: `${pos.left}%`, top: `${pos.top}%` } : { left: `clamp(115px, ${pos.left}%, calc(100% - 115px))`, top: `clamp(60px, ${pos.top}%, calc(100% - 60px))` }}
            />
          )
        })}

        <div className="table-center">
          <div className="turn-info">
            <strong>라운드 {shown.round}</strong>
          </div>
          <ol className="phase-strip" aria-label="페이즈">
            {PHASES.map(([id, label], k) => {
              const cur = PHASES.findIndex(([x]) => x === phase)
              return (
                <li key={id} className={k === cur ? 'active' : k < cur ? 'done' : ''} aria-current={k === cur ? 'step' : undefined}>
                  {label}
                </li>
              )
            })}
          </ol>
          <div className="piles">
            <div className="pile deck-pile" title="뽑을 더미">
              <span className="pile-stack">
                {view.deckCount === 0 && <div className="pile-empty">비었음</div>}
                {[3, 2, 1]
                  .filter((k) => view.deckCount >= k)
                  .map((k) => (
                    <div key={k} className={`game-card face-down stack-${k}`}>
                      {playBack ? <img src={playBack} alt="" draggable={false} /> : <div className="game-card-blank" />}
                    </div>
                  ))}
              </span>
              <span className="pile-label">덱 {view.deckCount}장</span>
            </div>
            <button className="pile discard-pile" onClick={() => setPileOpen(true)} title="버림 더미 보기 (종류별·순서대로)">
              <span className="pile-stack">
                {discardTop ? <GameCard copy={db.copiesById.get(discardTop)} card={cardOfCopy(db, discardTop)} /> : <div className="pile-empty">버림 더미</div>}
              </span>
              <span className="pile-label">버림 {view.discard.length}장</span>
            </button>
          </div>
          <div className="turn-control" data-keep-hand>
            {centerBtn && (
              <button className={`${centerBtn.next ? 'next' : ''} ${centerBtn.primary ? 'primary' : ''}`} onClick={centerBtn.onClick} disabled={centerBtn.disabled}>
                {centerBtn.label}
              </button>
            )}
          </div>
          {pendingInfo && (
            <div className="pending-info" aria-live="polite">
              <p className="pend-head">
                {pendingInfo.source != null && pendingInfo.target != null && pendingInfo.source !== pendingInfo.target ? (
                  <>
                    <span>{playerName(db, live.players[pendingInfo.source])}</span>
                    <b aria-label="에게">⟶</b>
                    <span className="pend-target">{playerName(db, live.players[pendingInfo.target])}</span>
                    <span className="pend-what">{pendingInfo.head}</span>
                  </>
                ) : (
                  <span>{pendingInfo.head}</span>
                )}
              </p>
              {pendingInfo.sub && <p className="pend-sub">{pendingInfo.sub}</p>}
            </div>
          )}
        </div>

        {spot?.copyId && !reviewing && db.copiesById.get(spot.copyId) && (
          <CardFlight key={`fl-${spot.n}`} db={db} copyId={spot.copyId} from={spot.player} to={flightDest(spot)} ms={flight.total} inFrac={flight.inFrac} outFrac={flight.outFrac} />
        )}
        {shot && !reviewing && (
          <PlayArrow key={`shot-${shot.n}`} from={shot.player} to={shot.target} delay={flight ? T.in : 0} hold={flight ? flight.total - T.in - T.out : headMs} />
        )}
        {fx?.t === 'draw' && !reviewing && (
          <DrawFlight key={`dr-${fx.n}`} back={playBack} to={fx.player === me ? 'hand' : fx.player} count={fx.count ?? 1} step={T.drawStep} cards={fx.cards} onLand={onLand} />
        )}
        {turnHead && !reviewing && <TurnBanner key={`tb-${turnHead.n}`} db={db} player={live.players[turnHead.player]} name={playerName(db, live.players[turnHead.player])} ms={headMs} />}

        {spot && !spot.copyId && !reviewing && (
          <div className="spotlight" key={spot.n} aria-live="polite">
            {spot.player != null && Number.isInteger(spot.target) && spot.target !== spot.player && (
              <p className="spot-who">
                <span>{playerName(db, live.players[spot.player])}</span>
                <b aria-label="에게">⟶</b>
                <span className="spot-who-target">{playerName(db, live.players[spot.target])}</span>
              </p>
            )}
            <p>{spot.msg}</p>
          </div>
        )}

        {roll && (
          <DiceRoll
            key={roll.n}
            values={roll.dice}
            label={`${playerName(db, live.players[roll.player])} · ${roll.label ?? ''}`}
            result={roll.result ?? (roll.ok ? '성공!' : '실패')}
            speed={speed === 'fast' ? 2.6 : speed === 'slow' ? 1.2 : 1.6}
            holdMs={speed === 'fast' ? 350 : 800}
            onDone={shiftQueue}
          />
        )}
      </div>

      {showLog && <LogPanel log={live.log} from={stepFrom} to={stepTo} onPick={jumpToLog} overlay={phone} onClose={() => setShowLog(false)} />}

      <div className={`prompt-bar ${!prompt && !buttons.length && !error ? 'is-empty' : ''}`} role="status" data-keep-hand>
        {error && <p className="prompt-error">{error}</p>}
        {prompt && <p className="prompt-text">{fixJosa(prompt)}</p>}
        {buttons.length > 0 && (
          <div className="prompt-buttons">
            {buttons.map((b) => (
              <button
                key={b.label}
                className={`${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''} ${b.ex ? 'ex' : ''} ${b.next ? 'next' : ''}`}
                disabled={b.disabled}
                onClick={b.onClick}
              >
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="my-dock" data-keep-hand>
        {dockBtns.length > 0 && (
          <div className="dock-actions">
            {dockBtns.map((b) => (
              <button key={b.label} className={b.ex ? 'ex' : ''} onClick={b.onClick}>
                {b.label}
              </button>
            ))}
          </div>
        )}
        <Seat
          p={myView}
          state={shown}
          db={db}
          back={playBack}
          apMax={apMax}
          self
          isTurn={shown.turn?.player === me}
          isActor={actor === me}
          flash={flashes[me]}
          fx={seatFx[me]}
          spot={spotSource === me ? 'source' : spotTarget === me ? 'target' : null}
          targetable={targeting && targetSet.has(me)}
          onPick={() => onSeatPick(me)}
          onOpen={() => setPlayOpen((o) => !o)}
          onCharacter={() => setSheet(me)}
          exUsable={exUsableOf(me)}
        />
      </div>

      <PlayStrip
        state={shown}
        db={db}
        player={me}
        usable={playing ? myPlayable : undefined}
        onCard={onPlayAreaCard}
        open={playOpen}
        onToggle={() => setPlayOpen((o) => !o)}
      />
      <Hand
          cards={handCards.filter((c) => !(targeting && c.copyId === selected))}
          stateOf={stateOf}
          onCardClick={onCardClick}
          pinned={discardMode || !!pickCards}
          lowerSignal={lowerSignal}
          openSignal={responding && !reviewing ? `${top.id ?? top.type}:${top.stage ?? ''}:${shown.seq ?? ''}` : null}
        />

      {targeting && (
        <>
          <div className="target-dim" aria-hidden="true" />
          <div className="staged-card" id="staged-card">
            {selected ? (
              <GameCard copy={db.copiesById.get(selected)} card={cardOfCopy(db, selected)} compact={false} />
            ) : (
              <div className="staged-ex">
                EX 스킬
                <b>{exInfo.block.name}</b>
                <span>AP {exInfo.costLabel}</span>
              </div>
            )}
          </div>
          <TargetArrow fromSelector="#staged-card" targetSelector=".seat.is-targetable" />
        </>
      )}

      {inspect && (
        <Modal bare onClose={() => setInspect(null)}>
          <div className="inspect">
            <div className="zoom-card">
              <GameCard copy={db.copiesById.get(inspect)} card={cardOfCopy(db, inspect)} compact={false} />
            </div>
            {!inspectUsable && <p className="inspect-note">지금은 쓸 수 없음</p>}
            <div className="choice-buttons">
              {inspectUsable && (
                <button className="btn-confirm" onClick={useInspected}>
                  {cardOfCopy(db, inspect)?.type === 'equipment' && !responding ? '앞에 놓기' : '사용'}
                </button>
              )}
              <button className="btn-cancel" onClick={() => setInspect(null)}>
                {inspectUsable ? '취소' : '닫기'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {menu && (
        <GameMenu
          step={menu}
          finished={!!live.winner}
          onStep={setMenu}
          onClose={() => setMenu(null)}
          onRestart={() => {
            setMenu(null)
            g.restart()
          }}
          onSetup={g.quit}
          onTitle={onExit ?? g.quit}
        />
      )}

      {confirm && (
        <Modal bare onClose={() => setConfirm(null)}>
          <div className="confirm">
            {(confirm.copyId || confirm.skill) && (
              <div className="zoom-card">
                {confirm.copyId ? (
                  <GameCard copy={db.copiesById.get(confirm.copyId)} card={cardOfCopy(db, confirm.copyId)} compact={false} />
                ) : (
                  <GameCard copy={null} card={skillCardOf(cardOfCopy(db, live.players[me].character)?.id)} compact={false} />
                )}
              </div>
            )}
            <p className="confirm-line">
              <b>{confirm.title ?? cardOfCopy(db, confirm.copyId)?.name}</b>
              {confirm.target != null && (
                <>
                  {' '}⟶ {playerName(db, live.players[confirm.target])}{' '}
                  <span className="confirm-target-hp">
                    (♥ {live.players[confirm.target].hp}/{live.players[confirm.target].maxHp}
                    {live.players[confirm.target].shield?.amount ? ` · 보호막 ${live.players[confirm.target].shield.amount}` : ''})
                  </span>
                </>
              )}
              {confirm.detail && <span className="confirm-detail"> · {confirm.detail}</span>}
            </p>
            <div className="choice-buttons">
              <button
                className="btn-confirm"
                autoFocus
                onClick={() => {
                  const a = confirm.action
                  setConfirm(null)
                  actPlay(a)
                }}
              >
                사용
              </button>
              <button className="btn-cancel" onClick={() => setConfirm(null)}>
                취소
              </button>
            </div>
          </div>
        </Modal>
      )}

      {optionPick && (
        <Modal title={optionPick.title} onClose={() => setOptionPick(null)}>
          <div className="option-list">
            {optionPick.options.map((o, k) => (
              <button
                key={k}
                className="option-item"
                onClick={() => {
                  setOptionPick(null)
                  if (o.run) o.run()
                  else act(o.action)
                }}
              >
                {o.copyId && (
                  <span className="option-card">
                    <GameCard copy={db.copiesById.get(o.copyId)} card={cardOfCopy(db, o.copyId)} compact={false} />
                  </span>
                )}
                <span>{o.label}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {choosing && (
        <Modal title={top.prompt}>
          <div className="option-list">
            {top.options.map((o) => (
              <button key={o.id} className={`option-item ${o.id === 'no' ? 'is-no' : ''}`} onClick={() => act({ type: 'CHOOSE', player: me, option: o.id })}>
                {o.copyId && (
                  <span className="option-card">
                    <GameCard copy={db.copiesById.get(o.copyId)} card={cardOfCopy(db, o.copyId)} compact={false} />
                  </span>
                )}
                <span>{o.label}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {storePick && (
        <Modal title={`${top.label}: 가져갈 카드 1장`}>
          <div className="modal-cards">
            {top.revealed.map((copyId) => (
              <button key={copyId} className="modal-card" onClick={() => setStoreZoom(copyId)}>
                <GameCard copy={db.copiesById.get(copyId)} card={cardOfCopy(db, copyId)} compact={false} />
              </button>
            ))}
          </div>
        </Modal>
      )}

      {storePick && storeZoom && top.revealed.includes(storeZoom) && (
        <Modal bare onClose={() => setStoreZoom(null)}>
          <div className="confirm">
            <div className="zoom-card">
              <GameCard copy={db.copiesById.get(storeZoom)} card={cardOfCopy(db, storeZoom)} compact={false} />
            </div>
            <div className="choice-buttons">
              <button
                className="btn-confirm"
                autoFocus
                onClick={() => {
                  const copyId = storeZoom
                  setStoreZoom(null)
                  act({ type: 'RESPOND', player: me, copyId })
                }}
              >
                선택 확정
              </button>
              <button className="btn-cancel" onClick={() => setStoreZoom(null)}>
                취소
              </button>
            </div>
          </div>
        </Modal>
      )}

      {cardPick && (
        <Modal title={`${cardOfCopy(db, cardPick.copyId).name} → ${playerName(db, live.players[cardPick.target])}: 카드 고르기`} onClose={() => setCardPick(null)}>
          <div className="modal-cards">
            {cardPick.options.map((a) =>
              a.targetCard === 'hand' ? (
                <button key="hand" className="modal-card" onClick={() => onCardPickChoose(a)}>
                  <div className="game-card face-down">{playBack ? <img src={playBack} alt="" /> : <div className="game-card-blank" />}</div>
                  <span>손패에서 무작위 1장 ({view.players[cardPick.target].handCount}장)</span>
                </button>
              ) : (
                <button key={a.targetCard} className="modal-card" onClick={() => onCardPickChoose(a)}>
                  <GameCard copy={db.copiesById.get(a.targetCard)} card={cardOfCopy(db, a.targetCard)} compact={false} />
                </button>
              ),
            )}
          </div>
        </Modal>
      )}

      {panel != null && (
        <Modal title={`${playerName(db, shown.players[panel])} — 플레이 영역`} onClose={() => setPanel(null)} wide>
          <PlayerSummary state={shown} view={view} db={db} player={panel} apMax={apMax} onCharacter={() => setSheet(panel)} />
          <PlayArea state={shown} db={db} player={panel} onCard={setZoom} />
        </Modal>
      )}

      {board && (
        <Modal title="플레이어 현황" onClose={() => setBoard(false)} wide>
          <StatusBoard
            state={shown}
            view={view}
            db={db}
            apMax={apMax}
            onOpen={(i) => {
              setBoard(false)
              setPanel(i)
            }}
            onCharacter={(i) => setSheet(i)}
          />
        </Modal>
      )}

      {sheet != null && (
        <Modal bare onClose={() => setSheet(null)}>
          <CharacterSheet db={db} characterCopy={shown.players[sheet].character} player={sheet} state={shown} />
        </Modal>
      )}

      {pileOpen && (
        <Modal title="버림 더미" onClose={() => setPileOpen(false)} wide>
          <DiscardView db={db} discard={view.discard} log={shown.log} players={shown.players} onZoom={setZoom} />
        </Modal>
      )}

      {zoom && (
        <Modal bare onClose={() => setZoom(null)}>
          <div className="zoom-card tips-on">
            <GameCard copy={db.copiesById.get(zoom)} card={cardOfCopy(db, zoom)} compact={false} />
          </div>
        </Modal>
      )}

      {live.winner && !reviewing && (
        <Modal title={`${TEAM_LABEL[live.winner.team] ?? live.winner.team} 승리!`}>
          <ul className="result-list">
            <li className="result-head">
              <span />
              <span>역할</span>
              <span>상태</span>
              <span>평점</span>
              <span>피해</span>
              <span>처치</span>
              <span>아군 피해</span>
              <span>회복</span>
            </li>
            {rateGame(db, live).map((r) => {
              const p = live.players[r.player]
              const q = r.parts
              return (
                <li key={p.index} className={live.winner.players.includes(p.index) ? 'won' : ''}>
                  <span>{playerName(db, p)}</span>
                  <span>{cardOfCopy(db, p.roleCard)?.name}</span>
                  <span>{p.alive ? `생존 (${p.hp}/${p.maxHp})` : `${q.rounds}R 전투 불능`}</span>
                  <span className={`grade grade-${r.grade}`} title={`점수 ${r.score}`}>
                    {r.grade}
                  </span>
                  <span>{+q.dmg.toFixed(1)}</span>
                  <span>{q.kills}</span>
                  <span>{q.friendly + q.teamKills ? `${q.friendly}${q.teamKills ? ` · 처치 ${q.teamKills}` : ''}` : 0}</span>
                  <span>{q.heal}</span>
                </li>
              )
            })}
          </ul>
          <div className="prompt-buttons">
            <button onClick={() => setViewIndex(Math.max(0, history.length - 2))}>돌려보기</button>
            <button className="primary" onClick={g.restart}>
              같은 시드로 다시
            </button>
            <button onClick={g.quit}>새 게임 설정</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/** 창. bare = 배경·테두리 없이 내용(카드)만 띄움 */
const MENU_CONFIRM = {
  title: { title: '타이틀 화면으로 나갈까요?', ok: '게임 포기하고 나가기' },
  setup: { title: '게임 설정으로 돌아갈까요?', ok: '게임 포기하고 설정으로' },
  restart: { title: '처음부터 다시 할까요?', ok: '처음부터 다시' },
}

/**
 * 게임 메뉴: 언제든 게임을 그만두고 나가기. 진행 중이면 한 번 더 확인한다 (게임은 저장되지 않음).
 * 메뉴가 열려 있는 동안 컴퓨터 진행은 멈춘다.
 */
function GameMenu({ step, finished, onStep, onClose, onRestart, onSetup, onTitle }) {
  const run = { title: onTitle, setup: onSetup, restart: onRestart }
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && (step === 'open' ? onClose() : onStep('open'))
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, onClose, onStep])
  // 끝난 게임은 확인 없이 바로
  const pick = (kind) => (finished ? run[kind]() : onStep(kind))

  if (step !== 'open') {
    const c = MENU_CONFIRM[step]
    return (
      <Modal title={c.title} onClose={() => onStep('open')}>
        <p className="menu-warn">진행 중인 게임은 저장되지 않고 사라집니다.</p>
        <div className="prompt-buttons">
          <button className="danger" onClick={run[step]}>
            {c.ok}
          </button>
          <button onClick={() => onStep('open')}>취소</button>
        </div>
      </Modal>
    )
  }
  return (
    <Modal title="메뉴" onClose={onClose}>
      <div className="game-menu">
        <button className="primary" onClick={onClose}>
          게임으로 돌아가기
        </button>
        <button onClick={() => pick('restart')} title="같은 덱·인원·시드·캐릭터로 처음부터">
          ⟳ 같은 시드로 처음부터
        </button>
        <button onClick={() => pick('setup')}>게임 설정으로</button>
        <button className="danger" onClick={() => pick('title')}>
          타이틀 화면으로 (게임 포기)
        </button>
      </div>
    </Modal>
  )
}

function Modal({ title, children, onClose, wide = false, bare = false }) {
  return (
    <div className={`modal-backdrop ${bare ? 'is-bare' : ''}`} onClick={onClose} data-keep-hand>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${bare ? 'modal-bare' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        {title && <h2>{title}</h2>}
        {children}
        {onClose && (
          <button className="modal-close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * 게임 로그. 돌려보기 중이면 그 단계에서 생긴 줄(from~to)을 강조하고, 그 뒤의 줄은 흐리게.
 * 줄을 누르면 그 일이 일어난 단계로 돌려본다.
 */
function LogPanel({ log, from, to, onPick, overlay = false, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (from != null) el.querySelector('.log-hl')?.scrollIntoView({ block: 'center' })
    else el.scrollTop = el.scrollHeight
  }, [log.length, from])
  return (
    <aside className={`log-panel ${overlay ? 'log-overlay' : ''}`} ref={ref} aria-label="게임 로그" data-keep-hand>
      {overlay && (
        <div className="log-overlay-head">
          <b>로그</b>
          <button type="button" onClick={onClose} aria-label="로그 닫기">
            ✕
          </button>
        </div>
      )}
      {log.map((e) => {
        const hl = from != null && e.n >= from && e.n <= to
        const future = to != null && e.n > to
        return (
          <p key={e.n} className={`log-${e.t} ${hl ? 'log-hl' : ''} ${future ? 'log-future' : ''}`} onClick={() => onPick(e.n)} title="이 장면으로 돌려보기">
            {e.msg}
          </p>
        )
      })}
    </aside>
  )
}
