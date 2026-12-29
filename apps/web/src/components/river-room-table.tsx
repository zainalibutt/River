'use client'

import {
  type Card,
  type Cosmetic,
  cosmeticCatalogue,
  DEFAULT_STAKE,
  itemCatalogue,
  type TableSummary,
} from '@river/engine'
import type { RoomView } from '@river/server'
import type { ClientRoomCommand, ServerMessage } from '@river/server/wire'
import type { SupabaseClient } from '@supabase/supabase-js'
import dynamic from 'next/dynamic'
import {
  Component,
  type CSSProperties,
  type FormEvent,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { FriendInvites } from '@/components/friend-invites'
import { PhoneTable } from '@/components/phone-table'
import { RiverHandHistory } from '@/components/river-hand-history'
import { RiverLobby } from '@/components/river-lobby'
import { RiverSettings, usePreferences } from '@/components/river-settings'
import type { HoleSeat } from '@/components/river-venue-scene'
import { RollingAmount } from '@/components/rolling-amount'
import { ActionMenu } from '@/components/room-table/action-menu'
import { HowItWent, ShowOrMuck, stillOffered } from '@/components/room-table/after-hand'
import { ChatPanel, ChatToggle } from '@/components/room-table/chat-panel'
import { SecondsLeft } from '@/components/room-table/dial'
import { DressingHand } from '@/components/room-table/dressing-hand'
import { HoldAction } from '@/components/room-table/hold-action'
import { StripIcon } from '@/components/room-table/icons'
import { focusFirstAction, setKeyboardDriven } from '@/components/room-table/keyboard-focus'
import { type Person, PersonCard } from '@/components/room-table/person-card'
import { RabbitHunt } from '@/components/room-table/rabbit-hunt'
import { RoomSeat } from '@/components/room-table/room-seat'
import { SaveTicket } from '@/components/room-table/save-ticket'
import { ShopButton } from '@/components/room-table/shop-button'
import { ShowdownStage } from '@/components/room-table/showdown-stage'
import { SoundMenu } from '@/components/room-table/sound-menu'
import { TableCluster } from '@/components/room-table/table-cluster'
import {
  actionFlagsAfter,
  emptyView,
  eventNotice,
  type KickState,
  kickCopy,
  orderedSeats,
  verifyCopy,
  verifyHeadline,
  verifyStatusLabel,
  waitingCopy,
} from '@/components/room-table/table-copy'
import { UpgradePanel, type UpgradeState } from '@/components/room-table/upgrade-panel'
import { Table2D, type TablePresentation } from '@/components/table-2d/table-2d'
import { TableModal } from '@/components/table-modal'
import type { SeatActionFlag } from '@/components/table-pieces'
import { type AnimationCue, CUE_HISTORY, cuesForEvents, endsHand, peekCue } from '@/lib/animation'
import {
  createRiverAuthClient,
  ensureRiverSession,
  loadBrowserAuthConfig,
  upgradeRiverSession,
} from '@/lib/auth'
import { botAdmissionDestination } from '@/lib/bot-capabilities'
import { affordableBuyIn } from '@/lib/buy-in'
import { type ChipMoment, chipMomentFor } from '@/lib/chip-flow'
import { markFirstHandPlayed } from '@/lib/first-hand'
import { type HandStory, offerOf, peopleOf, type ShowOffer, storyOf } from '@/lib/hand-story'
import { type SessionHand, withCardsShown, withSettledHands } from '@/lib/history'
import { isHousePlayer } from '@/lib/house-player'
import { bubblesWithout, feedWithout, unheard } from '@/lib/mutes'
import { phoneViewport, phoneWindow } from '@/lib/phone-layout'
import { censorProfanity as maskProfanity } from '@/lib/preferences'
import { formatAmount } from '@/lib/presentation'
import { canArmPreset, type PresetKind, resolvePreset, shouldClearPreset } from '@/lib/preset'
import { type RepFlash, repFlashFor, shouldShowRate } from '@/lib/rep-feedback'
import { sendReport } from '@/lib/report'
import { dismissSavePrompt, savePromptDue } from '@/lib/save-prompt'
import { marksShown, type SeatMark, type Shown } from '@/lib/seat-marks'
import {
  type PendingSeatRequest,
  requeueSeatRequest,
  seatChangeOpen,
  seatRequestOpen,
  toggleSeatRequest,
} from '@/lib/seat-request'
import {
  actionLabel,
  equippedRatePercent,
  isActionable,
  type OwnedEntry,
  shopRows,
} from '@/lib/shop'
import {
  beforeAwards,
  cardsTurned,
  type ShowdownPlan,
  showdownPlanFor,
  showingSeat,
} from '@/lib/showdown-plan'
import {
  appendSocialEvent,
  applySpeaking,
  bubbleFor,
  FEED_LIMIT,
  normaliseChat,
  type SeatBubble,
  type SocialFeedEntry,
  withBubble,
} from '@/lib/social'
import {
  defaultRiverSocketUrl,
  RiverSocket,
  type RiverSocketState,
  type SocketLike,
} from '@/lib/socket'
import { openTableAddress } from '@/lib/start-table'
import { LANDSCAPE } from '@/lib/table-2d-geometry'
import { tableNow } from '@/lib/table-clock'
import { tableSound } from '@/lib/table-sound'
import {
  initialRoomTarget,
  LAST_TABLE_KEY,
  markLeftSeated,
  rememberedTable,
  rememberTable,
  shortTableLink,
} from '@/lib/table-target'
import { readTableView, writeTableView } from '@/lib/table-view'
import { THREE_D, TRAIN_ROOM } from '@/lib/three-d'
import { useInterfaceSound } from '@/lib/use-interface-sound'
import { useQuiet } from '@/lib/use-quiet'
import { supports3DPlayerCount, venueOf, worldSeats } from '@/lib/venue'
import {
  evidenceAgrees,
  type HandEvidence,
  observeHand,
  type VerifyResult,
  verifyHand,
} from '@/lib/verify'
import { canDrawRoom, useRoomOffered } from '@/lib/webgl'
import '@/app/styles/table-controls.css'

/**
 * Bots carry an id the server gives nothing else - see botPlayerId there. The table uses it
 * to leave a bot's looks at its cards to the server, which decides when a bot looks.
 */

/** Mirrors the server: a second press inside most of a look is the same look. */
const LOOK_INTERVAL_MS = 1_200
/** A Tab released this soon is a tap: it moves to your actions instead of reading the table. */
const TAB_TAP_MS = 250

const NOWHERE: readonly number[] = []

/** How many chip moments the running list keeps. The scene only reads the newest few. */
const CHIP_HISTORY = 16

/**
 * The 3D room, reachable only where lib/three-d offers it. Everywhere else this is null, and
 * the room's code - three.js, the scene, the venue files it preloads - is never fetched. The
 * check on production stays beside the import, here and below, so that the bundler can drop it.
 */
const RiverVenue =
  (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_RIVER_3D_PUBLIC === 'on') &&
  THREE_D
    ? dynamic(() => import('@/components/river-venue').then((module) => module.RiverVenue), {
        ssr: false,
      })
    : null

/** What is over the carriage while it loads. Fetched with the table, so that it is there at once. */
const carriageScreen =
  (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_RIVER_3D_PUBLIC === 'on') &&
  TRAIN_ROOM
    ? () => import('@/stylised/loading-screen').then((module) => module.LoadingScreen)
    : null
/** Where chips buy clothes and keepsakes. It is part of the carriage, so it comes with it. */
const Cloakroom =
  carriageScreen === null
    ? null
    : dynamic(() => import('@/stylised/cloakroom').then((module) => module.Cloakroom), {
        ssr: false,
      })
const CarriageScreen = carriageScreen === null ? null : dynamic(carriageScreen, { ssr: false })

/** A 3D room that will not open is no reason to lose the table: whoever put it up shows the 2D one. */
class VenueGuard extends Component<{ onFail: () => void; children: ReactNode }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    this.props.onFail()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

/** How soon a dropped table tries again, and the longest it waits between tries. */
/** How long somebody else's quick look holds their cards up: the length of a look. */
const GLANCE_MS = 1_400
/** How long a sit that did not land waits before the table tries to seat you again. */
const AUTO_SIT_RETRY_MS = 2_500
const RECONNECT_FIRST_MS = 900
const RECONNECT_CEILING_MS = 10_000
/** How long the table takes to come up from black when it first appears. */
/** The longest your turn waits for the room to catch up. */
/** Where the pot's figure is kept among the plates that the room puts in place. */
const TURN_WAITS_MS = 4_000
/** How long the room has to say that it has not shown something yet. */
const ROOM_ANSWERS_MS = 180
const TABLE_FADE_MS = 500
type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline'

/**
 * Back to the club, forgetting the table. A remembered table exists so a reload
 * finds the seat that holds your buy-in; once the stack is back in the bankroll
 * it would only put Play straight back at the table you just left.
 */
function returnToClub(to = '/'): void {
  try {
    window.localStorage.removeItem(LAST_TABLE_KEY)
  } catch {
    // Storage can be unavailable. Remembering the table costs a rejoin, not chips.
  }
  window.location.assign(to)
}

function browserFairnessSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** `every` is null where whoever shows the time counts it: each count here draws every control again. */
function useTurnRemaining(deadline: number | null, every: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (deadline === null || every === null) return
    const update = () => setNow(Date.now())
    update()
    const interval = window.setInterval(update, every)
    return () => window.clearInterval(interval)
  }, [deadline, every])
  return deadline === null ? null : Math.max(0, deadline - (every === null ? Date.now() : now))
}

/**
 * The stage is drawn at one size and scaled to the window, so on a small laptop everything on
 * it shrinks. The table can; what is read and pressed is given some of that back.
 */
export function hudScale(stageScale: number): number {
  return Math.round(Math.min(1.24, Math.max(1, 0.88 / stageScale)) * 1000) / 1000
}

/** How long a hand somebody chose to turn over stays up over their head. */
const SHOWN_FOR_MS = 4500

/** A scripted table: a socket that replays recorded hands, and no account behind it. */
export interface TableLab {
  createSocket: (url: string) => SocketLike
}

export function RiverRoomTable({ lab }: { lab?: TableLab } = {}) {
  const [
    {
      roomId,
      inviteCode,
      expired,
      venueId: initialVenue,
      botSeats: requestedBotSeats,
      botPreset: requestedBotPreset,
      maxSeats: requestedMaxSeats,
      open: requestedOpen,
    },
  ] = useState(initialRoomTarget)
  const [view, setView] = useState<RoomView>(() => emptyView('pending', initialVenue))
  // How many seats fill with bots on the deal. Not part of the room view,
  // because it is the server's arrangement rather than the table's state.
  const [botSeats, setBotSeats] = useState(0)
  // The table owns the venue, not this browser. The link's venue only decides
  // which room a new table opens in; once a snapshot arrives the server is the
  // authority, so two players can never be sitting in different rooms.
  const venueId = view.venueId
  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const [notice, setNotice] = useState<string | null>(null)
  /** Why the last line said was not passed on, until something else is. */
  const [chatStopped, setChatStopped] = useState<string | null>(null)
  const [joinCode, setJoinCode] = useState(inviteCode ?? '')
  const [upgradeState, setUpgradeState] = useState<UpgradeState>(expired ? 'expired' : 'idle')
  // Whether the server knows this player by an account rather than as a guest.
  const [signedIn, setSignedIn] = useState(false)
  const [upgradeEmail, setUpgradeEmail] = useState('')
  const [kick, setKick] = useState<KickState>(null)
  // A stand, rebuy or leave waiting for the gap between hands, or sent and
  // waiting for the server. The socket handler is bound once per table, so it
  // reads the ref to tell which reply answers it.
  const [seatRequest, setSeatRequest] = useState<PendingSeatRequest | null>(null)
  const seatRequestRef = useRef<PendingSeatRequest | null>(null)
  /** Where leaving leads: the front page, unless another table was chosen from the list. */
  const goingTo = useRef('/')
  const [peek, setPeek] = useState(false)
  const [platesHeld, setPlatesHeld] = useState(false)
  const [seatActions, setSeatActions] = useState<ReadonlyMap<string, SeatActionFlag>>(
    () => new Map(),
  )
  // The showdown being told, one hand at a time, and how far into it the table is.
  const [showdown, setShowdown] = useState<ShowdownPlan | null>(null)
  const [showdownAtMs, setShowdownAtMs] = useState(-1)
  const showdownSetAt = useRef<number | null>(null)
  /** What the 3D room last said about its own dealing: null where a room says nothing. */
  const [felt, setFelt] = useState<({ board: number; paysAt: number | null } & Shown) | null>(null)
  const onFelt = useCallback((news: { board: number; paysInMs: number | null } & Shown) => {
    setFelt({
      pending: news.pending,
      behind: news.behind,
      fresh: news.fresh ?? false,
      acting: news.acting ?? null,
      board: news.board,
      paysAt: news.paysInMs === null ? null : tableNow() + news.paysInMs,
    })
  }, [])
  // How far the felt has got through the hand, and what waits for the showdown to be told.
  const [presentation, setPresentation] = useState<TablePresentation>({
    boardShown: 0,
    showdownStartsAt: null,
  })
  const afterShowdown = useRef<(() => void)[]>([])
  // Seats whose player is holding their cards up - yours, and everybody else's.
  const [heldPeeks, setHeldPeeks] = useState<readonly number[]>([])
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null)
  const [raiseTo, setRaiseTo] = useState(0)
  const [stageScale, setStageScale] = useState(2 / 3)
  const [viewport, setViewport] = useState({ width: 1920, height: 1080 })
  // The 2D table is River v1. The 3D room is heavy and not ready to show, so it stays behind
  // a developer switch, and without the switch its code and assets never load at all. With the
  // switch on, it still only takes tables its ring can seat.
  const [graphicsMode, setGraphicsMode] = useState<'two' | 'three'>('two')
  /** Whether this browser can draw it. Where it cannot, what was once chosen is kept and not acted on. */
  const roomOffered = useRoomOffered()
  const [heroDealt, setHeroDealt] = useState(true)
  useEffect(() => {
    if (!phoneWindow() && canDrawRoom()) void carriageScreen?.()
    // The view asked for on the front page, or the one the player was last in.
    setGraphicsMode(readTableView(window.localStorage))
  }, [])
  /** The carriage's curtain is up: opening the room stops the page, so it comes second. */
  const [curtain, setCurtain] = useState(false)
  const curtainUp = useCallback(() => setCurtain(true), [])
  const flatAgain = useCallback(() => {
    setGraphicsMode('two')
    setCurtain(false)
    setNotice('The 3D room would not open. The table goes on here.')
  }, [])
  const supportsThree = TRAIN_ROOM
    ? view.seats.length >= 2 && view.seats.length <= 9
    : supports3DPlayerCount(view.seats.length)
  // The phone's table is always flat, whichever view was last asked for.
  const phone = phoneViewport(viewport.width, viewport.height)
  const activeGraphicsMode = roomOffered && supportsThree && !phone ? graphicsMode : 'two'
  const [preset, setPreset] = useState<PresetKind | null>(null)
  const presetFiredFor = useRef<string | null>(null)
  const [presetNotice, setPresetNotice] = useState<string | null>(null)
  const viewRef = useRef<RoomView>(emptyView())
  const [feed, setFeed] = useState<readonly SocialFeedEntry[]>([])
  // The same settings the menu keeps, changeable here without leaving the table.
  const [preferences, setPreferences] = usePreferences()
  // Whether a losing hand is shown at a showdown is the server's to apply, so it is told
  // once the table has answered and again whenever the setting changes.
  const answered = view.selfId !== 'pending'
  useEffect(() => {
    if (connection !== 'connected' || !answered) return
    try {
      socketRef.current?.command({ kind: 'showHands', always: preferences.showLosingHands })
    } catch {
      // Sent again on the next connection.
    }
  }, [connection, answered, preferences.showLosingHands])
  const [settingsOpen, setSettingsOpen] = useState(false)
  // The socket handler is bound once per table, so it reads the profanity
  // setting through a ref: a setting changed at the table applies to the next
  // line said, and changing it never reconnects the table.
  const censorRef = useRef(preferences.censorProfanity)
  useEffect(() => {
    censorRef.current = preferences.censorProfanity
  }, [preferences.censorProfanity])
  // Every amount at the table is in chips, or in this table's big blinds for a
  // player who has asked for that. The view names its stake rather than
  // carrying its blinds, and every table plays the one stake the engine
  // defines, which is where the raise step already reads its big blind.
  const bigBlind = preferences.amountsInBigBlinds ? DEFAULT_STAKE.bigBlind : null
  const [speaking, setSpeaking] = useState<ReadonlySet<string>>(() => new Set())
  const [chatDraft, setChatDraft] = useState('')
  const [socialOpen, setSocialOpen] = useState(false)
  // Lines said at the table, up for a moment at the speaker's seat, and how many arrived while
  // the log was shut. The socket handler is bound once, so it reads whether the log is open
  // through a ref.
  const [bubbles, setBubbles] = useState<readonly SeatBubble[]>([])
  const bubbleSerial = useRef(0)
  // Who each unread line is from, so that a mute takes theirs off the count.
  const [unreadFrom, setUnreadFrom] = useState<readonly string[]>([])
  const socialOpenRef = useRef(false)
  // Whose card is open in the panel, and whether a seat opened it: that one shuts the panel again.
  const [person, setPerson] = useState<(Person & { fromSeat: boolean }) | null>(null)
  useEffect(() => {
    socialOpenRef.current = socialOpen
    if (socialOpen) setUnreadFrom([])
    else setPerson(null)
  }, [socialOpen])
  // A fresh token for the friends route; the motion lab has no account and gets none.
  const friendsToken = useCallback(async () => {
    const auth = authRef.current
    if (auth === null) throw new Error('no account')
    return (await ensureRiverSession(auth)).access_token
  }, [])
  const [account, setAccount] = useState<SupabaseClient | null>(null)
  const {
    quiet,
    now: quietNow,
    muted,
    blocked,
    setMute,
    setBlock,
  } = useQuiet(account, friendsToken)
  const heardFeed = useMemo(() => feedWithout(feed, quiet), [feed, quiet])
  const heardBubbles = useMemo(() => bubblesWithout(bubbles, quiet), [bubbles, quiet])
  const unread = unreadFrom.filter((playerId) => !quiet.has(playerId)).length
  // Everybody else here, and anybody muted who spoke and has gone, who could not be found otherwise.
  const people = useMemo(() => {
    const here = new Map<string, string>()
    for (const { playerId, name } of view.seats) {
      if (playerId !== null) here.set(playerId, name ?? 'Player')
    }
    for (const { playerId, name } of feed) {
      if (quiet.has(playerId) && !here.has(playerId)) here.set(playerId, name)
    }
    here.delete(view.selfId)
    return [...here].map(([playerId, name]): Person => ({ playerId, name }))
  }, [view.seats, view.selfId, feed, quiet])
  useEffect(() => {
    if (bubbles.length === 0) return
    const soonest = Math.min(...bubbles.map((bubble) => bubble.until))
    const timer = window.setTimeout(
      () => setBubbles((current) => current.filter((bubble) => bubble.until > Date.now())),
      Math.max(0, soonest - Date.now()) + 20,
    )
    return () => window.clearTimeout(timer)
  }, [bubbles])
  const [repFlash, setRepFlash] = useState<RepFlash | null>(null)
  const [balance, setBalance] = useState(0)
  const [ownedItems, setOwnedItems] = useState<readonly OwnedEntry[]>([])
  const [shopOpen, setShopOpen] = useState(false)
  const [shopTab, setShopTab] = useState<'items' | 'wear'>('items')
  const [ownedCosmetics, setOwnedCosmetics] = useState<
    readonly { cosmeticId: string; slot: string; equipped: boolean }[]
  >([])
  const [cues, setCues] = useState<readonly AnimationCue[]>([])
  // Chips on the move, worked out from each message against the one before it. The view the
  // last moment was measured from is kept here rather than read from state, because two
  // messages can arrive before a render and the second must be measured from the first.
  const [chipMoments, setChipMoments] = useState<readonly ChipMoment[]>([])
  const chipView = useRef<RoomView | null>(null)
  const chipSerial = useRef(0)
  // Who folded this hand. The view forgets the moment the hand is over - every seat reads
  // as not folded between hands - and a folded hand must not turn face up at the showdown.
  const foldedThisHand = useRef<{ hand: number; seats: Set<number> }>({
    hand: 0,
    seats: new Set(),
  })
  const cueSerial = useRef(0)
  // A running list rather than the latest batch - see AnimationCue.serial for what the
  // latest batch used to lose.
  const pushCues = useCallback((next: readonly AnimationCue[]) => {
    if (next.length === 0) return
    const stamped = next.map((cue) => {
      cueSerial.current += 1
      return { ...cue, serial: cueSerial.current }
    })
    setCues((current) => [...current, ...stamped].slice(-CUE_HISTORY))
  }, [])
  // Anyone standing for an all-in sits back down when a hand finishes, and the scene needs
  // to be told each time rather than once.
  const [handsFinished, setHandsFinished] = useState(0)
  const [saveDismissed, setSaveDismissed] = useState(false)
  const guest = !signedIn && upgradeState !== 'complete'
  const askToSave =
    !saveDismissed &&
    lab === undefined &&
    savePromptDue({
      guest,
      handsFinished,
      storage: typeof window === 'undefined' ? null : window.localStorage,
      nowMs: Date.now(),
    })
  const notNowSave = () => {
    dismissSavePrompt(window.localStorage, Date.now())
    setSaveDismissed(true)
  }
  const [hands, setHands] = useState<readonly SessionHand[]>([])
  // What a player may still turn over once a hand is done, what others chose to, and how the last
  // one that was lost was lost.
  const [offer, setOffer] = useState<ShowOffer | null>(null)
  const [turnedOver, setTurnedOver] = useState<readonly { seat: number; cards: readonly Card[] }[]>(
    [],
  )
  const [lost, setLost] = useState<HandStory | null>(null)
  // The rabbit for the hand just ended early: offered once it is settled, its cards once
  // somebody asks, gone when the next hand is dealt.
  const [rabbit, setRabbit] = useState<{ handNumber: number; cards: Card[] | null } | null>(null)
  // Bumped on every reconnect, so the felt lays the next view out rather than dealing it.
  const [resync, setResync] = useState(0)
  // A hand played to the end here ends the first-hand coaching for good.
  useEffect(() => {
    if (hands.length > 0) markFirstHandPlayed()
  }, [hands.length])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [tables, setTables] = useState<readonly TableSummary[]>([])
  const [lobbyOpen, setLobbyOpen] = useState(false)
  // The table code shows on demand rather than all the time: INVITE copies the
  // link, then holds the code up briefly for reading out to someone in the room.
  const [inviteShown, setInviteShown] = useState(false)
  const [verifyOpen, setVerifyOpen] = useState(false)
  const [verify, setVerify] = useState<VerifyResult>({
    status: 'idle',
    recomputedCommit: null,
    deckEntropy: null,
    cardsChecked: 0,
  })
  // The table comes up from black when this screen first appears, and at no
  // other time. The veil belongs to the screen rather than to the connection,
  // so a table that drops and reconnects carries on without fading again, and
  // it is removed once it has run so nothing later can start it over. It is
  // also removed at once for a player who has asked for less motion, where it
  // never shows at all.
  const [arriving, setArriving] = useState(true)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setArriving(false)
      return
    }
    // The fade can end before the page is interactive, when there is nobody
    // listening for the end of it.
    const timer = window.setTimeout(() => setArriving(false), TABLE_FADE_MS * 2)
    return () => window.clearTimeout(timer)
  }, [])

  // What this table showed during each hand, kept so the check at the reveal
  // is against what was seen then, not only against the snapshot that reveals.
  const evidenceRef = useRef<HandEvidence | null>(null)
  const ownSeedRef = useRef<{ handNumber: number; seed: string } | null>(null)
  const settledRef = useRef<{ handNumber: number; seed: string; result: VerifyResult } | null>(null)
  useEffect(() => {
    let cancelled = false
    const ownSeed =
      ownSeedRef.current?.handNumber === view.handNumber ? ownSeedRef.current.seed : null
    const evidence = observeHand(evidenceRef.current, view, ownSeed)
    evidenceRef.current = evidence
    const settled = settledRef.current
    if (
      settled !== null &&
      settled.handNumber === view.handNumber &&
      settled.seed === view.revealedSeed
    ) {
      setVerify(settled.result)
      return
    }
    const seats = view.seats.map((seat) =>
      seat.playerId === view.selfId &&
      (seat.hole?.length ?? 0) === 0 &&
      evidence.ownHole.length === 2
        ? { ...seat, hole: [...evidence.ownHole] }
        : seat,
    )
    const fallbacks =
      view.fallbackCommit != null && view.fallbackSeeds != null
        ? { commit: view.fallbackCommit, seeds: view.fallbackSeeds }
        : null
    void verifyHand(
      view.commit,
      view.revealedSeed,
      view.clientSeeds,
      { board: view.board, seats },
      fallbacks,
    ).then((result) => {
      if (cancelled) return
      const checked: VerifyResult =
        result.status === 'match' && !evidenceAgrees(evidence, view)
          ? { ...result, status: 'mismatch' }
          : result
      // Once a hand is revealed its verdict is final: what happens at the
      // table afterwards, a stand that clears the seat, cannot change it.
      if (view.revealedSeed !== null && checked.status !== 'live') {
        settledRef.current = {
          handNumber: view.handNumber,
          seed: view.revealedSeed,
          result: checked,
        }
      }
      setVerify(checked)
    })
    return () => {
      cancelled = true
    }
  }, [view])
  const socketRef = useRef<RiverSocket | null>(null)
  /** The same, for what is drawn from it. */
  const [line, setLine] = useState<RiverSocket | null>(null)
  const authRef = useRef<SupabaseClient | null>(null)
  const kickRef = useRef<KickState>(null)
  const nameRef = useRef('Guest')
  const seatRefs = useRef(new Map<string, HTMLElement>())
  const reconnectRef = useRef<number | null>(null)
  const connectRef = useRef<(() => void) | null>(null)
  const inviteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (inviteTimerRef.current !== null) clearTimeout(inviteTimerRef.current)
    },
    [],
  )

  useEffect(() => {
    if (notice === null || connection !== 'connected') return
    const currentNotice = notice
    const timer = window.setTimeout(
      () => setNotice((current) => (current === currentNotice ? null : current)),
      2600,
    )
    return () => window.clearTimeout(timer)
  }, [connection, notice])

  const command = useCallback((next: ClientRoomCommand) => {
    try {
      socketRef.current?.command(next)
    } catch {
      setNotice('Reconnecting…')
    }
  }, [])

  // Send the waiting seat change if the room will take it. The socket handler
  // calls this as soon as a snapshot opens the gap, because waiting for a render
  // cost a slow machine two of the gap's three seconds and the next hand had
  // started by the time the request landed. The ref keeps it to one send.
  const flushSeatRequest = useCallback((phase: RoomView['phase']) => {
    const waiting = seatRequestRef.current
    if (waiting === null || waiting.requestId !== null || !seatRequestOpen(waiting.request, phase))
      return
    try {
      const requestId = socketRef.current?.command(waiting.request) ?? null
      const sent = requestId === null ? null : { ...waiting, requestId }
      seatRequestRef.current = sent
      setSeatRequest(sent)
    } catch {
      seatRequestRef.current = null
      setNotice('Reconnecting…')
      setSeatRequest(null)
    }
  }, [])

  useEffect(() => {
    let disposed = false
    let unsubscribeMessage: (() => void) | null = null
    let unsubscribeState: (() => void) | null = null
    let unsubscribeAuth: (() => void) | null = null
    // One retry pending at a time, backing off while the server stays away. A lost socket
    // and a failed attempt can both ask for one, and two would open two sockets.
    let retryMs = RECONNECT_FIRST_MS
    const reconnect = (afterMs: number) => {
      if (reconnectRef.current !== null) window.clearTimeout(reconnectRef.current)
      reconnectRef.current = window.setTimeout(() => {
        reconnectRef.current = null
        void connect()
      }, afterMs)
    }
    const connect = async (): Promise<void> => {
      setConnection((previous) => (previous === 'connected' ? 'reconnecting' : 'connecting'))
      try {
        // The motion lab replays recorded hands over a socket of its own and signs nobody in,
        // so it never creates a guest.
        let accessToken = 'motion-lab'
        if (lab === undefined) {
          const config = await loadBrowserAuthConfig()
          if (disposed) return
          const auth = createRiverAuthClient(config)
          authRef.current = auth
          const session = await ensureRiverSession(auth)
          if (disposed) return
          accessToken = session.access_token
          // Each refreshed token goes to the server over the open socket.
          unsubscribeAuth?.()
          const { data } = auth.auth.onAuthStateChange((event, next) => {
            if (event === 'TOKEN_REFRESHED' && next !== null) {
              socketRef.current?.refreshToken(next.access_token)
            }
          })
          unsubscribeAuth = () => data.subscription.unsubscribe()
        }
        const url = defaultRiverSocketUrl(window.location)
        const socket = new RiverSocket(
          lab === undefined ? { url } : { url, createSocket: lab.createSocket },
        )
        socketRef.current = socket
        socket.leaveOut((event) => unheard(event, quietNow.current))
        setLine(socket)
        // Whatever moved while the socket was down moved without us; the first view after a
        // reconnect says where things are and moves nothing.
        chipView.current = null
        unsubscribeMessage = socket.subscribe((message: ServerMessage) => {
          if (message.kind === 'authenticated') {
            setSignedIn(!message.anonymous)
            setAccount(message.anonymous ? null : authRef.current)
            return
          }
          if (message.kind === 'error') {
            const destination = botAdmissionDestination(message.code)
            if (destination !== null) {
              window.location.assign(destination)
              return
            }
            if (message.code === 'chat_refused') {
              setChatStopped(message.message)
              return
            }
            const refused = seatRequestRef.current
            if (
              refused !== null &&
              message.requestId !== null &&
              refused.requestId === message.requestId
            ) {
              // Usually refused because the next hand began before it landed. It
              // waits for another gap, and says nothing unless it gives up.
              const retry = requeueSeatRequest(refused)
              seatRequestRef.current = retry
              setSeatRequest(retry)
              if (retry !== null) return
            }
            setNotice(message.message)
            return
          }
          if (message.kind === 'tables') {
            setTables(message.tables)
            return
          }
          if (message.kind === 'social') {
            const event = message.event
            // Somebody else looking at their cards. Your own look already played when you
            // pressed, without waiting for the round trip.
            if (event.kind === 'peeked' && event.playerId !== viewRef.current.selfId) {
              const looking = viewRef.current.seats.find(
                (entry) => entry.playerId === event.playerId,
              )
              if (looking !== undefined) {
                if (event.holding !== false) pushCues([peekCue(looking.seat)])
                // A look with no hold in it - a bot's, which the server sends with
                // nothing to press - is a glance: the cards come up for as long as a
                // look takes and go down on their own. The felt only drew held looks,
                // so every bot read its cards where nobody could see it.
                const glancing = glanceTimers.current.get(looking.seat)
                if (glancing !== undefined) {
                  window.clearTimeout(glancing)
                  glanceTimers.current.delete(looking.seat)
                }
                if (event.holding !== false) {
                  setHeldPeeks((held) =>
                    held.includes(looking.seat) ? held : [...held, looking.seat],
                  )
                }
                if (event.holding === undefined) {
                  const seat = looking.seat
                  glanceTimers.current.set(
                    seat,
                    window.setTimeout(() => {
                      glanceTimers.current.delete(seat)
                      setHeldPeeks((held) => held.filter((entry) => entry !== seat))
                    }, GLANCE_MS),
                  )
                }
                if (event.holding === false) {
                  setHeldPeeks((held) => held.filter((seat) => seat !== looking.seat))
                }
              }
            }
            setSpeaking((current) => applySpeaking(current, event))
            bubbleSerial.current += 1
            const bubble = bubbleFor(
              event,
              (playerId) =>
                viewRef.current.seats.find((entry) => entry.playerId === playerId)?.seat ?? null,
              bubbleSerial.current,
              Date.now(),
            )
            if (bubble !== null) {
              // The bubble over the seat follows the same profanity setting as the chat log.
              const shown =
                censorRef.current && bubble.kind === 'chat'
                  ? { ...bubble, text: maskProfanity(bubble.text) }
                  : bubble
              setBubbles((current) => withBubble(current, shown, Date.now()))
              if (!socialOpenRef.current && event.playerId !== viewRef.current.selfId) {
                setUnreadFrom((from) => [...from, event.playerId].slice(-FEED_LIMIT))
              }
            }
            setFeed((current) =>
              appendSocialEvent(current, event, {
                selfId: viewRef.current.selfId,
                nameFor: (playerId) =>
                  viewRef.current.seats.find((seat) => seat.playerId === playerId)?.name ??
                  'Player',
              }),
            )
            return
          }
          if (message.kind === 'grant') {
            if (message.outcome.kind === 'granted') {
              setBalance(message.outcome.balance)
              setNotice(
                `${message.outcome.delta.toLocaleString()} chips added. Balance ${message.outcome.balance.toLocaleString()}.`,
              )
            } else {
              const copy =
                message.outcome.reason === 'already-claimed'
                  ? 'Daily chips already claimed.'
                  : message.outcome.reason === 'capped'
                    ? 'Rescue limit reached for today.'
                    : 'Rescue is for a bankroll short of one buy-in, away from a seat.'
              setNotice(copy)
            }
            return
          }
          if (message.kind !== 'snapshot') return
          chipSerial.current += 1
          const moment = chipMomentFor(
            chipView.current,
            message.view,
            message.events,
            chipSerial.current,
          )
          chipView.current = message.view
          // A showdown is told one hand at a time, and the pot waits for the last of them.
          const plan = showdownPlanFor(
            message.view,
            message.events,
            foldedThisHand.current.hand === message.view.handNumber
              ? foldedThisHand.current.seats
              : new Set(),
          )
          const timed =
            plan === null ? moment : { ...moment, awardDelaySeconds: plan.show.awardAtMs / 1000 }
          setChipMoments((current) => [...current, timed].slice(-CHIP_HISTORY))
          if (plan !== null) {
            // Not yet: the showdown is told once the felt has finished the board, which an
            // all-in run-out can take several seconds to do. Below zero means waiting.
            showdownSetAt.current = tableNow()
            setShowdown(plan)
            setShowdownAtMs(-1)
          }
          // The server says what rabbit this player may hunt or has seen, in every
          // snapshot, so a reload or a missed reveal finds it as it stands.
          setRabbit(message.rabbit ?? null)
          if (message.events.some((event) => event.kind === 'handStarted')) {
            setHeldPeeks([])
            // A showdown still being told when the next hand is dealt is over: what it held
            // back is told now, not left waiting for an ending that will never come.
            if (plan === null && afterShowdown.current.length > 0) {
              const waiting = afterShowdown.current
              afterShowdown.current = []
              for (const apply of waiting) apply()
              setShowdown(null)
              setShowdownAtMs(-1)
            }
          }
          if (foldedThisHand.current.hand !== message.view.handNumber) {
            foldedThisHand.current = { hand: message.view.handNumber, seats: new Set() }
          }
          if (message.view.phase === 'hand') {
            for (const seat of message.view.seats) {
              if (seat.folded) foldedThisHand.current.seats.add(seat.seat)
            }
          }
          setView(message.view)
          const answered = seatRequestRef.current
          if (
            answered !== null &&
            answered.requestId !== null &&
            answered.requestId === message.requestId
          ) {
            seatRequestRef.current = null
            setSeatRequest(null)
            if (answered.request.kind === 'leave') returnToClub(goingTo.current)
          }
          flushSeatRequest(message.view.phase)
          setBotSeats(message.botSeats)
          setSeatActions((current) => actionFlagsAfter(current, message.events))
          // A check moves no chips, so nothing on the felt makes a sound for it.
          if (
            message.events.some(
              (event) =>
                (event.kind === 'acted' ||
                  event.kind === 'timedOut' ||
                  event.kind === 'awayPlayed') &&
                event.action.kind === 'check',
            )
          ) {
            tableSound.play('check_tap')
          }
          if (
            message.events.some((event) => event.kind === 'seedCommitted') &&
            message.view.seats.some(
              (seat) => seat.playerId === message.view.selfId && seat.stack > 0,
            )
          ) {
            try {
              const seed = browserFairnessSeed()
              ownSeedRef.current = { handNumber: message.view.handNumber, seed }
              socket.command({ kind: 'submitSeed', seed })
            } catch {
              setNotice('Reconnecting…')
            }
          }
          const ownKick = message.events.find(
            (event) => event.kind === 'kicked' && event.playerId === message.view.selfId,
          )
          if (ownKick?.kind === 'kicked') {
            const nextKick = { reason: ownKick.reason } as const
            kickRef.current = nextKick
            setKick(nextKick)
            if (ownKick.reason === 'duplicate-session') socket.close()
          }
          setBalance(message.balance)
          setOwnedItems(message.ownedItems)
          setOwnedCosmetics(message.ownedCosmetics)
          const nextCues = cuesForEvents(
            message.events,
            (playerId) => {
              const seat = message.view.seats.find((entry) => entry.playerId === playerId)
              return seat?.seat ?? -1
            },
            // Who looks at their cards when a hand starts: every person dealt in. The bots
            // look when the server says they do, some on the deal and some only when the
            // action reaches them.
            {
              seatsInHand: message.view.seats
                .filter((seat) => seat.hasHole && !isHousePlayer(seat.playerId))
                .map((seat) => seat.seat),
            },
          )
          pushCues(nextCues)
          if (endsHand(message.events)) setHandsFinished((finished) => finished + 1)
          const settled = message.events.flatMap((event) =>
            event.kind === 'handRecorded' ? [event.record] : [],
          )
          // The record and the REP both know who won. After a showdown they wait for it to be
          // told, or the panel and the flash would give the ending away during the run-out.
          const afterTheHand = (apply: () => void) => {
            if (plan === null) apply()
            else afterShowdown.current.push(apply)
          }
          if (settled.length > 0) {
            // Newest first, so the panel reads the way a player thinks about
            // the night: the hand that just happened is the one at the top.
            const [ends, before] = [message.view, viewRef.current]
            const offered = offerOf(ends, message.events)
            afterTheHand(() => {
              setHands((previous) =>
                withSettledHands(
                  previous,
                  settled,
                  undefined,
                  (record) => peopleOf(record, ends, before),
                  roomId,
                ),
              )
              setOffer(offered)
              const last = settled[settled.length - 1]
              const own = last?.seats.find((seat) => seat.playerId === ends.selfId)?.seat
              const result = last?.results.find((one) => one.seat === own)
              const stayed = !last?.actions.some(
                (one) => one.seat === own && one.action.kind === 'fold',
              )
              if (last !== undefined && result !== undefined && stayed && result.delta < 0)
                setLost(storyOf(last, peopleOf(last, ends, before), ends.selfId))
            })
          }
          for (const event of message.events) {
            if (event.kind !== 'cardsShown') continue
            const { seat } = event
            setHands((previous) => withCardsShown(previous, event))
            const cards = event.cards.filter((card) => card !== null)
            setTurnedOver((now) => [...now.filter((one) => one.seat !== seat), { seat, cards }])
            window.setTimeout(
              () => setTurnedOver((now) => now.filter((one) => one.cards !== cards)),
              SHOWN_FOR_MS,
            )
          }
          const flash = repFlashFor(message.events, message.view.selfId)
          if (flash !== null) afterTheHand(() => setRepFlash(flash))
          const nextNotice = eventNotice(message.events, message.view.selfId)
          if (nextNotice !== null) setNotice(nextNotice)
          if (
            message.events.some(
              (event) =>
                event.kind === 'identityUpgraded' && event.playerId === message.view.selfId,
            )
          ) {
            setUpgradeState('complete')
          }
        })
        unsubscribeState = socket.subscribeState((state: RiverSocketState) => {
          if (state === 'connected') {
            retryMs = RECONNECT_FIRST_MS
            setResync((count) => count + 1)
            setConnection('connected')
            setNotice(null)
            return
          }
          if (state !== 'closed' || disposed || kickRef.current?.reason === 'duplicate-session')
            return
          setConnection('reconnecting')
          setNotice('Reconnecting…')
          reconnect(RECONNECT_FIRST_MS)
        })
        await socket.connect(accessToken)
        if (disposed) return
        socket.enter(
          roomId,
          nameRef.current,
          inviteCode,
          initialVenue,
          requestedBotSeats,
          requestedBotPreset,
          requestedMaxSeats,
          requestedOpen,
        )
      } catch {
        if (!disposed && kickRef.current?.reason !== 'duplicate-session') {
          setConnection('offline')
          setNotice('River is reconnecting. Your table remains visible.')
          // A failure before there is a socket to lose - fetching the auth config or the
          // session, which is what fails while the server restarts - used to end here, for
          // good: only a socket's close retried, and there was no socket. The notice said
          // reconnecting and nothing ever did.
          retryMs = Math.min(RECONNECT_CEILING_MS, retryMs * 2)
          reconnect(retryMs)
        }
      }
    }
    connectRef.current = () => reconnect(0)
    void connect()
    return () => {
      connectRef.current = null
      disposed = true
      if (reconnectRef.current !== null) window.clearTimeout(reconnectRef.current)
      unsubscribeAuth?.()
      unsubscribeMessage?.()
      unsubscribeState?.()
      socketRef.current?.close()
      socketRef.current = null
      setLine(null)
    }
    // initialVenue is read once when a new table is opened. It comes from
    // useState's initialiser and never changes, but naming it keeps the rule
    // honest rather than silencing it. pushCues is stable for the same reason.
  }, [
    inviteCode,
    roomId,
    initialVenue,
    requestedBotSeats,
    requestedBotPreset,
    requestedMaxSeats,
    requestedOpen,
    flushSeatRequest,
    pushCues,
    quietNow,
    lab,
  ])

  useEffect(() => {
    const resize = () => {
      setStageScale(Math.min(window.innerWidth / 1920, window.innerHeight / 1080))
      setViewport({ width: window.innerWidth, height: window.innerHeight })
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  useEffect(() => {
    const minimum = view.legal?.raiseTo.min ?? 0
    setRaiseTo(minimum)
  }, [view.legal?.raiseTo.min])

  useEffect(() => {
    seatRequestRef.current = seatRequest
  }, [seatRequest])

  // A request made while the gap is already open has no snapshot coming to send
  // it, so it goes after the render that recorded it.
  useEffect(() => {
    if (seatRequest !== null) flushSeatRequest(view.phase)
  }, [seatRequest, view.phase, flushSeatRequest])

  // Pressing your cards, or holding Space, is a look at them - on screen and at the table.
  // It used to turn the cards over in the corner and nothing else: your character sat
  // perfectly still while you read your hand, and nobody else saw you do it.
  const lastLook = useRef(0)
  const tabDownAt = useRef<number | null>(null)
  const heroHolding = useRef(false)
  useEffect(() => {
    const current = viewRef.current
    const hero = current.seats.find((seat) => seat.playerId === current.selfId)
    if (!peek) {
      if (!heroHolding.current) return
      heroHolding.current = false
      if (hero !== undefined) setHeldPeeks((held) => held.filter((seat) => seat !== hero.seat))
      try {
        socketRef.current?.social({ kind: 'peek', holding: false })
      } catch {
        // Offline: there is nobody to tell.
      }
      return
    }
    if (current.phase !== 'hand' || hero === undefined || !hero.hasHole || hero.folded) return
    const now = Date.now()
    if (now - lastLook.current < LOOK_INTERVAL_MS) return
    lastLook.current = now
    heroHolding.current = true
    tableSound.play('card_peek')
    pushCues([peekCue(hero.seat)])
    setHeldPeeks((held) => (held.includes(hero.seat) ? held : [...held, hero.seat]))
    try {
      socketRef.current?.social({ kind: 'peek', holding: true })
    } catch {
      // Offline: the look still plays here, and there is nobody to tell.
    }
  }, [peek, pushCues])

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return
      // Space on a focused button presses that button; it must not also peek.
      if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) setPeek(true)
      // Hold to read the table: names, stacks and state, on demand.
      //
      // The reference uses Tab and so does this now. It was Shift, because Tab
      // is focus navigation in a browser and taking it costs keyboard users
      // their way around - but at a table that lands you on a row of buttons
      // rather than telling you who you are playing against, which is what Tab
      // is for in every game that has this.
      //
      // The cost is paid where it is smallest. Tab is only intercepted while
      // you are seated in a live hand; anywhere else - choosing a seat, the
      // lobby, the shop, chat - it navigates exactly as it should, and Shift
      // still works everywhere for anyone who wants it.
      if (event.key === 'Shift') setPlatesHeld(true)
      // Read through the ref rather than closing over derived state. This
      // listener is rebound only when `command` or the legal actions change, so
      // a captured boolean would answer for whichever render last rebound it -
      // and "am I seated in a live hand" changes on neither of those.
      const current = viewRef.current
      const inHand =
        current.phase === 'hand' && current.seats.some((seat) => seat.playerId === current.selfId)
      //
      // Held, Tab reads the table. Tapped, it moves to your actions, so a
      // keyboard player is never stuck outside the buttons. Once focus is on a
      // control, Tab goes back to moving between controls as it does anywhere.
      if (event.key === 'Tab' && inHand) {
        const focused = document.activeElement
        const onControl =
          focused instanceof HTMLElement && focused !== document.body && focused.isConnected
        if (!onControl) {
          event.preventDefault()
          if (!event.repeat) tabDownAt.current = performance.now()
          setPlatesHeld(true)
        }
      }
      // Letter shortcuts never fire with a modifier: Ctrl+C is copy, not call.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'c') {
        if (view.legal?.check.enabled) command({ kind: 'act', action: { kind: 'check' } })
        else if (view.legal?.call.enabled) command({ kind: 'act', action: { kind: 'call' } })
      }
      // Fold by key only when facing a bet. With a free check, folding is the
      // mistake the fold button asks a hold for, and a key cannot be held to
      // confirm it the same way.
      if (key === 'f' && view.legal?.fold.enabled && !view.legal.check.enabled) {
        command({ kind: 'act', action: { kind: 'fold' } })
      }
    }
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') setPeek(false)
      if (event.key === 'Shift' || event.key === 'Tab') setPlatesHeld(false)
      if (event.key === 'Tab' && tabDownAt.current !== null) {
        const tapped = performance.now() - tabDownAt.current < TAB_TAP_MS
        tabDownAt.current = null
        if (tapped) focusFirstAction()
      }
    }
    // A key held when the window loses focus never sends its keyup, so the
    // plates would stay up for good after an alt-tab.
    const drop = () => {
      setPeek(false)
      setPlatesHeld(false)
      tabDownAt.current = null
    }
    const pointer = () => {
      setKeyboardDriven(false)
    }
    // Capture, so a key pressed inside a dialog - which stops its keys from
    // reaching the table's shortcuts - still counts as keyboard use.
    const keyed = () => {
      setKeyboardDriven(true)
    }
    window.addEventListener('keydown', keyed, true)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', drop)
    window.addEventListener('pointerdown', pointer)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', drop)
      window.removeEventListener('pointerdown', pointer)
      window.removeEventListener('keydown', keyed, true)
    }
  }, [command, view.legal])

  // The showdown is told from the moment the felt has finished the board - an all-in
  // run-out included - and not from the message that ended the hand. The engine produced the
  // schedule; this is the only place that turns it into elapsed time. Without the 2D felt
  // (the developer's 3D room) it is told from the message, or so as to end when that room pays.
  const showdownStartsAt =
    activeGraphicsMode === 'two'
      ? presentation.showdownStartsAt
      : showdownSetAt.current === null || felt?.paysAt == null || showdown === null
        ? showdownSetAt.current
        : Math.max(showdownSetAt.current, felt.paysAt - showdown.show.awardAtMs)
  useEffect(() => {
    if (showdown === null || showdownStartsAt === null) return
    const finish = () => {
      setShowdown(null)
      setShowdownAtMs(-1)
      const waiting = afterShowdown.current
      afterShowdown.current = []
      for (const apply of waiting) apply()
    }
    const tick = window.setInterval(
      () => {
        const elapsed = tableNow() - showdownStartsAt
        if (elapsed >= showdown.show.totalMs) {
          finish()
          return
        }
        setShowdownAtMs(elapsed < 0 ? -1 : elapsed)
      },
      activeGraphicsMode === 'two' ? 50 : 100,
    )
    return () => window.clearInterval(tick)
  }, [showdown, showdownStartsAt, activeGraphicsMode])

  // What the felt, your hand, the phone and the action menu show: until the showdown reaches its
  // award, the stacks as they were before the pot was paid, so a grown stack or a seat marked out
  // does not tell the table who won while the board is still being turned.
  const paid = showdown === null || showdownAtMs >= showdown.show.awardAtMs
  // Whose hand is being told: their seat, the caption and, for your own, your hand share one
  // colour while it is.
  const showing = showdown === null ? null : showingSeat(showdown, showdownAtMs)
  const heroShowing =
    showing !== null &&
    view.seats.some((seat) => seat.seat === showing && seat.playerId === view.selfId)
  const shownView = useMemo(
    () => (paid || showdown === null ? view : beforeAwards(view, showdown, { stacks: true })),
    [paid, showdown, view],
  )
  const feltView = useMemo(
    () => (paid || showdown === null ? view : beforeAwards(view, showdown, { stacks: false })),
    [paid, showdown, view],
  )

  const seats = useMemo(() => orderedSeats(view), [view])

  const _seatIds = useMemo(() => seats.map((seat) => seat.playerId ?? `seat-${seat.seat}`), [seats])

  /**
   * Where each player's chips sit in the world.
   *
   * The ring comes from worldSeats rather than being worked out again here.
   * The plaques drifted a metre from the chairs they labelled once already,
   * because two places each had their own idea of where a seat was.
   */
  // The world is laid out by seat number, never by the rotated order the 2D
  // ring uses to put the local player at the bottom. Rotated ids put every
  // chip stack and marker in front of somebody else's chair once the local
  // player sat anywhere but seat zero.
  const sceneSeatIds = useMemo(
    () => view.seats.map((seat) => seat.playerId ?? `seat-${seat.seat}`),
    [view.seats],
  )
  const seatChips = useMemo(() => {
    const ring = worldSeats(sceneSeatIds, venueOf(venueId).seatRing)
    return view.seats.flatMap((seat) => {
      const place = ring[seat.seat]
      if (seat.playerId === null || place === undefined) return []
      return [{ seat: seat.seat, amount: seat.stack, x: place.x, z: place.z }]
    })
  }, [view.seats, sceneSeatIds, venueId])

  // What each seat's two cards are doing. The view says whether a seat has cards, never
  // what they are - the server does not send another player's cards - until a showdown,
  // when it sends the hands that went to one. During a hand a folded seat's cards go to the
  // muck; at the end of one, the shown hands turn over and every other hand is mucked.
  const holeSeats = useMemo((): readonly HoleSeat[] => {
    const folded = foldedThisHand.current
    const out = (seat: number) => folded.hand === view.handNumber && folded.seats.has(seat)
    const stepFor = (seat: number) => showdown?.show.steps.find((step) => step.seat === seat)
    return view.seats.flatMap((seat) => {
      if (!seat.hasHole) return []
      if (view.phase === 'hand') {
        return [
          {
            seat: seat.seat,
            mucked: seat.folded || out(seat.seat),
            shown: null,
            revealDelay: 0,
            secondRevealDelay: 0,
          },
        ]
      }
      const shown = view.revealed && !out(seat.seat) && seat.hole !== null ? seat.hole : null
      return [
        {
          seat: seat.seat,
          mucked: shown === null,
          shown,
          revealDelay: (stepFor(seat.seat)?.revealAtMs ?? 0) / 1000,
          secondRevealDelay: (stepFor(seat.seat)?.secondCardAtMs ?? 0) / 1000,
        },
      ]
    })
  }, [view, showdown])

  const selfSeat = view.seats.find((seat) => seat.playerId === view.selfId) ?? null
  const seatedCount = view.seats.filter((seat) => seat.playerId !== null && seat.stack > 0).length
  // Nobody is in charge of an open table: anybody there may start it, and nobody may remove anybody.
  const open = view.open === true
  const isHost = open || view.hostPlayerId === view.selfId
  // This component is drawn ten times a second while anybody's clock runs, and twenty during a
  // showdown. What the 3D room is given stays the same object until it is a different answer.
  const occupiedSeats = useMemo(
    () => seats.filter((seat) => seat.playerId !== null).map((seat) => seat.seat),
    [seats],
  )
  useEffect(() => {
    viewRef.current = view
  }, [view])

  useEffect(() => {
    if (repFlash === null) return
    const timer = window.setTimeout(() => setRepFlash(null), 4200)
    return () => window.clearTimeout(timer)
  }, [repFlash])

  const localTurn = view.currentActor?.playerId === view.selfId

  const busted = view.seats.some((seat) => seat.playerId === view.selfId && seat.busted)
  const dismissLost = useCallback(() => setLost(null), [])
  // The end of a hand, one above the other, out of the way of the cards. Your turn clears it.
  const afterHand = localTurn ? null : (
    <>
      <HowItWent
        story={lost}
        stays={busted}
        onOpen={() => {
          setLost(null)
          setHistoryOpen(true)
        }}
        onDone={dismissLost}
      />
      <ShowOrMuck
        offer={stillOffered(offer, view) ? offer : null}
        onShow={(which) => socketRef.current?.command({ kind: 'showCards', which })}
      />
      <RabbitHunt
        rabbit={rabbit}
        onHunt={() => socketRef.current?.command({ kind: 'rabbitHunt' })}
      />
    </>
  )

  /** When the viewer's clock runs out, if nobody else at the table would be kept waiting by them. */
  const ownClock =
    localTurn &&
    view.seats.every(
      ({ playerId }) => playerId === null || playerId === view.selfId || isHousePlayer(playerId),
    )
      ? view.turnDeadlineMs
      : null

  // Holding cards that are still in play: nothing but the hand asks for anything.
  const inHand = view.phase === 'hand' && selfSeat?.hasHole === true && !selfSeat.folded

  // One panel at a time: opening History over Settings stacked two modals.
  const openPanel = (panel: 'history' | 'settings' | 'verify') => {
    setHistoryOpen(panel === 'history')
    setSettingsOpen(panel === 'settings')
    setVerifyOpen(panel === 'verify')
  }
  // Your turn closes any panel. They cover the action area, and the clock
  // runs behind them, so a player reading the history was timed out unseen.
  const myTurnKey = localTurn
    ? `${view.handNumber}:${view.street}:${view.turnDeadlineMs ?? ''}`
    : null
  useEffect(() => {
    if (myTurnKey === null) return
    setHistoryOpen(false)
    setSettingsOpen(false)
    setVerifyOpen(false)
  }, [myTurnKey])

  // In the room it is not your turn until the player before you has been seen to finish, however
  // soon the game knows; but nobody loses much of their clock to that.
  const [readyKey, setReadyKey] = useState<string | null>(null)
  const roomBehind = felt?.behind ?? false
  useEffect(() => {
    if (myTurnKey === null) return
    if (!roomBehind) return setReadyKey(myTurnKey)
    const timer = window.setTimeout(() => setReadyKey(myTurnKey), TURN_WAITS_MS)
    return () => window.clearTimeout(timer)
  }, [myTurnKey, roomBehind])
  const actorSeat = view.seats.find((seat) => seat.playerId === view.currentActor?.playerId)?.seat
  /** Who the game is waiting for, said once for each time that it asks. */
  const asked =
    actorSeat === undefined
      ? null
      : `${actorSeat}:${view.handNumber}:${view.street}:${view.turnDeadlineMs ?? ''}`
  const turnShown = localTurn && (felt === null || readyKey === myTurnKey)

  // What is over each head, which waits for the hands at the table in the same way.
  // The game's news gets here a moment before the room has said whether it has shown it, and that
  // moment is enough to give somebody away: nothing new is believed until the room has answered.
  const told = useRef(new Map<number, { what: string; at: number }>())
  const [roomAnswers, answer] = useState(0)
  const marksBefore = useRef<ReadonlyMap<number, SeatMark>>(new Map())
  const heard = useRef({ hand: 0, marks: new Map<number, SeatMark>() })
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again once the room has had its moment
  const { marks, pending, unanswered } = useMemo(() => {
    const known = new Map<number, SeatMark>()
    for (const { seat, playerId, betStreet } of view.seats) {
      const flag = playerId === null ? undefined : seatActions.get(playerId)
      if (flag !== undefined) known.set(seat, { flag, amount: betStreet })
    }
    if (heard.current.hand !== view.handNumber) {
      heard.current = { hand: view.handNumber, marks: new Map() }
      marksBefore.current = new Map()
      told.current.clear()
    }
    const now = performance.now()
    const unanswered = view.seats.flatMap((seat) => {
      const mark = known.get(seat.seat)
      const what = `${view.street} ${mark?.flag.label} ${mark?.amount} ${seat.folded}`
      const was = told.current.get(seat.seat)
      if (was?.what !== what) told.current.set(seat.seat, { what, at: now })
      const news = mark !== undefined || seat.folded
      return news && now - (was?.what === what ? was.at : now) < ROOM_ANSWERS_MS ? [seat.seat] : []
    })
    const shown =
      felt === null ? null : { ...felt, pending: [...new Set([...felt.pending, ...unanswered])] }
    if (!felt?.behind && !felt?.fresh) heard.current.marks = new Map(known)
    else for (const [seat, mark] of known) heard.current.marks.set(seat, mark)
    return {
      marks: marksShown(marksBefore.current, known, shown, heard.current.marks),
      pending: shown?.pending ?? [],
      unanswered: felt !== null && unanswered.length > 0,
    }
  }, [view.seats, view.handNumber, view.street, seatActions, felt, roomAnswers])
  useEffect(() => {
    if (!unanswered) return
    const timer = window.setTimeout(() => answer((n) => n + 1), ROOM_ANSWERS_MS + 10)
    return () => window.clearTimeout(timer)
  })
  useEffect(() => {
    marksBefore.current = marks
  }, [marks])

  useInterfaceSound()
  useEffect(() => {
    if (turnShown) tableSound.play('turn_alert')
  }, [turnShown])

  const handLive = view.phase === 'hand'
  const seatedHere = view.seats.some((seat) => seat.playerId === view.selfId && !seat.folded)
  const presetArmable = canArmPreset(localTurn, seatedHere, handLive)

  // A preset is armed for one decision. Clearing on a street change stops CALL
  // ANY armed pre-flop from silently calling a river shove.
  const streetKey = handLive ? `${view.handNumber}:${view.street}` : null
  const lastStreetKey = useRef<string | null>(null)
  useEffect(() => {
    if (shouldClearPreset(lastStreetKey.current, streetKey, handLive)) {
      setPreset(null)
      presetFiredFor.current = null
    }
    lastStreetKey.current = streetKey
  }, [streetKey, handLive])

  // When the turn opens, an armed preset commits immediately if it still means
  // what the player chose. If it does not, it is discarded rather than quietly
  // becoming a different action, and the normal RAM opens.
  useEffect(() => {
    if (preset === null || !localTurn || view.legal === null) return
    const turnKey = `${view.handNumber}:${view.street}:${view.selfId}`
    if (presetFiredFor.current === turnKey) return
    presetFiredFor.current = turnKey
    const outcome = resolvePreset(preset, view.legal)
    setPreset(null)
    if (outcome.kind === 'commit') {
      command({ kind: 'act', action: outcome.action })
    } else {
      setPresetNotice('Preset no longer applies.')
    }
  }, [preset, localTurn, view.legal, view.handNumber, view.street, view.selfId, command])

  useEffect(() => {
    if (presetNotice === null) return
    const timer = window.setTimeout(() => setPresetNotice(null), 2600)
    return () => window.clearTimeout(timer)
  }, [presetNotice])
  const turnRemaining = useTurnRemaining(
    view.turnDeadlineMs,
    activeGraphicsMode === 'two' ? 100 : null,
  )
  const selected =
    selectedSeat === null ? null : view.seats.find((seat) => seat.seat === selectedSeat)
  const selectedPlayerId = selected?.playerId ?? null
  const entryBuyIn = affordableBuyIn(balance, DEFAULT_STAKE.minBuyIn, DEFAULT_STAKE.defaultBuyIn)
  const watching = selfSeat === null && entryBuyIn !== null
  const sittableSeats = useMemo(
    () =>
      watching
        ? view.seats.filter((seat) => seat.playerId === null).map((seat) => seat.seat)
        : NOWHERE,
    [watching, view.seats],
  )
  const onSit = useCallback(
    (seat: number) => {
      if (entryBuyIn !== null) command({ kind: 'sit', seat, buyIn: entryBuyIn })
    },
    [entryBuyIn, command],
  )
  /*
   * The table seats you.
   *
   * Choosing a seat was a step with one answer: the table draws whichever seat
   * you are in at its foot, so every choice looked the same once it was made.
   * Arriving takes the first open seat at the standard buy-in instead, and the
   * only thing a player has to decide is whether to play the hand.
   *
   * Standing up is a decision, so it is remembered: a player who stands is not
   * sat back down. A sit that does not land - a race for the last seat, a
   * balance the server reads differently - is retried rather than leaving
   * somebody watching a table they cannot join, since nothing else can sit them.
   */
  const glanceTimers = useRef(new Map<number, number>())
  useEffect(() => {
    const timers = glanceTimers.current
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer)
      timers.clear()
    }
  }, [])
  /** Back to the table by hand. If this tab's line was cut, for one, it is put through again first. */
  const rejoin = () => {
    kickRef.current = null
    setKick(null)
    if (socketRef.current?.open)
      socketRef.current.enter(roomId, nameRef.current, joinCode || undefined)
    else connectRef.current?.()
  }
  const stoodUp = useRef(false)
  const lastSitAt = useRef(0)
  useEffect(() => {
    const asked = seatRequest?.request.kind
    if (asked === 'stand' || asked === 'leave') stoodUp.current = true
  }, [seatRequest])
  useEffect(() => {
    if (stoodUp.current || connection !== 'connected' || kick !== null) return
    if (selfSeat !== null || entryBuyIn === null) return
    // A seat is taken between hands. The server refuses one mid-hand - a hand
    // that has begun is dealt to the players it was dealt to - so arriving in
    // the middle of one waits for it to finish rather than asking every seat
    // of every snapshot and being told no each time.
    if (!seatChangeOpen(view.phase)) return
    const chair = view.seats.find((seat) => seat.playerId === null)
    if (chair === undefined) return
    const now = Date.now()
    if (now - lastSitAt.current < AUTO_SIT_RETRY_MS) return
    lastSitAt.current = now
    command({ kind: 'sit', seat: chair.seat, buyIn: entryBuyIn })
  }, [command, connection, entryBuyIn, kick, selfSeat, view.phase, view.seats])
  // Waiting means held for the gap between hands. A request made between hands
  // is sent on the next effect, so it reads as already on its way.
  const pendingSeat =
    seatRequest === null
      ? null
      : {
          kind: seatRequest.request.kind,
          waiting:
            seatRequest.requestId === null && !seatRequestOpen(seatRequest.request, view.phase),
        }
  const leaveState =
    pendingSeat?.kind !== 'leave' ? 'idle' : pendingSeat.waiting ? 'waiting' : 'sent'

  const submitJoinCode = (event: FormEvent) => {
    event.preventDefault()
    if (joinCode.trim().length === 0) return
    try {
      socketRef.current?.enter(roomId, nameRef.current, joinCode.trim())
    } catch {
      setNotice('Reconnecting…')
    }
  }

  /**
   * Remember the table, and keep the address bar to /table.
   *
   * Without this a reload has no idea where you were sitting, mints a new room
   * and leaves your buy-in at a table you can no longer reach. Waits for the
   * invite code, because a table remembered without its code rejoins a table
   * you are then refused entry to.
   */
  // A replayed table is nowhere to come back to.
  useEffect(() => {
    if (typeof window === 'undefined' || view.inviteCode.length === 0 || lab !== undefined) return
    rememberTable({ roomId, inviteCode: view.inviteCode, venueId })
  }, [roomId, venueId, view.inviteCode, lab])

  // Back at the table: any note about a seat left behind is answered. Going
  // away still seated - Back, a closed tab - leaves one, so the club can say
  // the seat is held and the chips are on their way back.
  useEffect(() => {
    if (lab !== undefined) return
    // Only coming back to the table the note is about answers it; a fresh
    // Quick Play table leaves the old seat's note standing.
    const answer = () => {
      if (rememberedTable()?.roomId === roomId) markLeftSeated(false)
    }
    answer()
    const away = () => {
      // A tab another tab took over is not holding a seat open.
      if (kickRef.current !== null) return
      const current = viewRef.current
      if (current.seats.some((seat) => seat.playerId === current.selfId)) markLeftSeated(true)
    }
    // Forward can bring this page back from the browser's cache without
    // mounting it again; being here answers the note all the same.
    const back = () => answer()
    window.addEventListener('pagehide', away)
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('pagehide', away)
      window.removeEventListener('pageshow', back)
      // Back inside the app is a route change, not a page going away: the
      // table unmounts and pagehide never fires.
      away()
    }
  }, [lab, roomId])

  const openPerson = useCallback(
    ({ playerId, name }: Person) => setPerson({ playerId, name, fromSeat: false }),
    [],
  )
  // Picking a seat opens its player's card at the side, and offers the host their removal as before.
  const inspectSeat = useCallback((at: number) => {
    setSelectedSeat(at)
    const { seats, selfId } = viewRef.current
    const { playerId, name } = seats.find(({ seat }) => seat === at) ?? {
      playerId: null,
      name: null,
    }
    if (playerId === null || playerId === selfId) return
    // Over a chat that was open already, the way back is to that.
    const open = socialOpenRef.current
    setPerson((was) => ({
      playerId,
      name: name ?? 'Player',
      fromSeat: open ? (was?.fromSeat ?? false) : true,
    }))
    setSocialOpen(true)
    setShopOpen(false)
  }, [])
  const personCard =
    person === null ? null : (
      <PersonCard
        key={person.playerId}
        person={person}
        muted={muted.includes(person.playerId)}
        blocked={blocked.includes(person.playerId)}
        canBlock={account !== null && !isHousePlayer(person.playerId)}
        back={person.fromSeat ? 'Back to the table' : 'Back to the talk'}
        onBack={() => {
          if (person.fromSeat) setSocialOpen(false)
          setPerson(null)
        }}
        onMute={(on) => setMute(person.playerId, on)}
        onBlock={(on) => setBlock(person.playerId, on)}
        onReport={(reason, note) => {
          // Quiet at once, whatever becomes of the report.
          setMute(person.playerId, true)
          return sendReport(socketRef.current, person.playerId, reason, note)
        }}
      />
    )
  const friendInvites =
    signedIn && lab === undefined ? (
      <FriendInvites accessToken={friendsToken} inviteCode={view.inviteCode} />
    ) : null

  /** Read when it is wanted, because a sitting outlasts the token it began with. */
  const handToken = async () => {
    const session = await authRef.current?.auth.getSession()
    return session?.data.session?.access_token ?? ''
  }

  const share = async () => {
    const url = shortTableLink(view.inviteCode, window.location.origin)
    await navigator.clipboard?.writeText(url).catch(() => undefined)
    setNotice('Invite link copied.')
  }

  const sendUpgrade = async (event: FormEvent) => {
    event.preventDefault()
    const auth = authRef.current
    if (auth === null) return
    try {
      await upgradeRiverSession(auth, upgradeEmail.trim(), window.location.origin)
      setUpgradeState('sent')
    } catch {
      setUpgradeState('error')
    }
  }

  if (phone) {
    return (
      <main className="river-app phone-app river-controls-2d">
        <PhoneTable
          view={feltView}
          heroShowing={heroShowing}
          heroStack={shownView.seats.find((seat) => seat.playerId === view.selfId)?.stack ?? null}
          viewport={viewport}
          table={{
            room: roomId,
            chipMoments,
            showdown,
            seatActions,
            turnRemaining,
            turnKey: `${view.handNumber}:${view.street}:${view.currentActor?.playerId ?? ''}:${view.turnDeadlineMs ?? ''}`,
            onSelect: setSelectedSeat,
            onHeroDealt: setHeroDealt,
            onPresentation: setPresentation,
            resync,
            showingSeat: showing,
            bubbles: heardBubbles,
            heldPeeks,
            bigBlind,
          }}
          peek={peek}
          onPeek={setPeek}
          // A tab another tab took over shows no turn: its buttons would look
          // live and do nothing. It offers to play here instead.
          localTurn={localTurn && kick === null}
          connected={connection === 'connected'}
          status={
            kick === null
              ? (notice ?? view.message ?? waitingCopy(view, seatedCount, botSeats, isHost))
              : kickCopy(kick.reason)
          }
          waitingActions={
            <>
              {afterHand}
              <ActionMenu
                view={shownView}
                localTurn={false}
                raiseTo={raiseTo}
                onRaiseTo={setRaiseTo}
                onAction={(action) => command({ kind: 'act', action })}
                onDeal={() => command({ kind: 'startHand' })}
                rebuyAmount={entryBuyIn}
                onRebuy={(amount) =>
                  setSeatRequest((current) => toggleSeatRequest(current, { kind: 'rebuy', amount }))
                }
                onStand={() =>
                  setSeatRequest((current) => toggleSeatRequest(current, { kind: 'stand' }))
                }
                pendingSeat={pendingSeat}
                balance={balance}
                claimsEnabled={connection === 'connected'}
                onClaimDaily={() => socketRef.current?.claimDaily()}
                onClaimRescue={() => socketRef.current?.claimRescue()}
                canDeal={isHost && seatedCount + botSeats >= 2 && view.handNumber === 0}
                seated={selfSeat !== null}
                kicked={kick !== null}
                rejoinLabel={kick?.reason === 'duplicate-session' ? 'PLAY HERE' : 'RETURN TO TABLE'}
                preset={preset}
                onPreset={setPreset}
                presetArmable={false}
                remainingMs={turnRemaining}
                budgetMs={view.turnBudgetMs}
                turnKey={`${view.handNumber}:${view.street}:${view.currentActor?.playerId ?? ''}:${view.turnDeadlineMs ?? ''}`}
                onRejoin={rejoin}
                bigBlind={bigBlind}
              />
            </>
          }
          raiseTo={raiseTo}
          onRaiseTo={setRaiseTo}
          onAction={(action) => command({ kind: 'act', action })}
          preset={preset}
          onPreset={setPreset}
          presetArmable={presetArmable}
          onLeave={() => {
            if (selfSeat === null) returnToClub()
            else setSeatRequest((current) => toggleSeatRequest(current, { kind: 'leave' }))
          }}
          leaveLabel={
            leaveState === 'idle' ? 'Leave' : leaveState === 'waiting' ? 'After hand' : 'Leaving'
          }
          leaveDisabled={leaveState === 'sent'}
          preferences={preferences}
          onPreferences={setPreferences}
          hands={hands}
          {...(lab === undefined ? { handToken } : {})}
          feed={heardFeed}
          people={people}
          quiet={quiet}
          personCard={personCard}
          onPerson={openPerson}
          unread={unread}
          onChatOpen={setSocialOpen}
          chatDraft={chatDraft}
          onChatDraft={setChatDraft}
          onSendChat={() => {
            const text = normaliseChat(chatDraft)
            setChatDraft('')
            if (text !== null) socketRef.current?.social({ kind: 'chat', text })
          }}
          onInvite={share}
          inviteFriends={friendInvites}
          verifyContent={
            <>
              <h3>{verifyHeadline(verify.status)}</h3>
              <dl className="verify-rows">
                <dt>COMMIT</dt>
                <dd>
                  <code>{view.commit ?? '--'}</code>
                </dd>
                {view.revealedSeed === null ? null : (
                  <>
                    <dt>SERVER SEED</dt>
                    <dd>
                      <code>{view.revealedSeed}</code>
                    </dd>
                    <dt>RECOMPUTED</dt>
                    <dd>
                      <code>{verify.recomputedCommit ?? '--'}</code>
                    </dd>
                  </>
                )}
              </dl>
              <p className="verify-copy" role="status">
                {verifyCopy(verify.status)}
              </p>
            </>
          }
          onAccount={() => setUpgradeState('editing')}
          askToSave={askToSave}
          onNotNowSave={notNowSave}
          showdownStage={
            showdown === null || showdownAtMs < 0 ? null : (
              <ShowdownStage
                plan={showdown}
                atMs={showdownAtMs}
                seats={view.seats}
                bigBlind={bigBlind}
              />
            )
          }
          accountContent={(close) => (
            <UpgradePanel
              state={upgradeState}
              email={upgradeEmail}
              onEmail={setUpgradeEmail}
              onSubmit={sendUpgrade}
              onRetry={() => setUpgradeState('editing')}
              onClose={() => {
                setUpgradeState('idle')
                close()
              }}
            />
          )}
        />
        {arriving ? (
          <div
            className="table-fade"
            aria-hidden="true"
            style={{ '--table-fade': `${TABLE_FADE_MS}ms` } as CSSProperties}
            onAnimationEnd={() => setArriving(false)}
          />
        ) : null}
      </main>
    )
  }

  const carriage = (room: ReactElement) =>
    Cloakroom === null ? (
      room
    ) : (
      <Cloakroom
        socket={line}
        balance={balance}
        setBalance={setBalance}
        guest={guest}
        stack={selfSeat?.stack ?? null}
        hands={handsFinished}
        inHand={inHand}
        manners={{
          room: roomId,
          seatIds: sceneSeatIds,
          heroSeat: selfSeat?.seat ?? null,
          actorId: view.currentActor?.playerId ?? null,
          turn: localTurn,
        }}
      >
        {room}
      </Cloakroom>
    )

  return (
    <main className={`river-app${activeGraphicsMode === 'two' ? ' river-controls-2d' : ''}`}>
      <div className="stage-fit">
        <section
          className="river-stage three-dimensional"
          aria-label="River poker table"
          style={{ transform: `scale(${stageScale})` }}
        >
          {activeGraphicsMode === 'three' && RiverVenue !== null ? (
            <VenueGuard onFail={flatAgain}>
              {CarriageScreen !== null && !curtain
                ? null
                : carriage(
                    <RiverVenue
                      cues={cues}
                      venueId={venueId}
                      occupiedSeats={occupiedSeats}
                      holeSeats={holeSeats}
                      handNumber={view.handNumber}
                      heldPeeks={heldPeeks}
                      chipMoments={chipMoments}
                      board={view.board}
                      seatChips={seatChips}
                      seatIds={sceneSeatIds}
                      seatRefs={seatRefs}
                      room={roomId}
                      players={view.seats}
                      heroSeat={selfSeat?.seat ?? null}
                      own={selfSeat?.hole ?? undefined}
                      turn={localTurn}
                      asked={asked}
                      until={ownClock}
                      onFelt={onFelt}
                      handSerial={handsFinished}
                      sittableSeats={sittableSeats}
                      onSit={onSit}
                    />,
                  )}
            </VenueGuard>
          ) : (
            <Table2D
              view={feltView}
              room={roomId}
              geometry={LANDSCAPE}
              chipMoments={chipMoments}
              showdown={showdown}
              seatActions={seatActions}
              turnRemaining={turnRemaining}
              turnKey={`${view.handNumber}:${view.street}:${view.currentActor?.playerId ?? ''}:${view.turnDeadlineMs ?? ''}`}
              onSelect={inspectSeat}
              onHeroDealt={setHeroDealt}
              onPresentation={setPresentation}
              resync={resync}
              showingSeat={showing}
              bubbles={heardBubbles}
              heldPeeks={heldPeeks}
              platesHeld={platesHeld}
              bigBlind={bigBlind}
            />
          )}
          {activeGraphicsMode === 'three' && CarriageScreen !== null ? (
            <VenueGuard onFail={flatAgain}>
              <CarriageScreen
                turn={localTurn}
                until={ownClock}
                onUp={curtainUp}
                onStuck={flatAgain}
              />
            </VenueGuard>
          ) : null}
          <div
            className={`hud-layer${platesHeld ? ' plates-held' : ''}`}
            style={
              {
                '--hud-up': hudScale(stageScale),
                // A fingertip, in the stage's own measure, which is drawn smaller than it says.
                '--touch': `${Math.ceil(44 / (stageScale * hudScale(stageScale)))}px`,
              } as CSSProperties
            }
          >
            <nav className="hud-corner hud-corner-left" aria-label="Table menu">
              {/* Leaving hands the stack back and goes to the club. Held, because
                  it gives up the seat. During a hand it goes at once: the server
                  folds whatever is still held, and an all-in hand plays out. */}
              <HoldAction
                duration={600}
                className={`leave-table${leaveState === 'idle' ? '' : ' armed'}`}
                disabled={leaveState === 'sent'}
                ariaLabel={
                  leaveState === 'idle'
                    ? 'HOLD TO LEAVE'
                    : leaveState === 'waiting'
                      ? 'LEAVING AFTER HAND'
                      : 'LEAVING'
                }
                onComplete={() => {
                  if (selfSeat === null) returnToClub()
                  else setSeatRequest((current) => toggleSeatRequest(current, { kind: 'leave' }))
                }}
              >
                {leaveState === 'idle'
                  ? 'Hold to leave'
                  : leaveState === 'waiting'
                    ? 'Leaving after hand'
                    : 'Leaving'}
              </HoldAction>
              {roomOffered ? (
                <button
                  type="button"
                  className="view-toggle"
                  aria-label={activeGraphicsMode === 'two' ? '2D' : '3D'}
                  disabled={!supportsThree}
                  title={
                    supportsThree
                      ? undefined
                      : 'The nine-player table is 2D until its 3D chairs are ready.'
                  }
                  onClick={() => {
                    // What the last room said about its dealing is not true of the next one.
                    setFelt(null)
                    setCurtain(false)
                    const next = graphicsMode === 'two' ? 'three' : 'two'
                    writeTableView(window.localStorage, next)
                    setGraphicsMode(next)
                  }}
                >
                  <span className={activeGraphicsMode === 'two' ? 'on' : undefined}>2D</span>
                  <span className={activeGraphicsMode === 'three' ? 'on' : undefined}>3D</span>
                </button>
              ) : null}
              <SoundMenu />
              {/* The menu's settings, over the table rather than instead of it:
                  the hand plays on behind the panel. */}
              <button
                type="button"
                className={`settings-toggle${settingsOpen ? ' open' : ''}`}
                aria-label="SETTINGS"
                title="Settings"
                aria-haspopup="dialog"
                aria-expanded={settingsOpen}
                onClick={() => (settingsOpen ? setSettingsOpen(false) : openPanel('settings'))}
              >
                <StripIcon name="settings" />
              </button>
              {/* A shield, and its state: plain while the hand's seed is sealed, ticked once
                  it has been checked. The figures are in the panel it opens. */}
              <button
                type="button"
                className={`verify-pill verify-pill-room verify-${verify.status}`}
                disabled={view.commit === null}
                aria-label={verifyStatusLabel(verify.status)}
                title={verifyStatusLabel(verify.status)}
                onClick={() => openPanel('verify')}
              >
                <StripIcon
                  name={
                    verify.status === 'match'
                      ? 'shieldOk'
                      : verify.status === 'mismatch'
                        ? 'shieldBad'
                        : 'shield'
                  }
                />
              </button>
              {/* Said only when something is wrong with it. */}
              {connection === 'connected' || connection === 'connecting' ? null : (
                <span className={`network-mark ${connection}`} role="status">
                  {connection === 'offline' ? 'Offline' : 'Reconnecting'}
                </span>
              )}
            </nav>
            {historyOpen ? (
              <RiverHandHistory
                hands={hands}
                selfId={view.selfId}
                bigBlind={bigBlind}
                {...(lab === undefined ? { token: handToken } : {})}
                onClose={() => setHistoryOpen(false)}
              />
            ) : null}
            {verifyOpen ? (
              <TableModal
                className="verify-modal"
                labelledBy="verify-title"
                onClose={() => setVerifyOpen(false)}
              >
                <button className="modal-close" type="button" onClick={() => setVerifyOpen(false)}>
                  <span className="cased">CLOSE</span>
                </button>
                <p className="eyebrow">FAIRNESS</p>
                <h2 id="verify-title">{verifyHeadline(verify.status)}</h2>

                <dl className="verify-rows">
                  <dt>COMMIT</dt>
                  <dd>
                    <code>{view.commit ?? '--'}</code>
                  </dd>
                  {view.revealedSeed === null ? null : (
                    <>
                      <dt>REVEALED SERVER SEED</dt>
                      <dd>
                        <code>{view.revealedSeed}</code>
                      </dd>
                      <dt>RECOMPUTED</dt>
                      <dd>
                        <code>{verify.recomputedCommit ?? '--'}</code>
                      </dd>
                      <dt>DECK ENTROPY</dt>
                      <dd>
                        <code>{verify.deckEntropy ?? '--'}</code>
                      </dd>
                    </>
                  )}
                </dl>

                {view.clientSeeds === null ? null : (
                  <ul className="verify-seeds">
                    {[...view.clientSeeds]
                      .sort((left, right) => left.seat - right.seat)
                      .map((entry) => (
                        <li key={entry.playerId}>
                          <span>SEAT {entry.seat + 1}</span>
                          <code>{entry.seed.slice(0, 16)}</code>
                          {entry.defaulted ? <em>SERVER DEFAULT</em> : null}
                        </li>
                      ))}
                  </ul>
                )}

                <p role="status" className={`verify-verdict verify-${verify.status}`}>
                  {verifyCopy(verify.status)}
                </p>
              </TableModal>
            ) : null}
            {settingsOpen ? (
              <TableModal
                className="settings-modal"
                labelledBy="settings-title"
                onClose={() => setSettingsOpen(false)}
              >
                <button
                  className="modal-close"
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                >
                  <span className="cased">CLOSE</span>
                </button>
                <p className="eyebrow">THIS BROWSER</p>
                <h2 id="settings-title">Settings</h2>
                {guest ? (
                  <SaveTicket
                    onOpen={() => {
                      setSettingsOpen(false)
                      setUpgradeState('editing')
                    }}
                  />
                ) : null}
                <RiverSettings preferences={preferences} onChange={setPreferences} />
              </TableModal>
            ) : null}
            {/* The venue picker lived here, shown before the first hand. It is
                gone for the same reason the stepper on the private table screen
                is gone: only the Rooftop is being finished, so two of the three
                buttons opened a room nobody is dressing or reviewing. Deferred
                rather than deleted - the venues, their lighting rigs and their
                stills are all still built, and `?venue=` still routes - so this
                comes back as three buttons the moment there is a second room
                worth choosing. */}
            {repFlash === null ? null : (
              <output className="rep-flash" key={repFlash.id}>
                <strong>+{repFlash.totalRep.toLocaleString()} REP</strong>
                {shouldShowRate(repFlash.earningRatePercent) ? (
                  <span className="rep-rate">{repFlash.earningRatePercent}% EARNING</span>
                ) : null}
                {repFlash.levelUp > 0 ? (
                  <span className="rep-level">
                    LEVEL UP{repFlash.levelUp > 1 ? ` x${repFlash.levelUp}` : ''}
                  </span>
                ) : null}
              </output>
            )}
            {view.challenges.length === 0 ? null : (
              <section
                /* Between hands, not during one.

                   Challenge progress is not play information. The reference
                   shows nothing like it while a hand is live: the in-hand
                   layer is an icon row, a bottom-left block, small world pins
                   and a transient betting dial, and everything else waits.
                   This sat top-right through every hand saying 0/25. */
                className={`challenge-strip${socialOpen || shopOpen || view.phase === 'hand' ? ' behind' : ''}`}
                aria-label="Today's challenges"
                aria-hidden={socialOpen || shopOpen || view.phase === 'hand'}
              >
                {view.challenges.map((entry) => (
                  <div
                    key={entry.challenge.id}
                    className={`challenge${entry.complete ? ' complete' : ''}`}
                  >
                    <span className="challenge-title">{entry.challenge.title}</span>
                    <span className="challenge-count">
                      {Math.min(entry.current, entry.challenge.target)}/{entry.challenge.target}
                    </span>
                    <div
                      className="challenge-bar"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={entry.challenge.target}
                      aria-valuenow={Math.min(entry.current, entry.challenge.target)}
                      aria-label={entry.challenge.title}
                    >
                      <i style={{ width: `${Math.round(entry.fractionComplete * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </section>
            )}
            {lobbyOpen ? (
              <div className="lobby-backdrop" role="presentation">
                <RiverLobby
                  tables={tables}
                  connected={connection === 'connected'}
                  onRefresh={() => socketRef.current?.listTables()}
                  here={roomId}
                  onJoin={(nextRoomId) => {
                    // The seat here is given up first, so its chips are back to sit down with there.
                    goingTo.current = openTableAddress(nextRoomId)
                    setLobbyOpen(false)
                    if (selfSeat === null) returnToClub(goingTo.current)
                    else
                      setSeatRequest(
                        (now) =>
                          now ?? { request: { kind: 'leave' }, requestId: null, attempts: 0 },
                      )
                  }}
                />
                <button type="button" className="lobby-close" onClick={() => setLobbyOpen(false)}>
                  <span className="cased">CLOSE</span>
                </button>
              </div>
            ) : null}
            {shopOpen ? (
              <aside className="shop-panel" aria-label="Table items">
                <header className="shop-head">
                  <span>TABLE ITEMS</span>
                  <strong>{balance.toLocaleString()} CHIPS</strong>
                  <em>{equippedRatePercent(itemCatalogue(), ownedItems)}% REP</em>
                </header>
                <nav className="shop-tabs" aria-label="Shop sections">
                  <button
                    type="button"
                    className={shopTab === 'items' ? 'chosen' : ''}
                    aria-pressed={shopTab === 'items'}
                    onClick={() => setShopTab('items')}
                  >
                    TABLE ITEMS
                  </button>
                  <button
                    type="button"
                    className={shopTab === 'wear' ? 'chosen' : ''}
                    aria-pressed={shopTab === 'wear'}
                    onClick={() => setShopTab('wear')}
                  >
                    WARDROBE
                  </button>
                </nav>
                {shopTab === 'wear' ? (
                  <ol className="shop-list">
                    {cosmeticCatalogue().map((cosmetic: Cosmetic) => {
                      const owned = ownedCosmetics.find((entry) => entry.cosmeticId === cosmetic.id)
                      const state = owned
                        ? owned.equipped
                          ? 'equipped'
                          : 'owned'
                        : balance >= cosmetic.priceChips
                          ? 'buyable'
                          : 'unaffordable'
                      return (
                        <li key={cosmetic.id} className={`shop-row ${state}`}>
                          <span className="shop-name">{cosmetic.name}</span>
                          <span className="shop-slot">{cosmetic.slot}</span>
                          <span className="shop-rep">{cosmetic.rarity}</span>
                          <span className="shop-price">
                            {state === 'unaffordable'
                              ? `NEED ${(cosmetic.priceChips - balance).toLocaleString()}`
                              : cosmetic.priceChips.toLocaleString()}
                          </span>
                          <button
                            type="button"
                            disabled={!isActionable(state) || connection !== 'connected'}
                            onClick={() =>
                              state === 'buyable'
                                ? socketRef.current?.buyCosmetic(cosmetic.id)
                                : socketRef.current?.wearCosmetic(cosmetic.id)
                            }
                          >
                            {state === 'owned' ? 'WEAR' : actionLabel(state)}
                          </button>
                        </li>
                      )
                    })}
                  </ol>
                ) : (
                  <ol className="shop-list">
                    {shopRows(itemCatalogue(), ownedItems, balance).map((row) => (
                      <li key={row.item.id} className={`shop-row ${row.state}`}>
                        <span className="shop-name">{row.item.name}</span>
                        <span className="shop-slot">{row.item.slot}</span>
                        <span className="shop-rep">+{Math.round(row.item.repModifier * 100)}%</span>
                        <span className="shop-price">
                          {row.state === 'unaffordable'
                            ? `NEED ${row.shortfall.toLocaleString()}`
                            : row.item.priceChips.toLocaleString()}
                        </span>
                        <button
                          type="button"
                          disabled={!isActionable(row.state) || connection !== 'connected'}
                          onClick={() =>
                            row.state === 'buyable'
                              ? socketRef.current?.buyTableItem(row.item.id)
                              : socketRef.current?.equipTableItem(row.item.id)
                          }
                        >
                          {actionLabel(row.state)}
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </aside>
            ) : null}
            {/* One corner, one container.

                These three were each positioned absolutely at top 54, right 96,
                with no layout relationship to one another, so they stacked: the
                hand-history pill sat entirely inside the invite strip and the
                chat button sat on top of both. Every one of them was correct in
                isolation and they were added at different times, which is how a
                corner ends up with three things nailed to the same nail.

                The left side never had the problem because it is one positioned
                element with flex children. This is that. */}
            <div className="hud-corner hud-corner-right">
              <ShopButton />
              <button
                type="button"
                className={`lobby-toggle-button${lobbyOpen ? ' open' : ''}`}
                aria-expanded={lobbyOpen}
                onClick={() => {
                  setLobbyOpen((open) => !open)
                  socketRef.current?.listTables()
                }}
              >
                <span className="cased">TABLES</span>
              </button>
              <button
                type="button"
                className="verify-pill history-pill"
                aria-label={`Hand history, ${hands.length} hands recorded`}
                onClick={() => openPanel('history')}
              >
                <span className="cased">HANDS</span>
                <strong>{hands.length}</strong>
              </button>
              {/* One control where a three-part strip stood. The code is not
                  play information - it is needed at the moment of inviting
                  somebody, so pressing INVITE copies the link and holds the
                  code up long enough to read it out loud. */}
              <button
                type="button"
                className={`invite-chip${inviteShown && view.inviteCode.length > 0 ? ' showing-code' : ''}`}
                disabled={view.inviteCode.length === 0}
                title={
                  view.inviteCode.length === 0
                    ? 'No invite code yet'
                    : `Table code ${view.inviteCode} - click to copy the invite link`
                }
                onClick={() => {
                  void share()
                  setInviteShown(true)
                  if (inviteTimerRef.current !== null) clearTimeout(inviteTimerRef.current)
                  inviteTimerRef.current = setTimeout(() => setInviteShown(false), 6000)
                }}
              >
                <StripIcon name="invite" />
                {inviteShown && view.inviteCode.length > 0 ? (
                  view.inviteCode
                ) : (
                  <span className="visually-hidden">INVITE</span>
                )}
              </button>
              {inviteShown ? friendInvites : null}
              <ChatToggle
                open={socialOpen}
                unread={unread}
                onToggle={() => {
                  setSocialOpen((open) => !open)
                  setShopOpen(false)
                }}
              />
            </div>
            {/* Signing in is offered once a hand is over, and not for long: it is in the settings too. */}
            {askToSave && !inHand && upgradeState === 'idle' ? (
              <aside className="save-offer" aria-label="Keep your chips">
                <SaveTicket
                  onOpen={() => setUpgradeState('editing')}
                  onGone={() => setSaveDismissed(true)}
                />
                <button type="button" onClick={notNowSave}>
                  Not now
                </button>
              </aside>
            ) : null}
            {showdown === null || showdownAtMs < 0 ? null : (
              <ShowdownStage
                plan={showdown}
                atMs={showdownAtMs}
                seats={view.seats}
                bigBlind={bigBlind}
              />
            )}
            {activeGraphicsMode === 'three' ? (
              <DressingHand
                view={shownView}
                boardShown={felt?.board ?? null}
                localTurn={localTurn}
                remainingMs={turnRemaining}
                budgetMs={view.turnBudgetMs}
                bigBlind={bigBlind}
                onAction={(action) => command({ kind: 'act', action })}
              />
            ) : null}
            <TableCluster
              view={shownView}
              peek={peek}
              onPeek={setPeek}
              compact={activeGraphicsMode === 'two'}
              // Your turn shows your hand whatever the deal is doing: until the server holds
              // the clock for the dealer, a turn can open before your cards have landed, and
              // nobody should act on a hand they cannot see.
              dealt={activeGraphicsMode !== 'two' || heroDealt || localTurn}
              boardShown={
                activeGraphicsMode === 'two' ? presentation.boardShown : (felt?.board ?? null)
              }
              showing={heroShowing}
              pot={activeGraphicsMode === 'three' ? shownView.pot : 0}
              bigBlind={bigBlind}
            />
            {/* `populated` is what paints the glass, so it has to follow the
                text rather than be hardcoded. It was always on, and during a
                live hand the copy resolves to an empty string, which left a lit
                bar sitting on the felt with nothing in it. */}
            {(() => {
              const status =
                kick === null
                  ? (notice ?? view.message ?? waitingCopy(view, seatedCount, botSeats, isHost))
                  : kickCopy(kick.reason)
              return (
                <div className={`status-line${status ? ' populated' : ''}`} aria-live="polite">
                  {status}
                </div>
              )
            })()}
            {/* The 2D table draws its own placards; the ring of pins is the 3D room's. */}
            <div
              hidden={activeGraphicsMode === 'two'}
              className={`seat-ring${platesHeld ? ' plates-held' : ''}${activeGraphicsMode === 'three' ? ' projected' : ''}`}
            >
              {seats.map((seat, index) => (
                <RoomSeat
                  key={seat.seat}
                  seat={seat}
                  index={index}
                  active={
                    felt === null
                      ? seat.playerId === view.currentActor?.playerId
                      : seat.seat === felt.acting
                  }
                  local={seat.playerId === view.selfId}
                  timer={seat.playerId === view.currentActor?.playerId ? turnRemaining : null}
                  timerTotal={view.turnBudgetMs ?? 1}
                  turnKey={`${view.handNumber}:${view.street}:${view.currentActor?.playerId ?? ''}:${view.turnDeadlineMs ?? ''}`}
                  mark={marks.get(seat.seat) ?? null}
                  waiting={pending.includes(seat.seat)}
                  shownCards={(() => {
                    const shown =
                      holeSeats.find((hole) => hole.seat === seat.seat && hole.shown !== null)
                        ?.shown ?? null
                    if (shown === null)
                      return turnedOver.find((one) => one.seat === seat.seat)?.cards ?? null
                    if (showdown === null) return shown
                    const turned = cardsTurned(showdown, seat.seat, showdownAtMs)
                    return turned === 0 ? null : shown.slice(0, turned)
                  })()}
                  onSelect={() => inspectSeat(seat.seat)}
                  projected={activeGraphicsMode === 'three'}
                  bigBlind={bigBlind}
                  anchorRef={(element) => {
                    const key = seat.playerId ?? `seat-${seat.seat}`
                    if (element === null) seatRefs.current.delete(key)
                    else seatRefs.current.set(key, element)
                  }}
                />
              ))}
            </div>
            {selectedPlayerId !== null && isHost && !open && selectedPlayerId !== view.selfId ? (
              // Selecting a player offers this and nothing ever took it back, so it
              // stayed over the dealer for the rest of the session. It fades on its
              // own now, and waits while the pointer is on it or it is being held.
              <HoldAction
                key={selectedPlayerId}
                className="kick-control"
                duration={600}
                onAnimationEnd={() => setSelectedSeat(null)}
                onComplete={() =>
                  command({ kind: 'kick', targetPlayerId: selectedPlayerId, reason: 'host' })
                }
              >
                Hold to remove {selected?.name}
              </HoldAction>
            ) : null}
            {connection !== 'connected' ? <div className="network-bar">Reconnecting…</div> : null}
            {socialOpen ? (
              <ChatPanel
                feed={heardFeed}
                people={people}
                quiet={quiet}
                card={personCard}
                onPerson={openPerson}
                speaking={speaking}
                censor={(text) => (preferences.censorProfanity ? maskProfanity(text) : text)}
                connected={connection === 'connected'}
                draft={chatDraft}
                onDraft={setChatDraft}
                stopped={chatStopped}
                onSay={(text) => {
                  setChatStopped(null)
                  socketRef.current?.social({ kind: 'chat', text })
                }}
                onClose={() => setSocialOpen(false)}
              />
            ) : null}
            {presetNotice === null ? null : (
              <div className="preset-notice" role="status">
                {presetNotice}
              </div>
            )}
            <div className="after-hand">{afterHand}</div>
            <ActionMenu
              view={shownView}
              localTurn={turnShown}
              raiseTo={raiseTo}
              onRaiseTo={setRaiseTo}
              onAction={(action) => command({ kind: 'act', action })}
              onDeal={() => command({ kind: 'startHand' })}
              rebuyAmount={entryBuyIn}
              onRebuy={(amount) =>
                setSeatRequest((current) => toggleSeatRequest(current, { kind: 'rebuy', amount }))
              }
              onStand={() =>
                setSeatRequest((current) => toggleSeatRequest(current, { kind: 'stand' }))
              }
              pendingSeat={pendingSeat}
              balance={balance}
              claimsEnabled={connection === 'connected'}
              onClaimDaily={() => socketRef.current?.claimDaily()}
              onClaimRescue={() => socketRef.current?.claimRescue()}
              canDeal={isHost && seatedCount + botSeats >= 2 && view.handNumber === 0}
              seated={selfSeat !== null}
              kicked={kick !== null}
              rejoinLabel={kick?.reason === 'duplicate-session' ? 'PLAY HERE' : 'RETURN TO TABLE'}
              preset={preset}
              onPreset={setPreset}
              presetArmable={presetArmable || (localTurn && !turnShown)}
              quiet={activeGraphicsMode === 'three'}
              remainingMs={turnRemaining}
              budgetMs={view.turnBudgetMs}
              turnKey={`${view.handNumber}:${view.street}:${view.currentActor?.playerId ?? ''}:${view.turnDeadlineMs ?? ''}`}
              onRejoin={rejoin}
              bigBlind={bigBlind}
            />
            {upgradeState !== 'idle' ? (
              <UpgradePanel
                state={upgradeState}
                email={upgradeEmail}
                onEmail={setUpgradeEmail}
                onSubmit={sendUpgrade}
                onRetry={() => setUpgradeState('editing')}
                onClose={() => setUpgradeState('idle')}
              />
            ) : null}
            {view.selfId === 'pending' ? (
              <form className="inline-join" onSubmit={submitJoinCode}>
                <label htmlFor="invite-code">
                  <span className="cased">JOIN WITH CODE</span>
                </label>
                <input
                  id="invite-code"
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value)}
                  maxLength={6}
                />
                <button type="submit">
                  <span className="cased">RETRY</span>
                </button>
              </form>
            ) : null}
          </div>
        </section>
      </div>
      <div className="viewport-warning">
        <div className="viewport-rotate">
          <span className="rotate-glyph" aria-hidden="true" />
          <strong>Turn your screen sideways.</strong>
          <span>The table is laid out across the screen.</span>
        </div>
        <div className="viewport-small">
          <strong>Turn your phone upright.</strong>
          <span>The phone table is laid out upright, with your controls at the bottom.</span>
          {/* The table is hidden sideways, and its clock is not: without this a
              rotate on your turn ended in a timeout nobody saw coming. */}
          {localTurn && turnRemaining !== null ? (
            <p className="viewport-turn" role="status">
              Your turn: <SecondsLeft remainingMs={turnRemaining} /> s left
              {view.legal?.call.enabled
                ? `, ${formatAmount(view.legal.call.amount, false, bigBlind)} to call`
                : ''}
            </p>
          ) : null}
        </div>
      </div>
      {arriving ? (
        <div
          className="table-fade"
          aria-hidden="true"
          style={{ '--table-fade': `${TABLE_FADE_MS}ms` } as CSSProperties}
          onAnimationEnd={() => setArriving(false)}
        />
      ) : null}
    </main>
  )
}
