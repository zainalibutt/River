import { randomUUID } from 'node:crypto'
import {
  type BotOpponentStatsV2,
  type BotOpponentSummaryV1,
  type BotPersonality,
  type BotPolicy,
  type BotTablePreset,
  type BotTiltState,
  boughtIn,
  championPersonality,
  DEFAULT_OPPONENT_MODEL_TUNING,
  DEFAULT_OPPONENT_STATS_TUNING,
  lookOf,
  nextUtterance,
  type OpponentModelStateV1,
  type OpponentStatsStateV2,
  opponentEvidenceFromHand,
  type PlayerLook,
  publicEvidenceFromHand,
  SOLD_EMOTES,
  type SpeechCandidate,
  scheduleTableSpeech,
  summariseOpponentModel,
  summariseOpponentStats,
  type TableSummary,
  type TurnAction,
  tableStatus,
  updateOpponentModel,
  updateOpponentStats,
  VOICE_PACK,
  type VoiceEvent,
} from '@river/engine'
import { applyAdminAction, type BanList, MemoryBanList } from './admin.js'
import type { AuthenticatedPlayer, TokenVerifier } from './auth.js'
import type { ActionShadowPort, PreparedActionShadow } from './bot-learning-shadow.js'
import { MAX_LIVE_SAFE_BUDGET_MS } from './bot-live-safe.js'
import type { BotOpponentObservation, BotOpponentStore } from './bot-opponent-store.js'
import { releasePolicyHand } from './bot-policy-hand.js'
import {
  actionFor,
  type BotDecisionTraceSink,
  type BotTiltSource,
  botPlayerId,
  botsForTable,
  botsWanted,
  emptySeatsIn,
  humansIn,
  isBotPlayer,
  peekAfterDealMs,
  peekDuringThinkMs,
  randomBotTable,
  shownHoles,
  situationFor,
  thinkingMs,
} from './bot-service.js'
import type { BotRiverThinker } from './bot-thinker.js'
import { chairsFilled, type Visit, visitFor, whoLeaves, whoShows } from './bot-traffic.js'
import { type BoutiqueRequest, type BoutiqueStore, boutiqueFor } from './boutique-service.js'
import { readServerResourceConfig } from './config.js'
import { hasContactDetails } from './contact-details.js'
import {
  buyCosmetic,
  type CosmeticStore,
  type OwnedCosmetic,
  wearCosmetic,
} from './cosmetic-service.js'
import {
  claimDailyFor,
  claimRescueFor,
  type EconomyDeps,
  type SupabaseEconomy,
} from './economy-service.js'
import type { Ledger, LedgerEntry, SeatDebit, Seating, SeatingStore } from './ledger.js'
import { type PlayerHandStore, playerHandRows } from './player-hand-store.js'
import type { PlayerNames } from './player-names.js'
import {
  type PlayerReportStore,
  ReportAllowance,
  type ReportOutcome,
  TableTalk,
} from './player-reports.js'
import type { RoomCommand, RoomEvent, RoomResult, VenueId } from './protocol.js'
import { defaultRoomConfig, newInviteCode, Room, stakeForId, turnBudgetsForPreset } from './room.js'
import {
  equipItem,
  type OwnedItem,
  purchaseItem,
  type TableItemStore,
} from './table-item-service.js'
import {
  type ClientMessage,
  type ClientRoomCommand,
  parseClientMessage,
  type RoomCreationSettings,
  type ServerMessage,
  type SocialEvent,
} from './wire.js'

export interface ClientPeer {
  send(message: string): void
  close(code: number, reason: string): void
}

interface ConnectionState {
  peer: ClientPeer
  player: AuthenticatedPlayer | null
  roomId: string | null
  balance: number
  /**
   * Cached inventory. A snapshot is sent on every room event, so reading the
   * store there would put a database round trip in the hot path.
   */
  ownedItems: OwnedItem[]
  ownedCosmetics: OwnedCosmetic[]
  /** What they have from the shop, once it has been asked for. */
  bought: Set<string> | null
  identityUpgraded: boolean
  closed: boolean
  authTimer: ReturnType<typeof setTimeout> | null
}

/**
 * How soon an expired seat is asked for again when the room cannot release it
 * yet. The room removes nobody while a hand's seeds are collected, which lasts
 * a moment at the start of every hand, so the first retry is short.
 */
/** What a removed player is told, with where to say it was a mistake. */
export const REMOVED =
  'This account was removed from River for breaking the rules. To appeal, write to play@playriver.uk.'
const RELEASE_RETRY_MS = 1_000
/** The longest wait between retries, so a ledger outage is not hammered. */
const RELEASE_RETRY_MAX_MS = 30_000
/** Attempts to return a stack before it is left to the error log. */
const PAY_OUT_ATTEMPTS = 12
/** Tries at a called-off hand's bet for a player already gone, inside a shutdown's grace. */
const SHUTDOWN_VOID_ATTEMPTS = 3
const OPPONENT_WRITE_RETRY_MS = [250, 1_000] as const

function retryDelay(attempt: number): number {
  return Math.min(RELEASE_RETRY_MS * 2 ** attempt, RELEASE_RETRY_MAX_MS)
}

/** A seating is one player's under one reference; two players can share a request id. */
function seatingKey(seating: Pick<Seating, 'playerId' | 'ref'>): string {
  return `${seating.playerId}\n${seating.ref}`
}

interface RoomState {
  room: Room
  connections: Set<ConnectionState>
  queue: Promise<void>
  /**
   * This table's life in this process. A table's id and its hand numbers come
   * round again after a restart or an eviction, so a reference that must name
   * one hand once and for ever carries this too.
   */
  incarnation: string
  pendingTasks: number
  lastActivityMs: number
  reconnectTimers: Map<string, ReturnType<typeof setTimeout>>
  /**
   * Each player's current seating, named after the request that seated them,
   * which names the seating in the ledger reference of whatever ends it. A
   * reference built from the room, the player and the hand number repeated
   * whenever someone sat again before the next hand, or at a table recreated
   * after a restart, and the ledger skips a reference it has already applied:
   * that stack was never paid back.
   */
  seatings: Map<string, Seating>
  seedTimer: ReturnType<typeof setTimeout> | null
  turnTimer: ReturnType<typeof setTimeout> | null
  /** Deals the next hand after the one that just finished. */
  nextHandTimer: ReturnType<typeof setTimeout> | null
  socialActions: Map<string, number[]>
  speakingPlayers: Set<string>
  activeEmotes: Set<string>
  /** The last few lines each player said here, for a report of them and for nothing else. */
  talk: TableTalk
  /** What each person has on, for as long as they are at the table; and when they last changed. */
  looks: Map<string, PlayerLook>
  lookedAtMs: Map<string, number[]>
  botTimer: ReturnType<typeof setTimeout> | null
  /** Which character is in which bot seat, so a table keeps its cast. */
  botCast: Map<string, BotPersonality>
  /** Bot setup belongs to the room that was created, not every room in the process. */
  botSeats: number
  botPreset: BotTablePreset
  /**
   * The order a table that left its bots to chance fills its empty seats in.
   * Null fills them in seat order.
   */
  botSeatOrder: readonly number[] | null
  /** How long each of them means to stay, and who has only just gone. Empty where nobody comes or goes. */
  botVisits: Map<string, Visit>
  botGone: string[]
  /** Turns in a row each person has let run out, at an open table. */
  missedTurns: Map<string, number>
  trafficTimer: ReturnType<typeof setTimeout> | null
  /** Somebody who is about to turn over a hand they did not have to. */
  showingTimer: ReturnType<typeof setTimeout> | null
  /** Each named bot owns a separate read of each human opponent. */
  botMemories: Map<string, Map<string, OpponentModelStateV1>>
  /** Each bot's public statistics on each person, including what they showed after river bets. */
  botStats: Map<string, Map<string, OpponentStatsStateV2>>
  persistentPlayers: Map<string, boolean>
  /** Successful loads are remembered; a room's newer local evidence takes precedence. */
  loadedOpponentPairs: Set<string>
  /** Settled hands already applied to session-only bot memory. */
  observedHandKeys: Set<string>
  /** When each bot last spoke, so the table is not a crowd all shouting. */
  lastSpokeAtMs: Map<number, number>
  /** Timers for lines that have been scheduled but not yet said. */
  speechTimers: Set<ReturnType<typeof setTimeout>>
  /** Bots that have looked at their cards this hand. */
  botLooked: Set<string>
  /** A look at the cards scheduled for a bot and not yet taken; one per bot. */
  peekTimers: Map<string, ReturnType<typeof setTimeout>>
  /** When each player last looked, so pressing the cards over and over is one look. */
  lastPeekAtMs: Map<string, number>
  /**
   * The decision the pending bot timer answers.
   *
   * Every broadcast reschedules the bot whose turn it is, including broadcasts that have
   * nothing to do with its turn, and each reschedule used to start its think again from
   * zero and draw a fresh decision. A think now runs to the end unless the decision in
   * front of the bot actually changes.
   */
  botTurnKey: string | null
}

/** How loudly each moment deserves to be spoken about. */
const VOICE_PRIORITY: Partial<Record<VoiceEvent, number>> = {
  bad_beat: 60,
  win_big: 50,
  all_in: 50,
  lose_big: 40,
  bluff_caught: 40,
  raise: 30,
  win_small: 20,
  lose_small: 20,
  fold_pressured: 20,
  opponent_stalling: 10,
  greeting: 5,
  idle_banter: 0,
}

/**
 * What a bot in this seat would speak about, given what just happened.
 *
 * Returns null far more often than not. Most events are nobody's business to
 * comment on, and a table where every bot reacts to every event is the crowd
 * the scheduler exists to prevent - this is the first filter before it.
 */
function voiceEventFor(event: RoomEvent, listenerId: string): VoiceEvent | null {
  switch (event.kind) {
    case 'handStarted':
      return 'greeting'
    case 'acted': {
      if (event.playerId !== listenerId) {
        return event.action.kind === 'raiseTo' ? 'opponent_stalling' : null
      }
      if (event.action.kind === 'allIn') return 'all_in'
      if (event.action.kind === 'raiseTo') return 'raise'
      if (event.action.kind === 'fold') return 'fold_pressured'
      return null
    }
    case 'uncontested':
      return event.playerId === listenerId ? 'win_small' : null
    case 'showdown': {
      const won = event.awards.some((award) => award.playerId === listenerId)
      if (won) return 'win_big'
      // Only somebody who actually reached the showdown lost anything there.
      const reached = event.awards.length > 0
      return reached ? 'lose_big' : null
    }
    case 'bust':
      return event.playerId === listenerId ? 'lose_big' : null
    default:
      return null
  }
}

/**
 * Somewhere for a swallowed failure to go.
 *
 * Without one, a Supabase outage and a forged token close the socket with the
 * same code and leave nothing behind to tell them apart.
 */
export type HubErrorReporter = (context: string, error: unknown) => void

export interface RoomHubOptions {
  roomIdleTimeoutMs?: number
  verifyToken: TokenVerifier
  ledger: Ledger
  onError?: HubErrorReporter
  /** Injectable so a test can make a bot's choices repeatable. */
  botRng?: () => number
  /** The selected in-process policy. Defaults to the deterministic rule policy. */
  botPolicy?: BotPolicy
  /** Injected temporary bot state. Production defaults to zero tilt. */
  botTilt?: BotTiltSource
  /** Server-only decision telemetry. It is never sent on the room protocol. */
  botTrace?: BotDecisionTraceSink
  /**
   * Works out the decisions too slow for this thread, such as a solved river,
   * elsewhere while the bot thinks. Without one every decision is the quick one.
   */
  botRiverThinker?: BotRiverThinker
  /** Present only with BOT_LIVE_SAFE=true. Reserved for the Midas heads-up preset. */
  midas?: { thinker: BotRiverThinker; budgetMs: number; seats?: number }
  botOpponentStore?: BotOpponentStore
  /** Where each person's private record of their hands is written; none in tests. */
  playerHands?: PlayerHandStore
  /** Opt-in, server-only human-action forecast. Never selects a game action. */
  actionShadow?: ActionShadowPort
  /**
   * How many seats bots fill at a table whose creator did not say. Zero, the
   * default, means a table is people only - seating characters changes who acts
   * and when, so it is opted into rather than assumed. 'random' lets each table
   * draw its own number and chairs from its room id.
   */
  botSeats?: number | 'random'
  /** Whether the bots at a table that left them to chance come and go between hands. */
  botTraffic?: boolean
  boutique?: BoutiqueStore
  economy?: SupabaseEconomy
  tableItems?: TableItemStore
  cosmetics?: CosmeticStore
  /**
   * Who is barred from entering. Defaults to a list that lives as long as the
   * process - see `MemoryBanList` for what that costs. A list that throws when
   * asked keeps the player out: entry is refused until it answers.
   */
  bans?: BanList
  createRoom?: (roomId: string, settings?: RoomCreationSettings) => Room
  /**
   * Where each seating is written down as it opens and ends, so a server that
   * starts after a crash can pay back the buy-ins the crash left seated. Without
   * one nothing is written and nothing is refunded.
   */
  seatings?: SeatingStore
  /**
   * Where a member's name is read from as they come to a table. Without it,
   * everybody sits under the name their client sends.
   */
  playerNames?: PlayerNames
  /** Where a report of a player is written. Without it, whoever reports is told it was not kept. */
  reports?: PlayerReportStore
}

const DEFAULT_BOT_THINK_CAP = 4_000
/** The longest a bot waits for a decision worked out off the main thread, and how often it looks. */
const RIVER_THINK_CAP_MS = 9_000
const THINK_POLL_MS = 50
/** A look at the cards takes 1.6 seconds; a second press inside most of that is the same look. */
const PEEK_INTERVAL_MS = 1_200
/** How long before the next deal somebody who has had enough gets up. */
const GETS_UP_MS = 1_500
/** How long before the next deal somebody turns over a hand that they did not have to. */
const SHOWS_MS = 2_600

const ROOM_ID = /^[a-z0-9][a-z0-9-]{2,31}$/

/** How often in a minute somebody may be seen in something else. */
const LOOKS_A_MINUTE = 20

/** How long the name of a new open table is given to everybody who asks for one. */
const OFFER_MS = 20_000
/** The house's players at an open table, at most: with people in as well there is still room. */
const OPEN_BOTS = 6
/** Turns in a row somebody may let run out at an open table before their chair goes to another. */
const TURNS_MISSED = 3

/** The least that sits down anywhere, which the boutique never takes from anybody. */
const SMALLEST_SEAT = 50_000

export class RoomHub {
  private readonly verifyToken: TokenVerifier
  private readonly bans: BanList
  private readonly ledger: Ledger
  private readonly boutique: BoutiqueStore | undefined
  private readonly economy: SupabaseEconomy | null
  private readonly tableItems: TableItemStore | undefined
  private readonly cosmetics: CosmeticStore | undefined
  private readonly createRoom: (roomId: string, settings?: RoomCreationSettings) => Room
  private readonly roomIdleTimeoutMs: number
  private readonly evictionTimer: ReturnType<typeof setInterval>
  private readonly rooms = new Map<string, RoomState>()
  private readonly activePlayers = new Map<string, ConnectionState>()
  private readonly completed = new Map<string, ServerMessage>()
  private readonly grantInFlight = new Set<string>()
  private readonly onError: HubErrorReporter
  /**
   * Bots draw from here rather than from the hand's fairness stream. A bot must
   * never be able to influence the deck, and sharing a source with the shuffle
   * would mean its bluff frequency moved the cards.
   */
  private readonly botRng: () => number
  private readonly botSeats: number | 'random'
  private readonly botTraffic: boolean
  private readonly botPolicy: BotPolicy | undefined
  private readonly botTilt: BotTiltSource
  private readonly botTrace: BotDecisionTraceSink | undefined
  private readonly botRiverThinker: BotRiverThinker | undefined
  private readonly midas: RoomHubOptions['midas']
  /** Includes buy-ins in flight, so different room queues cannot over-admit. */
  private readonly midasTables = new Set<string>()
  private readonly botOpponentStore: BotOpponentStore | undefined
  private readonly playerHands: PlayerHandStore | undefined
  private readonly actionShadow: ActionShadowPort | undefined
  private readonly pendingOpponentWrites = new Map<string, Promise<void>>()
  private readonly seatingStore: SeatingStore | undefined
  private readonly playerNames: PlayerNames | undefined
  private readonly reports: PlayerReportStore | undefined
  private readonly reportAllowance = new ReportAllowance()
  /** Seatings that have ended whose close the book has not taken yet. */
  private readonly unconfirmedCloses = new Map<string, Seating>()
  /** Set by `settleAllTables`: every table is frozen where it stands, to be paid out. */
  private settling = false
  /** The name last given out for an open table nobody has walked into yet. */
  private offered: { roomId: string; atMs: number } | null = null
  /**
   * Stacks owed to players whose seat has gone, by player and ledger reference
   * (two players' requests can share an id, and so a reference), until the
   * ledger takes them. Their seatings stay open in the book meanwhile: closing
   * one with its money still owed is what used to leave a failed payout with
   * nothing to pay it back, not even the crash refund.
   */
  private readonly pendingPayouts = new Map<
    string,
    { seating: Seating | undefined; entry: LedgerEntry }
  >()

  constructor(options: RoomHubOptions) {
    this.roomIdleTimeoutMs =
      options.roomIdleTimeoutMs ?? readServerResourceConfig(process.env).roomIdleTimeoutMs
    this.evictionTimer = setInterval(
      () => this.evictIdleRooms(),
      Math.min(60_000, this.roomIdleTimeoutMs),
    ).unref()
    this.verifyToken = options.verifyToken
    this.bans = options.bans ?? new MemoryBanList()
    this.ledger = options.ledger
    this.onError = options.onError ?? ((): void => {})
    this.botRng = options.botRng ?? Math.random
    this.botSeats = options.botSeats === 'random' ? 'random' : Math.max(0, options.botSeats ?? 0)
    this.botTraffic = options.botTraffic === true
    this.botPolicy = options.botPolicy
    this.botTilt = options.botTilt ?? (() => ({ factor: 0 }) satisfies BotTiltState)
    this.botTrace = options.botTrace
    this.botRiverThinker = options.botRiverThinker
    this.midas = options.midas
    this.botOpponentStore = options.botOpponentStore
    this.playerHands = options.playerHands
    this.actionShadow = options.actionShadow
    this.seatingStore = options.seatings
    this.playerNames = options.playerNames
    this.reports = options.reports
    this.boutique = options.boutique
    this.economy = options.economy ?? null
    this.tableItems = options.tableItems
    this.cosmetics = options.cosmetics
    this.createRoom =
      options.createRoom ??
      ((roomId, settings) =>
        new Room(
          roomId,
          defaultRoomConfig({
            seed: `river:${roomId}`,
            inviteCode: newInviteCode(),
            ...(settings?.open === true ? { open: true } : {}),
            ...(settings?.venueId === undefined ? {} : { venueId: settings.venueId }),
            ...(settings?.maxSeats === undefined ? {} : { maxSeats: settings.maxSeats }),
            ...(settings?.stakeId === undefined ? {} : { stake: stakeForId(settings.stakeId) }),
            ...(settings?.turnTimerPreset === undefined
              ? {}
              : {
                  turnTimerPreset: settings.turnTimerPreset,
                  turnBudgetsMs: turnBudgetsForPreset(settings.turnTimerPreset),
                }),
          }),
        ))
  }

  private evictIdleRooms(): void {
    if (this.settling) return
    for (const [roomId, state] of this.rooms) {
      if (state.connections.size > 0 || state.pendingTasks > 0) continue
      if (Date.now() - state.lastActivityMs < this.roomIdleTimeoutMs) continue
      const view = state.room.viewFor('')
      if (view.phase === 'hand' || view.phase === 'seeding' || humansIn(view) > 0) continue
      // Even a bot-shaped id can still hold a seating backed by the ledger.
      if ([...state.seatings.keys()].some((playerId) => this.seatHeld(state, playerId))) continue
      if (
        [...this.pendingPayouts.values()].some(
          (pending) =>
            pending.seating?.ref.startsWith(`${roomId}:`) ||
            pending.entry.ref.startsWith(`${roomId}:`),
        )
      )
        continue
      if (
        state.seedTimer !== null ||
        state.turnTimer !== null ||
        state.botTimer !== null ||
        state.nextHandTimer !== null ||
        state.reconnectTimers.size > 0 ||
        state.speechTimers.size > 0 ||
        state.peekTimers.size > 0
      )
        continue
      this.clearRoomTimers(state)
      this.releaseEmptyMidasTable(state)
      this.rooms.delete(roomId)
    }
  }

  private clearRoomTimers(state: RoomState): void {
    this.clearSeedFinalization(state)
    this.clearTurnTimeout(state)
    this.clearBotTurn(state)
    this.clearNextHand(state)
    for (const timer of state.reconnectTimers.values()) clearTimeout(timer)
    state.reconnectTimers.clear()
    for (const timer of state.speechTimers) clearTimeout(timer)
    state.speechTimers.clear()
    for (const timer of state.peekTimers.values()) clearTimeout(timer)
    state.peekTimers.clear()
  }

  /**
   * A signed-in connection handing over the token its client has just
   * refreshed. The same player, so nothing about the session changes but how
   * long it lasts and whether it still holds developer rights.
   */
  private async reauthenticate(
    connection: ConnectionState,
    current: AuthenticatedPlayer,
    accessToken: string,
  ): Promise<void> {
    let player: AuthenticatedPlayer
    try {
      player = await this.verifyToken(accessToken)
    } catch (error) {
      this.onError('reauthenticate: token rejected', error)
      return
    }
    if (connection.closed || connection.player !== current) return
    if (player.playerId !== current.playerId) {
      this.error(connection, null, 'already_authenticated', 'Connection is already authenticated')
      return
    }
    connection.player = {
      ...current,
      admin: player.admin,
      ...(player.exp === undefined ? {} : { exp: player.exp }),
    }
  }

  private cacheReply(key: string, message: ServerMessage): void {
    this.completed.set(key, message)
    while (this.completed.size > 10_000) {
      const oldest = this.completed.keys().next().value
      if (oldest === undefined) break
      this.completed.delete(oldest)
    }
  }

  private sessionExpired(connection: ConnectionState): boolean {
    if (connection.player?.exp === undefined || Date.now() < connection.player.exp * 1_000)
      return false
    connection.peer.close(4005, 'Session expired')
    void this.disconnect(connection)
    return true
  }

  botCapabilities(): { midasAvailable: boolean; midasSeats: number; midasSeatsFree: number } {
    const configured = this.midas?.seats ?? 1
    const midasSeats =
      this.midas === undefined
        ? 0
        : Number.isSafeInteger(configured) && configured > 0
          ? configured
          : 1
    return {
      midasAvailable: this.midas !== undefined,
      midasSeats,
      midasSeatsFree: Math.max(0, midasSeats - this.midasTables.size),
    }
  }

  private releaseEmptyMidasTable(state: RoomState): void {
    if (state.botPreset === 'midas' && humansIn(state.room.viewFor('')) === 0) {
      this.midasTables.delete(state.room.id)
    }
  }

  connect(peer: ClientPeer): {
    receive: (raw: string) => Promise<void>
    close: () => Promise<void>
  } {
    const connection: ConnectionState = {
      peer,
      player: null,
      roomId: null,
      balance: 0,
      ownedItems: [],
      ownedCosmetics: [],
      bought: null,
      identityUpgraded: false,
      closed: false,
      authTimer: null,
    }
    connection.authTimer = setTimeout(() => {
      connection.peer.close(4000, 'Authentication timeout')
      void this.disconnect(connection)
    }, 10_000).unref()
    return {
      receive: (raw) => this.receive(connection, raw),
      close: () => this.disconnect(connection),
    }
  }

  private async receive(connection: ConnectionState, raw: string): Promise<void> {
    if (connection.closed) return
    const message = parseClientMessage(raw, this.midas !== undefined)
    if (message === null) {
      this.error(connection, null, 'invalid_message', 'Invalid client message')
      return
    }
    // A fresh token is taken even after the old one has run out: it is how a
    // connection stays signed in without dropping the player's next action.
    if (message.kind === 'authenticate') {
      await this.authenticate(connection, message.accessToken)
      return
    }
    if (this.sessionExpired(connection)) return
    if (connection.player === null) {
      this.error(connection, message.requestId, 'unauthenticated', 'Authenticate before joining')
      return
    }
    if (message.kind === 'enter') {
      await this.enter(connection, message)
      return
    }
    if (message.kind === 'claimDaily' || message.kind === 'claimRescue') {
      await this.grant(connection, message)
      return
    }
    if (message.kind === 'admin') {
      await this.admin(connection, message)
      return
    }
    if (message.kind === 'listTables') {
      this.send(connection, {
        kind: 'tables',
        requestId: message.requestId,
        tables: this.tableSummaries(),
      })
      return
    }
    if (
      message.kind === 'listBoutique' ||
      message.kind === 'buyBoutiqueItem' ||
      message.kind === 'wearBoutiqueItem' ||
      message.kind === 'restBoutiqueItem'
    ) {
      await this.visitBoutique(connection, message)
      return
    }
    if (message.kind === 'buyCosmetic' || message.kind === 'wearCosmetic') {
      await this.cosmetic(connection, message)
      return
    }
    if (message.kind === 'buyTableItem' || message.kind === 'equipTableItem') {
      await this.tableItem(connection, message)
      return
    }
    if (message.kind === 'report') {
      await this.report(connection, message)
      return
    }
    if (connection.roomId === null) {
      this.error(connection, message.requestId, 'not_in_room', 'Join a room first')
      return
    }
    const room = this.rooms.get(connection.roomId)
    if (room === undefined) {
      this.error(connection, message.requestId, 'room_missing', 'Room no longer exists')
      return
    }
    if (message.kind === 'social' && message.command.kind === 'look') {
      await this.wears(connection, room, message.requestId, message.command.look)
      return
    }
    await this.enqueue(room, async () => {
      if (connection.closed || this.sessionExpired(connection)) return
      if (message.kind === 'resync') {
        this.snapshot(connection, room, message.requestId, [])
      } else if (message.kind === 'social') {
        await this.social(connection, room, message)
      } else if (message.kind === 'command') {
        await this.command(connection, room, message.requestId, message.command)
      }
    })
  }

  private async authenticate(connection: ConnectionState, accessToken: string): Promise<void> {
    if (connection.player !== null) {
      await this.reauthenticate(connection, connection.player, accessToken)
      return
    }
    // Only the token check may report an authentication failure. Everything
    // after it is the session being opened, and a ledger that is down is not
    // a player who cannot prove who they are - telling them otherwise sends
    // them off to fix credentials that were never the problem.
    let player: AuthenticatedPlayer
    try {
      player = await this.verifyToken(accessToken)
    } catch (error) {
      this.onError('authenticate: token rejected', error)
      if (!connection.closed) connection.peer.close(4003, 'Authentication failed')
      await this.disconnect(connection)
      return
    }

    if (connection.closed) return
    if (player.exp !== undefined && Date.now() >= player.exp * 1_000) {
      connection.peer.close(4005, 'Session expired')
      await this.disconnect(connection)
      return
    }
    try {
      const previous = this.activePlayers.get(player.playerId)
      if (previous !== undefined) {
        if (previous.roomId !== null) {
          const state = this.rooms.get(previous.roomId)
          if (state !== undefined) {
            this.snapshot(previous, state, null, [
              { kind: 'kicked', playerId: player.playerId, reason: 'duplicate-session' },
            ])
          }
        }
        // The newer connection is registered before the old one closes, so the
        // close reads as a handover rather than the player leaving. A room plays
        // a leaving player's turn at once, which folded anyone who opened the
        // table in a second tab during their own turn.
        connection.player = player
        this.activePlayers.set(player.playerId, connection)
        previous.peer.close(4001, 'Replaced by a newer connection')
        await this.disconnect(previous)
        if (previous.roomId !== null) this.scheduleHandoverCheck(previous.roomId, player.playerId)
        connection.identityUpgraded = previous.player?.anonymous === true && !player.anonymous
      }
      if (connection.closed) return
      connection.player = player
      connection.balance = await this.ledger.balance(player.playerId)
      if (connection.closed || this.sessionExpired(connection)) return
      if (connection.authTimer !== null) clearTimeout(connection.authTimer)
      connection.authTimer = null
      this.activePlayers.set(player.playerId, connection)
      this.send(connection, {
        kind: 'authenticated',
        playerId: player.playerId,
        anonymous: player.anonymous,
        // The client uses this to decide whether to render the developer
        // panel. It is a convenience, not the check - every action is
        // re-authorised against the token on arrival, so a client that lies to
        // itself about this gets a panel whose buttons all refuse.
        admin: player.admin,
      })
    } catch (error) {
      if (connection.closed) return
      this.onError('authenticate: session could not be opened', error)
      connection.player = null
      this.activePlayers.delete(player.playerId)
      if (!connection.closed) connection.peer.close(4004, 'Could not open your session')
      await this.disconnect(connection)
    }
  }

  /**
   * The name a player sits under: a member's own, from their account, and the
   * client's for a guest. A member whose name cannot be read in time sits under
   * the client's, rather than not sitting at all.
   */
  private async seatName(player: AuthenticatedPlayer, sent: string): Promise<string> {
    if (player.anonymous || this.playerNames === undefined) return sent
    try {
      return (await this.playerNames.seatName(player.playerId)) ?? sent
    } catch (error) {
      this.onError('enter: could not read a member name', error)
      return sent
    }
  }

  private async enter(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'enter' }>,
  ): Promise<void> {
    const player = connection.player
    if (player === null) return
    if (!ROOM_ID.test(message.roomId) || message.name.trim().length === 0) {
      this.error(connection, message.requestId, 'invalid_room', 'Invalid room or player name')
      return
    }
    if (connection.roomId !== null && connection.roomId !== message.roomId) {
      this.error(connection, message.requestId, 'already_in_room', 'Leave the current room first')
      return
    }
    let banned: boolean
    try {
      banned = await this.bans.isBanned(player.playerId)
    } catch (error) {
      // A ban list that cannot be read keeps everyone out until it can. Letting
      // players in unchecked would lift every ban for as long as the database
      // is slow, and a table cannot seat anyone without that database anyway.
      this.onError('enter: could not read the ban list', error)
      this.error(
        connection,
        message.requestId,
        'join_unavailable',
        'Tables are unavailable right now. Try again in a moment.',
      )
      return
    }
    if (banned) {
      // Refused at the door rather than seated and removed, and told why: somebody
      // who does not know they were removed cannot say that it was a mistake.
      this.error(connection, message.requestId, 'removed', REMOVED)
      return
    }
    const name = await this.seatName(player, message.name.trim())
    const exists = this.rooms.has(message.roomId)
    if (!exists && message.botPreset === 'midas' && this.botCapabilities().midasSeatsFree === 0) {
      this.error(connection, message.requestId, 'midas_busy', 'Midas is busy, try again shortly')
      return
    }
    const room = this.room(message.roomId, message)
    await this.enqueue(room, async () => {
      if (connection.closed || this.sessionExpired(connection)) return
      if (
        exists &&
        !room.room.config.open &&
        message.inviteCode?.trim().toUpperCase() !== room.room.config.inviteCode.toUpperCase()
      ) {
        this.error(
          connection,
          message.requestId,
          'join_rejected',
          'That code does not match a table.',
        )
        return
      }
      let events: RoomEvent[] = []
      const reconnect = room.room.submit({ kind: 'reconnect', playerId: player.playerId })
      if (reconnect.ok) {
        events = reconnect.events
      } else {
        const result = room.room.submit({
          kind: 'join',
          playerId: player.playerId,
          name,
          ...(message.inviteCode === undefined ? {} : { inviteCode: message.inviteCode }),
        })
        if (!result.ok) {
          this.error(
            connection,
            message.requestId,
            'join_rejected',
            result.events[0]?.kind === 'rejected' ? result.events[0].message : 'Join rejected',
          )
          return
        }
        events = result.events
      }
      if (connection.identityUpgraded) {
        events = [...events, { kind: 'identityUpgraded', playerId: player.playerId }]
        connection.identityUpgraded = false
      }
      connection.roomId = message.roomId
      room.persistentPlayers.set(player.playerId, !player.anonymous)
      room.connections.add(connection)
      const reconnectTimer = room.reconnectTimers.get(player.playerId)
      if (reconnectTimer !== undefined) {
        clearTimeout(reconnectTimer)
        room.reconnectTimers.delete(player.playerId)
      }
      this.broadcast(room, message.requestId, events, connection)
    })
  }

  /**
   * A developer action.
   *
   * The role is re-read from the connection's verified token every time rather
   * than trusted from a flag set at login, so a client cannot talk itself into
   * the powers, and a refusal says as little as an ordinary one.
   */
  private async admin(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'admin' }>,
  ): Promise<void> {
    const player = connection.player
    if (player === null || !player.admin) {
      this.error(connection, message.requestId, 'forbidden', 'That is not available.')
      return
    }
    try {
      const outcome = await applyAdminAction(message.action, {
        ledger: this.ledger,
        bans: this.bans,
        actorId: player.playerId,
        ref: `admin:${player.playerId}:${message.requestId}`,
      })
      // A developer topping up their own account should see it immediately
      // rather than on the next reconnect.
      if (outcome.kind === 'chipsGranted' && outcome.targetPlayerId === player.playerId) {
        connection.balance = outcome.balance
      }
      if (outcome.kind === 'banChanged' && outcome.banned) await this.remove(outcome.targetPlayerId)
      this.send(connection, { kind: 'adminResult', requestId: message.requestId, outcome })
    } catch (error) {
      this.onError('admin: action failed', error)
      this.error(connection, message.requestId, 'admin_failed', 'That could not be processed')
    }
  }

  /**
   * Puts a player out of the table they are at. Their chips go back to them as they
   * do for anybody who drops out, and the ban list is what keeps them out.
   */
  async remove(playerId: string): Promise<void> {
    const connection = this.activePlayers.get(playerId)
    if (connection === undefined) return
    connection.peer.close(4006, 'Removed')
    await this.disconnect(connection)
  }

  /** Whether what they have on the table would buy the smallest seat again, so their purse need not. */
  private hasASeat(connection: ConnectionState, playerId: string): boolean {
    const state = connection.roomId === null ? undefined : this.rooms.get(connection.roomId)
    const seat = state?.room.viewFor(playerId).seats.find((item) => item.playerId === playerId)
    return (seat?.stack ?? 0) >= SMALLEST_SEAT
  }

  private async visitBoutique(
    connection: ConnectionState,
    message: BoutiqueRequest,
  ): Promise<void> {
    const player = connection.player
    if (player === null) return
    const { playerId } = player
    const { requestId } = message
    if (this.boutique === undefined) {
      this.error(connection, requestId, 'boutique_unavailable', 'The boutique is unavailable')
      return
    }
    if (this.grantInFlight.has(playerId)) {
      this.error(connection, requestId, 'grant_in_flight', 'A request is already in progress')
      return
    }
    this.grantInFlight.add(playerId)
    try {
      if (await this.bans.isBanned(playerId)) {
        this.error(connection, requestId, 'boutique_unavailable', 'The boutique is unavailable')
        return
      }
      if (connection.closed || this.sessionExpired(connection)) return
      if (player.admin && message.kind === 'listBoutique') await this.boutique.giveAll(playerId)
      const outcome = await boutiqueFor(
        playerId,
        message,
        this.boutique,
        this.hasASeat(connection, playerId),
      )
      if (outcome.kind === 'listed') {
        connection.bought = new Set(outcome.owned.map((item) => item.itemId))
      } else if (outcome.kind === 'purchased') {
        connection.balance = outcome.balance
        connection.bought?.add(outcome.itemId)
      }
      this.send(connection, { kind: 'boutique', requestId, outcome })
    } catch (error) {
      this.onError('boutique: request failed', error)
      this.error(connection, requestId, 'boutique_failed', 'That could not be processed')
    } finally {
      this.grantInFlight.delete(playerId)
    }
  }

  private async grant(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'claimDaily' | 'claimRescue' }>,
  ): Promise<void> {
    const player = connection.player
    if (player === null) return
    if (this.economy === null) {
      this.error(connection, message.requestId, 'grant_unavailable', 'Grants are unavailable')
      return
    }
    if (this.grantInFlight.has(player.playerId)) {
      this.error(connection, message.requestId, 'grant_in_flight', 'A grant is already in progress')
      return
    }
    this.grantInFlight.add(player.playerId)
    try {
      const deps: EconomyDeps = {
        ...this.economy,
        seated: (playerId) => Promise.resolve(this.isSeated(playerId)),
      }
      const now = Date.now()
      const outcome =
        message.kind === 'claimDaily'
          ? await claimDailyFor(player.playerId, deps, now)
          : await claimRescueFor(player.playerId, deps, now)
      if (outcome.kind === 'granted') {
        connection.balance = outcome.balance
      }
      this.send(connection, { kind: 'grant', requestId: message.requestId, outcome })
    } catch {
      this.error(connection, message.requestId, 'grant_failed', 'Grant could not be processed')
    } finally {
      this.grantInFlight.delete(player.playerId)
    }
  }

  /**
   * Buy or equip a table item.
   *
   * Serialised per player like grants are: two purchases racing would read the
   * same balance and both pass the affordability check. The ledger ref would
   * still stop a double debit, but the second would fail confusingly rather
   * than being refused cleanly.
   */
  private async tableItem(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'buyTableItem' | 'equipTableItem' }>,
  ): Promise<void> {
    const player = connection.player
    if (player === null) {
      this.error(connection, message.requestId, 'not_authenticated', 'Authenticate first')
      return
    }
    if (this.tableItems === undefined) {
      this.error(connection, message.requestId, 'items_unavailable', 'Table items are unavailable')
      return
    }
    if (this.grantInFlight.has(player.playerId)) {
      this.error(connection, message.requestId, 'grant_in_flight', 'A purchase is already running')
      return
    }
    this.grantInFlight.add(player.playerId)
    try {
      const store = this.tableItems
      const outcome =
        message.kind === 'buyTableItem'
          ? await purchaseItem(player.playerId, message.itemId, { ledger: this.ledger, store })
          : await equipItem(player.playerId, message.itemId, { store })
      if (outcome.kind === 'purchased') connection.balance = outcome.balance
      if (outcome.kind === 'purchased' || outcome.kind === 'equipped') {
        connection.ownedItems = await store.list(player.playerId)
      }
      this.send(connection, { kind: 'tableItem', requestId: message.requestId, outcome })
    } catch {
      this.error(connection, message.requestId, 'item_failed', 'That could not be processed')
    } finally {
      this.grantInFlight.delete(player.playerId)
    }
  }

  /**
   * Every open table as a lobby row.
   *
   * Rooms are in-memory per server instance, so this lists what this process
   * is hosting rather than a global directory. Only open tables with somebody at
   * them are listed: a private one is nobody else's business, code or no code.
   */
  private tableSummaries(): TableSummary[] {
    const summaries: TableSummary[] = []
    for (const [roomId, state] of this.rooms) {
      if (!state.room.config.open || this.peopleAt(state) === 0) continue
      const view = state.room.viewFor('')
      const seatsTotal = view.seats.length
      const seatsTaken = view.seats.filter((seat) => seat.playerId !== null).length
      const config = state.room.config
      summaries.push({
        roomId,
        venueId: config.venueId,
        stakeId: config.stake.id,
        smallBlind: config.stake.smallBlind,
        bigBlind: config.stake.bigBlind,
        seatsTaken,
        seatsTotal,
        handNumber: view.handNumber,
        people: this.peopleAt(state),
        // The house's players get up for a person, so only people fill a table.
        status: tableStatus(
          this.peopleAt(state) >= seatsTotal ? seatsTotal : Math.min(seatsTaken, seatsTotal - 1),
          seatsTotal,
          view.handNumber,
          view.phase === 'hand',
        ),
      })
    }
    return summaries
  }

  /** People at a table: those in a seat, and those who have come in and are waiting for one. */
  private peopleAt(state: RoomState): number {
    const here = new Set<string>()
    for (const { player } of state.connections) if (player !== null) here.add(player.playerId)
    for (const { playerId } of state.room.viewFor('').seats) {
      if (playerId !== null && !isBotPlayer(playerId)) here.add(playerId)
    }
    return here.size
  }

  /** People at a table with the page open. A seat is held a while for somebody who has gone. */
  private presentAt(state: RoomState): number {
    const here = new Set<string>()
    for (const { player } of state.connections) if (player !== null) here.add(player.playerId)
    return here.size
  }

  /**
   * Where somebody who only wants a game should go: the open table with the most
   * people there now and a chair for one more, or else a new one, by the name it will have.
   *
   * A new table does not exist until somebody enters it. Its name is kept for a
   * moment, so that people who ask together are sent to the same one.
   */
  openTable(apart: ReadonlySet<string> = new Set()): { roomId: string; people: number } {
    let best: { roomId: string; people: number } | null = null
    for (const [roomId, state] of this.rooms) {
      if (!state.room.config.open) continue
      const people = this.presentAt(state)
      if (people === 0 || this.peopleAt(state) >= state.room.config.maxSeats) continue
      if ([...state.connections].some(({ player }) => player && apart.has(player.playerId)))
        continue
      if (best === null || people > best.people) best = { roomId, people }
    }
    if (best !== null) return best
    const now = Date.now()
    if (
      this.offered === null ||
      now - this.offered.atMs > OFFER_MS ||
      this.rooms.has(this.offered.roomId)
    ) {
      this.offered = { roomId: `open-${randomUUID().slice(0, 8)}`, atMs: now }
    }
    return { roomId: this.offered.roomId, people: 0 }
  }

  /** How many people are at open tables now. */
  peoplePlaying(): number {
    let people = 0
    for (const state of this.rooms.values())
      if (state.room.config.open) people += this.presentAt(state)
    return people
  }

  /**
   * The most chairs the house's players may have at an open table: never the last
   * one, nor one that somebody already here is waiting for.
   */
  private botRoom(state: RoomState): number {
    return Math.max(0, state.room.config.maxSeats - this.peopleAt(state) - 1)
  }

  /**
   * The live table an invite code opens, for a short link.
   *
   * Rooms stay in memory for the life of the process, so a table everybody
   * left hours ago still holds its code. Live means a person is connected to
   * the table or still holds a seat at it, which covers somebody inside the
   * reconnect grace; a table left to its bots is not. Two live tables that
   * happen to share a code open neither, since either could be the wrong one.
   */
  liveTableForInviteCode(code: string): { roomId: string; venueId: VenueId } | null {
    const wanted = code.trim().toUpperCase()
    if (wanted.length === 0) return null
    const live: { roomId: string; venueId: VenueId }[] = []
    for (const [roomId, state] of this.rooms) {
      const config = state.room.config
      if (config.inviteCode.toUpperCase() !== wanted) continue
      if (state.connections.size === 0 && humansIn(state.room.viewFor('')) === 0) continue
      live.push({ roomId, venueId: config.venueId })
    }
    return live.length === 1 ? (live[0] ?? null) : null
  }

  /** Buy or wear a cosmetic. Serialised per player, like every other spend. */
  private async cosmetic(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'buyCosmetic' | 'wearCosmetic' }>,
  ): Promise<void> {
    const player = connection.player
    if (player === null) {
      this.error(connection, message.requestId, 'not_authenticated', 'Authenticate first')
      return
    }
    if (this.cosmetics === undefined) {
      this.error(
        connection,
        message.requestId,
        'cosmetics_unavailable',
        'Cosmetics are unavailable',
      )
      return
    }
    if (this.grantInFlight.has(player.playerId)) {
      this.error(connection, message.requestId, 'grant_in_flight', 'A purchase is already running')
      return
    }
    this.grantInFlight.add(player.playerId)
    try {
      const store = this.cosmetics
      const outcome =
        message.kind === 'buyCosmetic'
          ? await buyCosmetic(player.playerId, message.cosmeticId, { ledger: this.ledger, store })
          : await wearCosmetic(player.playerId, message.cosmeticId, { store })
      if (outcome.kind === 'purchased') connection.balance = outcome.balance
      if (outcome.kind === 'purchased' || outcome.kind === 'worn') {
        connection.ownedCosmetics = await store.list(player.playerId)
      }
      this.send(connection, { kind: 'cosmetic', requestId: message.requestId, outcome })
    } catch {
      this.error(connection, message.requestId, 'cosmetic_failed', 'That could not be processed')
    } finally {
      this.grantInFlight.delete(player.playerId)
    }
  }

  private isSeated(playerId: string): boolean {
    const connection = this.activePlayers.get(playerId)
    if (connection === undefined || connection.roomId === null) return false
    const state = this.rooms.get(connection.roomId)
    if (state === undefined) return false
    return state.room.viewFor(playerId).seats.some((seat) => seat.playerId === playerId)
  }

  private async command(
    connection: ConnectionState,
    state: RoomState,
    requestId: string,
    command: ClientRoomCommand,
  ): Promise<void> {
    const player = connection.player
    if (player === null || connection.roomId === null) return
    const cacheKey = `${player.playerId}:${requestId}`
    const cached = this.completed.get(cacheKey)
    if (cached !== undefined) {
      this.send(connection, cached)
      return
    }
    const serverCommand = this.withPlayer(command, player.playerId)
    let shadowPrepared: PreparedActionShadow | null = null
    if (command.kind === 'act' && this.actionShadow !== undefined) {
      try {
        shadowPrepared = this.actionShadow.prepare(
          connection.roomId,
          player.playerId,
          state.room.viewFor(player.playerId),
          state.room.currentActions(),
        )
      } catch (error) {
        this.onError('action shadow prepare failed', error)
      }
    }
    let result: RoomResult
    if (command.kind === 'sit' || command.kind === 'rebuy') {
      if (command.kind === 'sit' && state.botPreset === 'midas') {
        if (!this.midasTables.has(state.room.id) && this.botCapabilities().midasSeatsFree === 0) {
          this.error(connection, requestId, 'midas_busy', 'Midas is busy, try again shortly')
          return
        }
        this.midasTables.add(state.room.id)
      }
      try {
        result = await this.debitThenApply(connection, state, requestId, serverCommand, command)
      } finally {
        this.releaseEmptyMidasTable(state)
      }
    } else if (command.kind === 'stand' || command.kind === 'leave') {
      result = await this.applyThenCredit(connection, state, requestId, serverCommand)
    } else if (command.kind === 'kick') {
      if (serverCommand.kind !== 'kick') throw new Error('kick command lost its server identity')
      result = await this.kickThenCredit(connection, state, requestId, serverCommand)
    } else {
      // Fill the table on the way into a hand, not when a seat is taken.
      // Seating bots as people arrive races them for seats, and a person who
      // clicked an empty chair a moment ago finds a bot in it.
      if (command.kind === 'startHand') {
        this.seatBots(state)
        await this.loadBotMemories(state)
      }
      if (
        command.kind === 'startHand' &&
        state.room.viewFor(player.playerId).handNumber === 0 &&
        !state.room.config.open &&
        state.room.config.hostPlayerId !== player.playerId
      ) {
        result = {
          ok: false,
          events: [
            {
              kind: 'rejected',
              playerId: player.playerId,
              message: 'only the host can deal first',
            },
          ],
        }
      } else {
        result = state.room.submit(serverCommand)
      }
    }
    if (!result.ok) {
      const rejected = result.events.find((event) => event.kind === 'rejected')
      const message: ServerMessage = {
        kind: 'error',
        requestId,
        code: 'command_rejected',
        message: rejected?.message ?? 'Command rejected',
      }
      this.cacheReply(cacheKey, message)
      this.send(connection, message)
      return
    }
    if (
      shadowPrepared !== null &&
      command.kind === 'act' &&
      result.events.some((event) => event.kind === 'acted' && event.playerId === player.playerId)
    ) {
      try {
        this.actionShadow?.accepted(shadowPrepared, command.action)
      } catch (error) {
        this.onError('action shadow update failed', error)
      }
    }
    if (command.kind === 'stand' || command.kind === 'leave') {
      this.forgetShadowActor(connection.roomId, player.playerId)
      // An all-in leave keeps the seat until its hand is over; that closes it then.
      this.closeSeatingIfGone(state, player.playerId)
    }
    if (command.kind === 'kick') {
      this.forgetShadowActor(connection.roomId, command.targetPlayerId)
      this.closeSeatingIfGone(state, command.targetPlayerId)
    }
    this.broadcast(state, requestId, result.events, connection)
    const reply: ServerMessage = {
      kind: 'snapshot',
      roomId: connection.roomId,
      requestId,
      view: state.room.viewFor(player.playerId),
      balance: connection.balance,
      ownedItems: connection.ownedItems.map((entry) => ({ ...entry })),
      ownedCosmetics: connection.ownedCosmetics.map((entry) => ({ ...entry })),
      botSeats: state.botSeats,
      botPreset: state.botPreset,
      rabbit: state.room.rabbitFor(player.playerId),
      events: result.events,
    }
    this.cacheReply(cacheKey, reply)
    if (command.kind === 'leave') {
      state.connections.delete(connection)
      connection.roomId = null
    }
  }

  /**
   * What somebody has on, told to everybody at the table, and to them what everybody else has.
   *
   * What they own is looked up before the room's queue is joined, so that a slow answer holds up nobody's
   * hand. If it cannot be looked up, they are seen in what is free.
   */
  private async wears(
    connection: ConnectionState,
    state: RoomState,
    requestId: string,
    asked: PlayerLook,
  ): Promise<void> {
    const playerId = connection.player?.playerId
    if (playerId === undefined) return
    const now = Date.now()
    const recent = (state.lookedAtMs.get(playerId) ?? []).filter((at) => at > now - 60_000)
    if (recent.length >= LOOKS_A_MINUTE) {
      this.error(connection, requestId, 'rate_limited', 'Slow down before changing again')
      return
    }
    state.lookedAtMs.set(playerId, [...recent, now])
    let owned: string[] = []
    if (this.boutique !== undefined && boughtIn(asked).length > 0) {
      try {
        owned = (await this.boutique.list(playerId)).map((item) => item.itemId)
      } catch (error) {
        this.onError('look: could not read what they own', error)
      }
    }
    await this.enqueue(state, async () => {
      if (connection.closed || !state.connections.has(connection)) return
      const look = lookOf(asked, owned)
      state.looks.set(playerId, look)
      this.broadcastSocial(state, requestId, { kind: 'look', playerId, look })
      const here = new Set([
        ...[...state.connections].map((other) => other.player?.playerId),
        ...state.room.viewFor(playerId).seats.map((seat) => seat.playerId),
      ])
      for (const [other, theirs] of state.looks) {
        if (!here.has(other)) {
          state.looks.delete(other)
          state.lookedAtMs.delete(other)
        } else if (other !== playerId && connection.roomId !== null) {
          this.send(connection, {
            kind: 'social',
            roomId: connection.roomId,
            requestId: null,
            event: { kind: 'look', playerId: other, look: theirs },
          })
        }
      }
    })
  }

  private async social(
    connection: ConnectionState,
    state: RoomState,
    message: Extract<ClientMessage, { kind: 'social' }>,
  ): Promise<void> {
    const player = connection.player
    if (player === null || connection.roomId === null) return
    const { command } = message
    if (command.kind === 'look') return
    if (command.kind === 'peek') {
      this.peek(state, player.playerId, message.requestId, command.holding)
      return
    }
    if (
      command.kind === 'emote' &&
      state.room.viewFor(player.playerId).currentActor?.playerId === player.playerId
    ) {
      this.error(
        connection,
        message.requestId,
        'emote_unavailable',
        'Emotes are unavailable during your turn',
      )
      return
    }
    if (command.kind === 'emote' && !(await this.mayUse(connection, command.emote))) {
      this.error(connection, message.requestId, 'emote_unavailable', 'That one is sold in the shop')
      return
    }
    if (command.kind === 'speaking') {
      const wasSpeaking = state.speakingPlayers.has(player.playerId)
      if (wasSpeaking === command.speaking) return
      if (command.speaking) state.speakingPlayers.add(player.playerId)
      else state.speakingPlayers.delete(player.playerId)
      this.broadcastSocial(state, message.requestId, {
        kind: 'speaking',
        playerId: player.playerId,
        speaking: command.speaking,
      })
      return
    }
    if (!this.consumeSocialAction(state, player.playerId)) {
      this.error(
        connection,
        message.requestId,
        'rate_limited',
        'Slow down before sending another chat or emote',
      )
      return
    }
    const sentAtMs = state.room.config.nowMs()
    if (command.kind === 'chat') {
      if (state.room.config.open && hasContactDetails(command.text)) {
        this.error(
          connection,
          message.requestId,
          'chat_refused',
          'Links, email addresses and phone numbers cannot be sent at an open table.',
        )
        return
      }
      this.broadcastSocial(state, message.requestId, {
        kind: 'chat',
        playerId: player.playerId,
        text: command.text,
        sentAtMs,
      })
      return
    }
    this.broadcastSocial(state, message.requestId, {
      kind: 'emote',
      playerId: player.playerId,
      emote: command.emote,
      sentAtMs,
    })
    state.activeEmotes.add(player.playerId)
  }

  /** Whether a gesture is free, or one this player has bought. */
  private async mayUse(connection: ConnectionState, emote: string): Promise<boolean> {
    const item = Object.hasOwn(SOLD_EMOTES, emote) ? SOLD_EMOTES[emote] : undefined
    if (item === undefined) return true
    const playerId = connection.player?.playerId
    if (this.boutique === undefined || playerId === undefined) return false
    if (connection.bought === null) {
      try {
        const owned = await this.boutique.list(playerId)
        connection.bought = new Set(owned.map(({ itemId }) => itemId))
      } catch (error) {
        this.onError('emote: could not read what they own', error)
        return false
      }
    }
    return connection.bought.has(item)
  }

  /**
   * One player reporting another, answered to them alone.
   *
   * It stays out of the room's queue: writing it down holds up nobody's hand.
   */
  private async report(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'report' }>,
  ): Promise<void> {
    const outcome = await this.fileReport(connection, message)
    if (connection.closed) return
    this.send(connection, { kind: 'report', requestId: message.requestId, outcome })
  }

  private async fileReport(
    connection: ConnectionState,
    message: Extract<ClientMessage, { kind: 'report' }>,
  ): Promise<ReportOutcome> {
    const reporterId = connection.player?.playerId
    const reportedId = message.targetPlayerId
    if (reportedId === reporterId) return { kind: 'refused', reason: 'self' }
    const state = connection.roomId === null ? undefined : this.rooms.get(connection.roomId)
    // Only somebody who has been at this table, so that a report is never of an id from elsewhere.
    if (
      reporterId === undefined ||
      state === undefined ||
      !(
        state.talk.has(reportedId) ||
        state.room.viewFor(reporterId).seats.some((seat) => seat.playerId === reportedId)
      )
    ) {
      return { kind: 'refused', reason: 'not-here' }
    }
    if (this.reports === undefined) return { kind: 'refused', reason: 'unavailable' }
    if (!this.reportAllowance.take(reporterId, Date.now())) {
      return { kind: 'refused', reason: 'too-many' }
    }
    try {
      await this.reports.add({
        reporterId,
        reportedId,
        tableId: state.room.id,
        reason: message.reason,
        note: message.note,
        lines: state.talk.lines(reportedId),
      })
      return { kind: 'recorded' }
    } catch (error) {
      this.onError('report: could not be recorded', error)
      return { kind: 'refused', reason: 'unavailable' }
    }
  }

  private async kickThenCredit(
    connection: ConnectionState,
    state: RoomState,
    requestId: string,
    serverCommand: Extract<RoomCommand, { kind: 'kick' }>,
  ): Promise<RoomResult> {
    const targetSeat = state.room
      .viewFor(serverCommand.byPlayerId)
      .seats.find((seat) => seat.playerId === serverCommand.targetPlayerId)
    const stack = targetSeat?.stack ?? 0
    const seating = state.seatings.get(serverCommand.targetPlayerId)
    // The room decides first, and only a seat it has released is paid. Paying
    // first and taking it back on a refusal could fail halfway, and left the
    // player with their stack twice when the take-back did.
    const result = state.room.submit(serverCommand)
    if (!result.ok || stack === 0 || this.seatHeld(state, serverCommand.targetPlayerId)) {
      return result
    }
    await this.payOut(seating, {
      playerId: serverCommand.targetPlayerId,
      delta: stack,
      reason: 'table_kick_cash_out',
      ref: `${connection.roomId}:${requestId}:credit`,
    })
    return result
  }

  private async debitThenApply(
    connection: ConnectionState,
    state: RoomState,
    requestId: string,
    serverCommand: RoomCommand,
    command: Extract<ClientRoomCommand, { kind: 'sit' | 'rebuy' }>,
  ) {
    const player = connection.player
    if (player === null || connection.roomId === null) throw new Error('missing player context')
    const amount = command.kind === 'sit' ? command.buyIn : command.amount
    const reason = command.kind === 'sit' ? 'table_buy_in' : 'table_rebuy'
    // What the seating will be once this lands: a new one for a sit, the one
    // already open grown by a rebuy.
    const before = command.kind === 'rebuy' ? state.seatings.get(player.playerId) : undefined
    const seating: Seating | undefined =
      command.kind === 'sit'
        ? {
            playerId: player.playerId,
            ref: `${connection.roomId}:${requestId}`,
            buyIn: amount,
            openedAtMs: state.room.config.nowMs(),
          }
        : before !== undefined && before.buyIn > 0
          ? { ...before, buyIn: before.buyIn + amount }
          : undefined
    try {
      const debit = await this.debitSeat(seating, {
        playerId: player.playerId,
        delta: -amount,
        reason,
        ref: `${connection.roomId}:${requestId}:debit`,
      })
      connection.balance = debit.balance
      if (debit.replay) {
        // The ledger has this request's debit already, so it was carried out
        // before, by this server or one before it, whose answer is forgotten.
        // Seating the player now would hand them a stack nobody paid for.
        return {
          ok: false,
          events: [
            {
              kind: 'rejected' as const,
              playerId: player.playerId,
              message: 'that request was already handled',
            },
          ],
        }
      }
    } catch (error) {
      return {
        ok: false,
        events: [
          {
            kind: 'rejected' as const,
            playerId: player.playerId,
            message: error instanceof Error ? error.message : 'Ledger debit failed',
          },
        ],
      }
    }
    const result = state.room.submit(serverCommand)
    if (!result.ok) {
      const refund = {
        playerId: player.playerId,
        delta: amount,
        reason: `${reason}_refund`,
        ref: `${connection.roomId}:${requestId}:refund`,
      }
      // A refused sit never seated anyone; a refused rebuy leaves the seating
      // the size it was.
      connection.balance =
        command.kind === 'sit'
          ? await this.applyToSeating('close', seating, refund)
          : await this.applyToSeating('open', before, refund)
    } else if (command.kind === 'sit' && seating !== undefined) {
      state.seatings.set(player.playerId, seating)
    } else if (before !== undefined && seating !== undefined) {
      before.buyIn = seating.buyIn
    }
    return result
  }

  private async applyThenCredit(
    connection: ConnectionState,
    state: RoomState,
    requestId: string,
    serverCommand: RoomCommand,
  ) {
    const player = connection.player
    if (player === null || connection.roomId === null) throw new Error('missing player context')
    const seat = state.room
      .viewFor(player.playerId)
      .seats.find((item) => item.playerId === player.playerId)
    const amount = seat?.stack ?? 0
    const seating = state.seatings.get(player.playerId)
    // The room decides first: a stand it refuses, mid-hand say, moves no chips
    // at all. Crediting first and debiting back on a refusal could fail on the
    // way back, by which time the chips might already be spent, and the player
    // kept both. Once the seat is released its stack is owed, and paid until
    // the ledger takes it.
    const result = state.room.submit(serverCommand)
    // An all-in leave keeps its seat until the hand settles, and is paid then.
    if (!result.ok || amount === 0 || this.seatHeld(state, player.playerId)) return result
    const balance = await this.payOut(seating, {
      playerId: player.playerId,
      delta: amount,
      reason: serverCommand.kind === 'stand' ? 'table_cash_out' : 'table_leave',
      ref: `${connection.roomId}:${requestId}:credit`,
    })
    if (balance !== null) connection.balance = balance
    return result
  }

  private seatHeld(state: RoomState, playerId: string): boolean {
    return state.room.viewFor('').seats.some((seat) => seat.playerId === playerId)
  }

  private withPlayer(command: ClientRoomCommand, playerId: string): RoomCommand {
    switch (command.kind) {
      case 'sit':
        return { ...command, playerId }
      case 'stand':
      case 'leave':
        return { kind: command.kind, playerId }
      case 'startHand':
        return command
      case 'submitSeed':
        return { ...command, playerId }
      case 'kick':
        return { ...command, byPlayerId: playerId }
      case 'act':
        return { ...command, playerId }
      case 'rebuy':
        return { ...command, playerId }
      case 'showHands':
        return { ...command, playerId }
      case 'rabbitHunt':
        return { kind: 'rabbitHunt', playerId }
      case 'showCards':
        return { ...command, playerId }
    }
  }

  private async disconnect(connection: ConnectionState): Promise<void> {
    if (connection.closed) return
    connection.closed = true
    if (connection.authTimer !== null) clearTimeout(connection.authTimer)
    connection.authTimer = null
    const player = connection.player
    if (player === null) return
    const active = this.activePlayers.get(player.playerId)
    if (active === connection) {
      this.activePlayers.delete(player.playerId)
    }
    // A newer connection for this player is already live, so this close is a
    // stale socket going away, not the player leaving. Treating it as a
    // disconnect marked a player who was actively playing as away, and the room
    // folds an away player the moment their turn is driven: a second tab, a
    // reconnect whose old socket closed late, or a development double mount all
    // folded a live player in the middle of their own turn.
    const superseded = active !== undefined && active !== connection
    if (connection.roomId === null) return
    const state = this.rooms.get(connection.roomId)
    if (state === undefined) return
    await this.enqueue(state, async () => {
      if (superseded) {
        state.connections.delete(connection)
        return
      }
      if (state.speakingPlayers.delete(player.playerId)) {
        this.broadcastSocial(state, null, {
          kind: 'speaking',
          playerId: player.playerId,
          speaking: false,
        })
      }
      state.connections.delete(connection)
      const result = state.room.submit({ kind: 'disconnect', playerId: player.playerId })
      if (result.ok) {
        this.broadcast(state, null, result.events)
        this.scheduleReconnectExpiry(state, player.playerId)
      }
    })
  }

  private room(roomId: string, settings?: RoomCreationSettings): RoomState {
    const existing = this.rooms.get(roomId)
    // A venue only applies to a table being created. Applying it to one that
    // already exists would move everyone already sitting there.
    if (existing !== undefined) return existing
    const room = this.createRoom(roomId, settings)
    if (settings?.botPreset === 'midas' && this.midas !== undefined) {
      // The thinker gets 70% of the remaining clock. Leave another poll plus
      // scheduling headroom, including when a caller supplies shorter clocks.
      const minimum = Math.ceil(
        (Math.min(MAX_LIVE_SAFE_BUDGET_MS, this.midas.budgetMs) + 100) / 0.7,
      )
      room.config.turnBudgetsMs = Object.fromEntries(
        Object.entries(room.config.turnBudgetsMs).map(([street, ms]) => [
          street,
          Math.max(ms, minimum),
        ]),
      ) as typeof room.config.turnBudgetsMs
    }
    // A number from the creator is kept as given. Without one, a hub that fills
    // tables at random lets the room id choose how many and which chairs.
    const drawn =
      settings?.botSeats === undefined && this.botSeats === 'random'
        ? randomBotTable(roomId, room.config.maxSeats)
        : null
    const asked =
      settings?.botSeats ?? drawn?.count ?? (this.botSeats === 'random' ? 0 : this.botSeats)
    const created: RoomState = {
      room,
      connections: new Set(),
      queue: Promise.resolve(),
      incarnation: randomUUID().replace(/-/g, '').slice(0, 12),
      pendingTasks: 0,
      lastActivityMs: Date.now(),
      reconnectTimers: new Map(),
      seatings: new Map(),
      seedTimer: null,
      turnTimer: null,
      socialActions: new Map(),
      speakingPlayers: new Set(),
      activeEmotes: new Set(),
      talk: new TableTalk(),
      looks: new Map(),
      lookedAtMs: new Map(),
      botTimer: null,
      botCast: new Map(),
      botSeats: Math.max(
        0,
        Math.min(room.config.maxSeats - 1, room.config.open ? OPEN_BOTS : Infinity, asked),
      ),
      botPreset: settings?.botPreset ?? 'random',
      botSeatOrder: drawn?.order ?? null,
      botVisits: new Map(),
      botGone: [],
      missedTurns: new Map(),
      trafficTimer: null,
      showingTimer: null,
      botMemories: new Map(),
      botStats: new Map(),
      persistentPlayers: new Map(),
      loadedOpponentPairs: new Set(),
      observedHandKeys: new Set(),
      lastSpokeAtMs: new Map(),
      speechTimers: new Set(),
      botLooked: new Set(),
      peekTimers: new Map(),
      lastPeekAtMs: new Map(),
      botTurnKey: null,
      nextHandTimer: null,
    }
    this.rooms.set(roomId, created)
    return created
  }

  /**
   * Return every seated stack to the bankroll that paid for it.
   *
   * Tables live in this process's memory and nowhere else, so a restart takes
   * every seat with it - while the buy-in that funded the seat stays debited in
   * a database that does not restart. The player comes back to a table that no
   * longer exists, minus the chips it cost them, with nothing to show for it.
   *
   * There was already careful handling for the two ways a seat ends while the
   * server is alive, a kick and an expired reconnect grace, and none at all for
   * the server simply stopping. Two accounts finished a session on exactly zero
   * that way: signup grant in, buy-in out, nothing back. On a deployed server
   * that is every seated player, every deploy.
   *
   * Idempotent by ref, so a second call settles each seating once. A hard kill
   * still loses them; `refundCrashedSeatings` is what pays those back, on the
   * next start, from the seatings this closes here and a crash never does.
   */
  async settleAllTables(): Promise<void> {
    this.settling = true
    clearInterval(this.evictionTimer)
    // Let whatever each table was already doing finish, then nothing else runs.
    await Promise.all([...this.rooms.values()].map((state) => state.queue))
    await Promise.all(this.pendingOpponentWrites.values())
    const closing: Promise<void>[] = []
    for (const state of this.rooms.values()) {
      const view = state.room.viewFor('')
      // A hand cut off by the shutdown is called off: its pot was never
      // awarded, so each player gets back what they put in it, with their stack.
      // Paying stacks alone lost every chip already bet.
      const inPot = state.room.unsettledContributions()
      for (const seat of view.seats) {
        const playerId = seat.playerId
        // Bots have no bankroll to return anything to, and crediting one would
        // mint chips against an id no account owns.
        if (playerId === null || state.botCast.has(playerId)) continue
        const owed = seat.stack + (inPot.get(playerId) ?? 0)
        inPot.delete(playerId)
        if (owed > 0) {
          try {
            const ref = this.seatingRef(state, playerId)
            await this.applyToSeating('close', state.seatings.get(playerId), {
              playerId,
              delta: owed,
              reason: 'table_shutdown_cash_out',
              ref: `${ref}:shutdown`,
            })
          } catch (error) {
            // One player's failure must not strand the rest of the table. The
            // seating stays open, so the next server to start pays its buy-in.
            this.onError('settleAllTables: could not return a stack', error)
            continue
          }
        }
        // Over, whatever it had left: an empty seat included.
        const seating = state.seatings.get(playerId)
        if (seating !== undefined) closing.push(this.closeSeatingNow(seating))
      }
      // Bets from players who folded out by leaving during the hand. Their
      // seatings closed when they left, so these go to the ledger alone, under
      // a reference naming the hand, which lands once however often this runs.
      for (const [playerId, amount] of inPot) {
        if (state.botCast.has(playerId) || isBotPlayer(playerId)) continue
        const entry = {
          playerId,
          delta: amount,
          reason: 'table_shutdown_void',
          ref: `${state.room.id}:${state.incarnation}:hand-${view.handNumber}:${playerId}:void`,
        }
        // Their seating is closed, so no crash refund would ever find this:
        // it is tried a few times before the process goes, then reported.
        for (let attempt = 0; attempt < SHUTDOWN_VOID_ATTEMPTS; attempt += 1) {
          try {
            await this.ledger.apply(entry)
            break
          } catch (error) {
            this.onError(
              `settleAllTables: could not return ${amount} chips bet in a called-off hand`,
              error,
            )
            if (attempt + 1 < SHUTDOWN_VOID_ATTEMPTS) {
              await new Promise<void>((resolve) => setTimeout(resolve, retryDelay(attempt)))
            }
          }
        }
      }
    }
    // Stacks still owed to players who have already gone, tried once more.
    for (const key of [...this.pendingPayouts.keys()]) {
      await this.tryPayOut(key, PAY_OUT_ATTEMPTS)
    }
    // And any seating that ended earlier whose close has not been written yet.
    for (const seating of this.unconfirmedCloses.values()) {
      closing.push(this.closeSeatingNow(seating))
    }
    await Promise.all(closing)
    await Promise.all(this.pendingOpponentWrites.values())
    this.midasTables.clear()
  }

  /**
   * Pay back the buy-ins a crashed server left seated.
   *
   * A graceful shutdown pays every seated stack back, but a crash or a forced
   * kill never gets to, and the tables go with the process. This pays back each
   * seating a previous server opened and never closed: its buy-in and every
   * rebuy, not the stack at the moment of the crash, which lived only in the
   * memory that was lost.
   *
   * Only seatings opened before `startedAtMs`, when this server started, are
   * considered, and never one this server holds. Each refund is named after its
   * seating, so running this again pays nothing twice. Returns how many it paid.
   */
  async refundCrashedSeatings(startedAtMs: number): Promise<number> {
    const store = this.seatingStore
    if (store === undefined) return 0
    const ours = new Set<string>()
    for (const state of this.rooms.values()) {
      for (const seating of state.seatings.values()) ours.add(seatingKey(seating))
    }
    let refunded = 0
    for (const seating of await store.unsettled(startedAtMs)) {
      if (ours.has(seatingKey(seating))) continue
      try {
        // Paid and closed together, under a reference that names the seating,
        // so a later run pays nothing twice.
        await store.closeWith(
          {
            playerId: seating.playerId,
            delta: seating.buyIn,
            reason: 'table_crash_refund',
            ref: `${seating.ref}:crash-refund`,
          },
          seating,
        )
      } catch (error) {
        this.onError(`crash refund: could not pay back ${seating.ref}`, error)
        continue
      }
      refunded += 1
    }
    return refunded
  }

  /**
   * Give a player whose newer connection took over from one at a table the
   * reconnect grace to come back to it, as after any dropped socket.
   *
   * The takeover tells the room nothing, so a second tab cannot fold anyone.
   * Entering the table clears this timer; if the player never does, the room
   * hears then that they left, and the usual grace to release the seat follows.
   */
  private scheduleHandoverCheck(roomId: string, playerId: string): void {
    const state = this.rooms.get(roomId)
    if (state === undefined) return
    const existing = state.reconnectTimers.get(playerId)
    if (existing !== undefined) clearTimeout(existing)
    const timer = setTimeout(() => {
      void this.enqueue(state, async () => {
        if (state.reconnectTimers.get(playerId) !== timer) return
        state.reconnectTimers.delete(playerId)
        if (this.activePlayers.get(playerId)?.roomId === roomId) return
        if (state.speakingPlayers.delete(playerId)) {
          this.broadcastSocial(state, null, { kind: 'speaking', playerId, speaking: false })
        }
        const result = state.room.submit({ kind: 'disconnect', playerId })
        if (result.ok) {
          this.broadcast(state, null, result.events)
          this.scheduleReconnectExpiry(state, playerId)
        }
      })
    }, state.room.config.reconnectGraceMs)
    state.reconnectTimers.set(playerId, timer)
  }

  /**
   * Release a disconnected player's seat once their reconnect grace runs out.
   *
   * The room removes nobody while a hand's seeds are collected, and a refusal
   * used to be final: the seat and its stack stayed at the table, posting
   * blinds for somebody who had gone. It is now asked again until the seat is
   * released or the player is back.
   */
  private scheduleReconnectExpiry(
    state: RoomState,
    playerId: string,
    delayMs = state.room.config.reconnectGraceMs,
    attempt = 0,
  ): void {
    const existing = state.reconnectTimers.get(playerId)
    if (existing !== undefined) clearTimeout(existing)
    const timer = setTimeout(() => {
      void this.enqueue(state, async () => {
        // A reconnect clears the timer, but not a callback that had already
        // fired and was waiting in the queue behind it.
        if (state.reconnectTimers.get(playerId) !== timer) return
        state.reconnectTimers.delete(playerId)
        if (!(await this.releaseExpiredSeat(state, playerId))) {
          this.scheduleReconnectExpiry(state, playerId, retryDelay(attempt), attempt + 1)
        }
      })
    }, delayMs)
    state.reconnectTimers.set(playerId, timer)
  }

  /**
   * Release an expired seat, then pay its stack back. False means the room
   * cannot release it yet.
   *
   * Released first, the reverse of a stand. A stand has a player waiting on the
   * answer, so a failed credit keeps their seat and tells them. Nobody waits on
   * an expiry, and crediting first meant reversing the credit whenever the room
   * refused, under a reference the next attempt would repeat.
   */
  private async releaseExpiredSeat(state: RoomState, playerId: string): Promise<boolean> {
    const view = state.room.viewFor(playerId)
    const seat = view.seats.find((item) => item.playerId === playerId)
    if (seat !== undefined && !seat.disconnected) return true
    if (view.phase === 'seeding') return false
    // Their turn is still on its clock; the deadline settles it, then retry.
    if (state.room.heldTurnFor(playerId)) return false
    const result = state.room.submit({ kind: 'expireReconnect', playerId })
    if (!result.ok) {
      // Without a seat nothing is at stake: the player is already gone, or back.
      if (seat === undefined) {
        this.forgetShadowActor(state.room.id, playerId)
        return true
      }
      const rejected = result.events.find((event) => event.kind === 'rejected')
      this.onError(
        'releaseExpiredSeat: the room kept an expired seat',
        new Error(rejected?.kind === 'rejected' ? rejected.message : 'rejected'),
      )
      return false
    }
    this.forgetShadowActor(state.room.id, playerId)
    this.broadcast(state, null, result.events)
    if (seat !== undefined && seat.stack > 0) {
      const ref = this.seatingRef(state, playerId)
      await this.payOut(state.seatings.get(playerId), {
        playerId,
        delta: seat.stack,
        reason: 'table_reconnect_expiry_cash_out',
        ref: `${ref}:expiry`,
      })
    }
    this.closeSeatingIfGone(state, playerId)
    return true
  }

  private forgetShadowActor(roomId: string, playerId: string): void {
    try {
      this.actionShadow?.forgetActor(roomId, playerId)
    } catch (error) {
      this.onError('action shadow forget failed', error)
    }
  }

  /**
   * Return a stack to the bankroll that bought it, closing its seating with
   * it, retrying until the ledger takes it. The reference names one seating,
   * so a retry after a lost reply cannot pay twice.
   */
  private payOut(seating: Seating | undefined, entry: LedgerEntry): Promise<number | null> {
    const key = `${entry.playerId}
${entry.ref}`
    this.pendingPayouts.set(key, { seating, entry })
    return this.tryPayOut(key, 0)
  }

  /**
   * One attempt at a payout still owed, scheduling the next on a failure. The
   * balance after it, or null while it is still owed. One that runs out of
   * attempts stays owed: a graceful shutdown tries it again, and its seating,
   * still open, is what the next server's crash refund pays back otherwise.
   */
  private async tryPayOut(key: string, attempt: number): Promise<number | null> {
    const pending = this.pendingPayouts.get(key)
    if (pending === undefined) return null
    try {
      const balance = await this.applyToSeating('close', pending.seating, pending.entry)
      if (this.pendingPayouts.get(key) === pending) this.pendingPayouts.delete(key)
      return balance
    } catch (error) {
      this.onError(`payOut: could not return ${pending.entry.delta} chips`, error)
      if (attempt + 1 < PAY_OUT_ATTEMPTS) {
        setTimeout(() => void this.tryPayOut(key, attempt + 1), retryDelay(attempt))
      }
      return null
    }
  }

  /** Whether a payout for this seating is still owed, which keeps it open in the book. */
  private owesPayout(seating: Seating): boolean {
    const key = seatingKey(seating)
    for (const pending of this.pendingPayouts.values()) {
      if (pending.seating !== undefined && seatingKey(pending.seating) === key) return true
    }
    return false
  }

  /** Debit a buy-in or rebuy, with its seating when the book keeps one, saying whether it was new. */
  private async debitSeat(seating: Seating | undefined, entry: LedgerEntry): Promise<SeatDebit> {
    const store = this.seatingStore
    const written =
      store !== undefined && seating !== undefined && seating.buyIn > 0 ? { ...seating } : undefined
    if (this.ledger.debitSeat !== undefined) return this.ledger.debitSeat(entry, written)
    // A ledger that cannot say whether an entry is new: development and tests.
    return { balance: await this.applyToSeating('open', seating, entry), replay: false }
  }

  /**
   * Apply a ledger entry for a seat together with what it does to the seat's
   * seating: open it (a buy-in, a rebuy, a refused stand's credit taken back)
   * or close it (a stack paid back, a refused buy-in refunded). With seatings
   * kept, both land in one transaction, so a crash cannot fall between the
   * chips and the book. A seating that cost nothing known is not in the book,
   * and its entry goes to the ledger alone.
   */
  private applyToSeating(
    kind: 'open' | 'close',
    seating: Seating | undefined,
    entry: LedgerEntry,
  ): Promise<number> {
    const store = this.seatingStore
    if (store === undefined || seating === undefined || seating.buyIn <= 0) {
      return this.ledger.apply(entry)
    }
    const written = { ...seating }
    return kind === 'open' ? store.openWith(entry, written) : store.closeWith(entry, written)
  }

  /**
   * The ledger name of a player's current seating. Every person sits through a
   * buy-in, which records one; a seat that somehow was not recorded gets one
   * minted and kept, so settling it twice still settles once. A minted seating
   * cost nothing that is known, so it is never written in the seating book.
   */
  private seatingRef(state: RoomState, playerId: string): string {
    const recorded = state.seatings.get(playerId)
    if (recorded !== undefined) return recorded.ref
    const minted = `${state.room.id}:seat-${randomUUID()}`
    state.seatings.set(playerId, {
      playerId,
      ref: minted,
      buyIn: 0,
      openedAtMs: state.room.config.nowMs(),
    })
    return minted
  }

  /** Write a player's seating down as over, once the room no longer seats them. */
  private closeSeatingIfGone(state: RoomState, playerId: string): void {
    const seating = state.seatings.get(playerId)
    if (seating === undefined || seating.buyIn <= 0) return
    if (this.seatHeld(state, playerId)) return
    // Its stack is still owed; the payout closes it when the ledger takes it.
    if (this.owesPayout(seating)) return
    this.recordSeatingClosed(seating)
  }

  /**
   * Write a seating's end in the seating book, retrying until the book takes
   * it: a seat that ended with nothing to pay, or, harmlessly again, one whose
   * payment closed it already. Nothing waits on the answer: a seat is given up
   * whether or not the book is reachable, and what a missing line costs is at
   * most a refund after a crash.
   */
  private recordSeatingClosed(seating: Seating): void {
    const store = this.seatingStore
    if (store === undefined || seating.buyIn <= 0) return
    const written = { ...seating }
    const key = seatingKey(written)
    this.unconfirmedCloses.set(key, written)
    void (async () => {
      for (let attempt = 0; attempt < PAY_OUT_ATTEMPTS; attempt += 1) {
        try {
          await store.close(written)
          if (this.unconfirmedCloses.get(key) === written) this.unconfirmedCloses.delete(key)
          return
        } catch (error) {
          this.onError(`seating book: could not close ${written.ref}`, error)
          if (attempt + 1 >= PAY_OUT_ATTEMPTS) return
          await new Promise<void>((resolve) => setTimeout(resolve, retryDelay(attempt)).unref())
        }
      }
    })()
  }

  /** Close a seating in the book once, now, for a server that is about to stop. */
  private async closeSeatingNow(seating: Seating): Promise<void> {
    const store = this.seatingStore
    if (store === undefined || seating.buyIn <= 0) return
    try {
      await store.close(seating)
      this.unconfirmedCloses.delete(seatingKey(seating))
    } catch (error) {
      this.onError(`seating book: could not close ${seating.ref}`, error)
    }
  }

  private scheduleSeedFinalization(state: RoomState): void {
    this.clearSeedFinalization(state)
    state.seedTimer = setTimeout(() => {
      void this.enqueue(state, async () => {
        const result = state.room.submit({ kind: 'finalizeSeeds' })
        if (result.ok) this.broadcast(state, null, result.events)
        state.seedTimer = null
      })
    }, state.room.config.seedCollectionMs)
  }

  private scheduleTurnTimeout(state: RoomState): void {
    this.clearTurnTimeout(state)
    const deadline = state.room.viewFor('').turnDeadlineMs
    if (deadline === null) return
    state.turnTimer = setTimeout(
      () => {
        void this.enqueue(state, async () => {
          state.turnTimer = null
          const result = state.room.submit({ kind: 'timeoutTurn' })
          if (result.ok) {
            this.broadcast(state, null, result.events)
          } else {
            this.scheduleTurnTimeout(state)
          }
        })
      },
      Math.max(0, deadline - state.room.config.nowMs()),
    )
  }

  /**
   * Fill empty seats so a person can play without finding eight friends.
   *
   * Bots are seated straight into the room rather than through the command
   * path, because that path debits the chip ledger and a bot has no bankroll.
   * They keep the cast the room seed chose, so leaving and coming back finds
   * the same opponents rather than a new table of strangers.
   */
  private seatBots(state: RoomState, most = state.botSeats): void {
    const target = state.room.config.open ? Math.min(most, this.botRoom(state)) : most
    if (target <= 0) return
    const view = state.room.viewFor('')
    const wanted = botsWanted(view, target)
    if (wanted <= 0) return
    const seats = emptySeatsIn(view, state.botSeatOrder ?? undefined)
    const taken = new Set(state.botCast.keys())
    const traffic = this.comesAndGoes(state)
    const opening = state.botCast.size === 0
    // Where people come and go, whoever has just left is not the next one in.
    const cast = botsForTable(
      state.room.id,
      target + taken.size + state.botGone.length,
      state.botPreset,
    ).filter((personality) => {
      const id = botPlayerId(personality.id)
      return !taken.has(id) && !state.botGone.includes(id)
    })
    const buyIn = state.room.config.stake.defaultBuyIn
    for (let index = 0; index < wanted; index += 1) {
      const personality = cast[index]
      const seat = seats[index]
      if (personality === undefined || seat === undefined) break
      const playerId = botPlayerId(personality.id)
      state.room.submit({ kind: 'join', playerId, name: personality.name })
      const result = state.room.submit({ kind: 'sit', playerId, seat, buyIn })
      if (!result.ok) continue
      state.botCast.set(playerId, personality)
      if (traffic) state.botVisits.set(playerId, visitFor(this.botRng, opening))
    }
  }

  private comesAndGoes(state: RoomState): boolean {
    return this.botTraffic && state.botSeatOrder !== null && state.botPreset !== 'midas'
  }

  /** After a hand, once the pot has been pushed: whoever has had enough gets up. */
  private letSomebodyShow(state: RoomState, events: readonly RoomEvent[], delay: number): void {
    if (!this.comesAndGoes(state)) return
    const shows = whoShows(events, isBotPlayer, this.botRng)
    if (shows === null) return
    state.showingTimer = setTimeout(
      () => {
        state.showingTimer = null
        void this.enqueue(state, async () => {
          const result = state.room.submit({ kind: 'showCards', ...shows })
          if (result.ok && result.events.length > 0) this.broadcast(state, null, result.events)
        })
      },
      Math.max(900, delay - SHOWS_MS),
    )
  }

  /** At an open table, the house's players past their share get up, so a person can sit. */
  private makeRoom(state: RoomState): string[] {
    if (!state.room.config.open) return []
    const over = state.botCast.size - this.botRoom(state)
    if (over <= 0) return []
    const regular = botPlayerId(championPersonality().id)
    return [...state.botCast.keys()].filter((id) => id !== regular).slice(-over)
  }

  private letSomebodyGo(state: RoomState, inMs: number): void {
    const making = this.makeRoom(state)
    if (making.length > 0) {
      this.standBotsUp(state, making, inMs)
      return
    }
    if (!this.comesAndGoes(state) || state.botVisits.size === 0) return
    const { seats } = state.room.viewFor('')
    const spent = seats.filter((seat) => seat.allIn || seat.stack === 0)
    const allIn = new Set(spent.flatMap((seat) => seat.playerId ?? []))
    const regular = botPlayerId(championPersonality().id)
    const playerId = whoLeaves(state.botVisits, regular, allIn, this.botRng)
    if (playerId === null) return
    this.standBotsUp(state, [playerId], inMs)
  }

  private standBotsUp(state: RoomState, playerIds: readonly string[], inMs: number): void {
    state.trafficTimer = setTimeout(() => {
      void this.enqueue(state, async () => {
        state.trafficTimer = null
        const events: RoomEvent[] = []
        for (const playerId of playerIds) {
          const result = state.room.submit({ kind: 'leave', playerId })
          if (!result.ok) continue
          events.push(...result.events)
          state.botCast.delete(playerId)
          state.botVisits.delete(playerId)
          state.botGone = [...state.botGone, playerId].slice(-3)
        }
        if (events.length > 0) this.broadcast(state, null, events)
      })
    }, inMs)
  }

  /**
   * Somebody who has let turn after turn run out at an open table gives up their
   * chair between hands. At a table of friends that is between friends.
   */
  private noticeIdlers(state: RoomState, events: readonly RoomEvent[]): void {
    if (!state.room.config.open) return
    for (const event of events) {
      if (event.kind === 'acted') state.missedTurns.delete(event.playerId)
      else if (event.kind === 'timedOut') {
        state.missedTurns.set(event.playerId, (state.missedTurns.get(event.playerId) ?? 0) + 1)
      }
    }
    if (!events.some((event) => event.kind === 'between')) return
    for (const [playerId, missed] of state.missedTurns) {
      if (missed < TURNS_MISSED) continue
      state.missedTurns.delete(playerId)
      void this.enqueue(state, () => this.standIdlerUp(state, playerId))
    }
  }

  private async standIdlerUp(state: RoomState, playerId: string): Promise<void> {
    const seat = state.room.viewFor(playerId).seats.find((item) => item.playerId === playerId)
    if (seat === undefined) return
    const ref = this.seatingRef(state, playerId)
    const seating = state.seatings.get(playerId)
    const result = state.room.submit({
      kind: 'kick',
      byPlayerId: state.room.config.hostPlayerId,
      targetPlayerId: playerId,
      reason: 'idle',
    })
    if (!result.ok || this.seatHeld(state, playerId)) return
    this.forgetShadowActor(state.room.id, playerId)
    this.broadcast(state, null, result.events)
    for (const connection of state.connections) {
      if (connection.player?.playerId !== playerId) continue
      state.connections.delete(connection)
      connection.roomId = null
    }
    if (seat.stack > 0) {
      const balance = await this.payOut(seating, {
        playerId,
        delta: seat.stack,
        reason: 'table_idle_cash_out',
        ref: `${ref}:idle`,
      })
      const connection = this.activePlayers.get(playerId)
      if (balance !== null && connection !== undefined) connection.balance = balance
    }
    this.closeSeatingIfGone(state, playerId)
  }

  /**
   * Act for a bot whose turn it is, after a pause.
   *
   * An instant answer is the clearest tell that a table is not real. The bot
   * decides when its turn begins, so the pause can fit the decision - a snap fold
   * is quick, calling a big bet is not - and it looks at its cards somewhere in
   * that pause when a player would. The pause always lands well inside the turn
   * budget, so a bot can never be the reason a hand times out.
   */
  private scheduleBotTurn(state: RoomState): void {
    const view = state.room.viewFor('')
    const actor = view.currentActor?.playerId
    const key =
      actor === undefined ? null : `${view.handNumber}:${view.street}:${actor}:${view.currentBet}`
    if (key !== null && key === state.botTurnKey && state.botTimer !== null) return
    this.clearBotTurn(state)
    if (actor === undefined || !isBotPlayer(actor)) return
    const personality = state.botCast.get(actor)
    if (personality === undefined) return

    const rng = this.botRng
    const decisionKey = `${view.handNumber}:${view.street}:${actor}:${view.currentBet}`
    const seen = state.room.viewFor(actor)
    const tilt = this.botTilt({ roomId: state.room.id, playerId: actor, personality })
    const plainOptions = {
      tilt,
      roomId: state.room.id,
      decisionKey,
      publicActions: state.room.currentActions(),
      opponentSummaries: this.opponentSummariesFor(state, actor),
      opponentStats: this.opponentStatsFor(state, actor),
    }
    const actionOptions = {
      ...(this.botPolicy === undefined ? {} : { policy: this.botPolicy }),
      ...(this.botTrace === undefined ? {} : { trace: this.botTrace }),
      ...plainOptions,
    }
    const plunging =
      state.botVisits.get(actor)?.plunger === true && seen.legal?.allIn.enabled === true
    const decided: TurnAction | null = plunging
      ? { kind: 'allIn' }
      : actionFor(seen, actor, personality, rng, actionOptions)
    if (decided === null) return
    // A decision the thinker takes is worked out off this thread while the bot
    // appears to think; the quick decision stands in if it is not back in time.
    let slow: TurnAction | null | undefined = null
    const thinker =
      state.botPreset === 'midas' &&
      actor === 'bot:midas' &&
      personality.id === 'midas' &&
      seen.seats.length === 2
        ? this.midas?.thinker
        : this.botRiverThinker
    if (!plunging && thinker?.wants(seen, actor, personality) === true) {
      slow = undefined
      // Midas's own budget (up to MAX_LIVE_SAFE_BUDGET_MS) replaces the general cap at its table.
      const cap =
        thinker === this.midas?.thinker && this.midas !== undefined
          ? this.midas.budgetMs
          : RIVER_THINK_CAP_MS
      const deadline = Math.min(cap, this.remainingTurnMs(state) * 0.7)
      thinker
        .think(
          {
            view: seen,
            playerId: actor,
            personality,
            seed: Math.floor(rng() * 2 ** 32),
            options: plainOptions,
          },
          deadline,
        )
        .then(
          (action) => {
            slow = action
          },
          () => {
            slow = null
          },
        )
    }
    const situation = situationFor(seen, actor, decided, !state.botLooked.has(actor))
    // A bot starts to think once the cards dealt with its turn have landed.
    const settle = Math.max(0, (state.room.dealSettlesAt() ?? 0) - state.room.config.nowMs())
    const think = Math.max(
      120,
      Math.min(
        thinkingMs(personality, situation, rng),
        (this.remainingTurnMs(state) - settle) * 0.6,
      ),
    )
    const delay = settle + think
    const lookAt = peekDuringThinkMs(situation, think, rng)
    if (lookAt !== null) this.schedulePeek(state, actor, settle + lookAt)
    state.botTurnKey = key
    const play = (): void => {
      // Still thinking: look again shortly. The thinker gives up at its deadline.
      if (slow === undefined) {
        state.botTimer = setTimeout(play, THINK_POLL_MS)
        return
      }
      void this.enqueue(state, async () => {
        state.botTimer = null
        state.botTurnKey = null
        const current = state.room.viewFor(actor)
        // If the table moved on during the think, decide again from what is there now.
        const unchanged =
          current.currentActor?.playerId === actor &&
          current.handNumber === seen.handNumber &&
          current.street === seen.street &&
          current.currentBet === seen.currentBet
        const action = unchanged
          ? (slow ?? decided)
          : actionFor(current, actor, personality, rng, {
              ...actionOptions,
              decisionKey: `${current.handNumber}:${current.street}:${actor}:${current.currentBet}`,
              publicActions: state.room.currentActions(),
              opponentSummaries: this.opponentSummariesFor(state, actor),
            })
        if (action === null) return
        const result = state.room.submit({ kind: 'act', playerId: actor, action })
        if (result.ok) this.broadcast(state, null, result.events)
      })
    }
    state.botTimer = setTimeout(play, delay)
  }

  /**
   * The bots' first look at a new hand.
   *
   * Most look soon after the deal, each on its own beat; the rest leave their
   * cards on the felt until the action reaches them, and look then. Every
   * client used to lift every seat's cards itself on the deal, all within a
   * second and a half of each other.
   */
  private scheduleDealPeeks(state: RoomState, events: RoomEvent[]): void {
    if (!events.some((event) => event.kind === 'handStarted')) return
    for (const timer of state.peekTimers.values()) clearTimeout(timer)
    state.peekTimers.clear()
    state.botLooked.clear()
    for (const seat of state.room.viewFor('').seats) {
      if (seat.playerId === null || !isBotPlayer(seat.playerId) || !seat.hasHole) continue
      const after = peekAfterDealMs(this.botRng)
      if (after !== null) this.schedulePeek(state, seat.playerId, after)
    }
  }

  /** One pending look per bot: a later one replaces an earlier one still waiting. */
  private schedulePeek(state: RoomState, playerId: string, afterMs: number): void {
    const pending = state.peekTimers.get(playerId)
    if (pending !== undefined) clearTimeout(pending)
    const timer = setTimeout(() => {
      state.peekTimers.delete(playerId)
      state.botLooked.add(playerId)
      this.peek(state, playerId, null)
    }, afterMs)
    state.peekTimers.set(playerId, timer)
  }

  /**
   * A player looking at their cards, shown to the table.
   *
   * Everyone sees a player lift their cards in a real room, and it is
   * information. It rides the social wire because it is a gesture rather than a
   * move - it changes nothing about the hand - so it is allowed on your own turn,
   * when it matters most, and it does not spend the chat allowance. Pressing the
   * cards over and over is one look rather than a flood: the extra presses are
   * dropped quietly, because there is nothing for the client to say about them.
   */
  private peek(
    state: RoomState,
    playerId: string,
    requestId: string | null,
    holding?: boolean,
  ): void {
    const view = state.room.viewFor(playerId)
    const seat = view.seats.find((entry) => entry.playerId === playerId)
    const now = state.room.config.nowMs()
    // Letting go always gets through: a release swallowed by the throttle would leave the
    // table watching a player hold their cards up long after they put them down.
    if (holding === false) {
      if (seat === undefined) return
      this.broadcastSocial(state, requestId, { kind: 'peeked', playerId, sentAtMs: now, holding })
      return
    }
    if (view.phase !== 'hand' || seat === undefined || !seat.hasHole || seat.folded) return
    const last = state.lastPeekAtMs.get(playerId)
    if (last !== undefined && now - last < PEEK_INTERVAL_MS) return
    state.lastPeekAtMs.set(playerId, now)
    this.broadcastSocial(state, requestId, {
      kind: 'peeked',
      playerId,
      sentAtMs: now,
      ...(holding === undefined ? {} : { holding }),
    })
  }

  private remainingTurnMs(state: RoomState): number {
    const deadline = state.room.viewFor('').turnDeadlineMs
    if (deadline === null) return DEFAULT_BOT_THINK_CAP
    return Math.max(0, deadline - state.room.config.nowMs())
  }

  private clearBotTurn(state: RoomState): void {
    if (state.botTimer !== null) clearTimeout(state.botTimer)
    state.botTimer = null
    state.botTurnKey = null
  }

  private clearTurnTimeout(state: RoomState): void {
    if (state.turnTimer !== null) clearTimeout(state.turnTimer)
    state.turnTimer = null
  }

  private clearSeedFinalization(state: RoomState): void {
    if (state.seedTimer !== null) clearTimeout(state.seedTimer)
    state.seedTimer = null
  }

  private async enqueue(state: RoomState, task: () => Promise<void>): Promise<void> {
    // A table being settled for a shutdown takes nothing more: a turn timer or
    // a bot playing on after its chips were paid out could settle the hand a
    // second time.
    if (this.settling) return
    state.pendingTasks += 1
    state.lastActivityMs = Date.now()
    const next = state.queue.then(task, task)
    state.queue = next.catch(() => undefined)
    try {
      await next
    } finally {
      state.pendingTasks -= 1
      state.lastActivityMs = Date.now()
    }
  }

  private broadcast(
    state: RoomState,
    requestId: string | null,
    events: RoomEvent[],
    requester?: ConnectionState,
  ): void {
    // Covers stand, leave, kick, reconnect expiry and an all-in leaver's settlement.
    this.releaseEmptyMidasTable(state)
    for (const event of events) {
      if (event.kind !== 'handRecorded') continue
      if (this.botPolicy !== undefined) {
        try {
          releasePolicyHand(this.botPolicy, state.room.id, event.record.handNumber)
        } catch (error) {
          this.onError('bot policy hand release failed', error)
        }
      }
      try {
        const thinker = state.botPreset === 'midas' ? this.midas?.thinker : this.botRiverThinker
        thinker?.releaseHand?.(state.room.id, event.record.handNumber)
      } catch (error) {
        this.onError('bot thinker hand release failed', error)
      }
    }
    this.recordOpponentMemories(state, events)
    this.recordPlayerHands(state, events)
    this.payLeaversAfterHand(state, events)
    this.noticeIdlers(state, events)
    for (const connection of state.connections) {
      this.snapshot(connection, state, connection === requester ? requestId : null, events)
    }
    this.scheduleTurnTimeout(state)
    // Before the turn: a new deal resets who has looked, and the first actor's
    // think needs to know whether it is also its first look.
    this.scheduleDealPeeks(state, events)
    this.scheduleBotTurn(state)
    this.interruptEmotes(state, events)
    this.broadcastAvatarVo(state, events)
    this.speakAboutIt(state, events)
    if (events.some((event) => event.kind === 'handStarted')) {
      this.clearSeedFinalization(state)
    } else if (events.some((event) => event.kind === 'seedCommitted')) {
      this.scheduleSeedFinalization(state)
    }
    this.keepDealing(state, events)
  }

  /**
   * Pay back a player who left while all in, now the hand they left has
   * settled and the room has stood them up with whatever it left them.
   *
   * Here rather than at the command that settled the hand, because any of them
   * can - somebody else's action, a timeout, a bot. The reference names the
   * seating, so the payment lands once however it is retried.
   */
  private payLeaversAfterHand(state: RoomState, events: readonly RoomEvent[]): void {
    for (const event of events) {
      if (event.kind !== 'leftAfterHand' || isBotPlayer(event.playerId)) continue
      this.forgetShadowActor(state.room.id, event.playerId)
      if (event.stack > 0) {
        const ref = this.seatingRef(state, event.playerId)
        void this.payOut(state.seatings.get(event.playerId), {
          playerId: event.playerId,
          delta: event.stack,
          reason: 'table_leave',
          ref: `${ref}:leave`,
        })
      }
      this.closeSeatingIfGone(state, event.playerId)
    }
  }

  /**
   * Each person's private record: one row per seated person per settled hand. Written after
   * the hand and never in its way; a failed write is tried once more, then reported.
   */
  private recordPlayerHands(state: RoomState, events: readonly RoomEvent[]): void {
    const store = this.playerHands
    if (store === undefined) return
    for (const event of events) {
      if (event.kind !== 'handRecorded') continue
      const table = state.room.viewFor('')
      const names = new Map(
        table.seats.flatMap((seat) =>
          seat.playerId === null ? [] : [[seat.playerId, seat.name ?? 'Player'] as const],
        ),
      )
      const shown = shownHoles(table)
      const rows = playerHandRows({
        roomId: state.room.id,
        record: event.record,
        playedAtMs: Date.now(),
        roomKind: state.room.config.open ? 'open' : state.botCast.size > 0 ? 'bots' : 'private',
        isBot: isBotPlayer,
        nameOf: (playerId) => names.get(playerId) ?? 'Player',
        ownHoleOf: (playerId) =>
          state.room.viewFor(playerId).seats.find((seat) => seat.playerId === playerId)?.hole ??
          null,
        shownOf: (playerId) => shown.get(playerId) ?? null,
      })
      void store
        .append(rows)
        .catch(() => store.append(rows))
        .catch((error: unknown) => this.onError('player hand record failed', error))
    }
  }

  private recordOpponentMemories(state: RoomState, events: readonly RoomEvent[]): void {
    for (const event of events) {
      if (event.kind !== 'handRecorded') continue
      const key = `${state.room.id}:${event.record.handNumber}:${event.record.commit}`
      if (state.observedHandKeys.has(key)) continue
      state.observedHandKeys.add(key)
      const observedAtMs = state.room.config.nowMs()
      const shown = shownHoles(state.room.viewFor(''))
      for (const [botId, personality] of state.botCast) {
        const memory = state.botMemories.get(botId) ?? new Map<string, OpponentModelStateV1>()
        state.botMemories.set(botId, memory)
        const stats = state.botStats.get(botId) ?? new Map<string, OpponentStatsStateV2>()
        state.botStats.set(botId, stats)
        for (const seat of event.record.seats) {
          if (isBotPlayer(seat.playerId)) continue
          const publicEvidence = publicEvidenceFromHand(
            event.record,
            seat.playerId,
            shown.get(seat.playerId) ?? null,
          )
          if (publicEvidence !== null) {
            stats.set(
              seat.playerId,
              updateOpponentStats(
                stats.get(seat.playerId) ?? null,
                publicEvidence,
                observedAtMs,
                DEFAULT_OPPONENT_STATS_TUNING,
              ),
            )
          }
          const evidence = opponentEvidenceFromHand(
            event.record,
            seat.playerId,
            DEFAULT_OPPONENT_MODEL_TUNING,
          )
          if (evidence === null) continue
          memory.set(
            seat.playerId,
            updateOpponentModel(
              memory.get(seat.playerId) ?? null,
              evidence,
              observedAtMs,
              DEFAULT_OPPONENT_MODEL_TUNING,
            ),
          )
          if (state.persistentPlayers.get(seat.playerId) === true) {
            this.persistOpponentObservation({
              botId: personality.id,
              playerId: seat.playerId,
              handKey: key,
              observedAtMs,
              evidence,
            })
          }
        }
      }
    }
  }

  private persistOpponentObservation(observation: BotOpponentObservation): void {
    const store = this.botOpponentStore
    if (store === undefined) return
    const prior = this.pendingOpponentWrites.get(observation.playerId) ?? Promise.resolve()
    const next = prior.then(async () => {
      for (let attempt = 0; attempt <= OPPONENT_WRITE_RETRY_MS.length; attempt += 1) {
        try {
          await store.append(observation)
          return
        } catch (error) {
          const delay = OPPONENT_WRITE_RETRY_MS[attempt]
          if (delay === undefined) {
            this.onError('bot opponent memory: save failed', error)
            return
          }
          await new Promise<void>((resolve) => setTimeout(resolve, delay))
        }
      }
    })
    this.pendingOpponentWrites.set(observation.playerId, next)
    void next.then(() => {
      if (this.pendingOpponentWrites.get(observation.playerId) === next) {
        this.pendingOpponentWrites.delete(observation.playerId)
      }
    })
  }

  private async loadBotMemories(state: RoomState): Promise<void> {
    const store = this.botOpponentStore
    if (store === undefined || state.botCast.size === 0) return
    const loads: Promise<void>[] = []
    for (const seat of state.room.viewFor('').seats) {
      const playerId = seat.playerId
      if (playerId === null || state.persistentPlayers.get(playerId) !== true) continue
      for (const [botId, personality] of state.botCast) {
        const pair = `${botId}:${playerId}`
        if (state.loadedOpponentPairs.has(pair)) continue
        if (state.botMemories.get(botId)?.has(playerId)) continue
        loads.push(
          (async () => {
            try {
              await this.pendingOpponentWrites.get(playerId)
              const model = await store.load(personality.id, playerId)
              if (model !== null) {
                const memory =
                  state.botMemories.get(botId) ?? new Map<string, OpponentModelStateV1>()
                memory.set(playerId, model)
                state.botMemories.set(botId, memory)
              }
              state.loadedOpponentPairs.add(pair)
            } catch (error) {
              this.onError('bot opponent memory: load failed', error)
            }
          })(),
        )
      }
    }
    await Promise.all(loads)
  }

  private opponentStatsFor(state: RoomState, botId: string): BotOpponentStatsV2[] {
    const stats = state.botStats.get(botId)
    if (stats === undefined) return []
    return [...stats].map(([playerId, entry]) => ({
      playerId,
      ...summariseOpponentStats(entry, DEFAULT_OPPONENT_STATS_TUNING),
    }))
  }

  private opponentSummariesFor(state: RoomState, botId: string): readonly BotOpponentSummaryV1[] {
    const memory = state.botMemories.get(botId)
    if (memory === undefined) return []
    return [...memory].map(([playerId, model]) => ({
      playerId,
      ...summariseOpponentModel(model, DEFAULT_OPPONENT_MODEL_TUNING),
    }))
  }

  /**
   * Deal the next hand.
   *
   * The room has always announced a countdown when a hand ends - a `between`
   * event carrying `countdownMs` - and nothing anywhere acted on it. So River
   * dealt exactly one hand and then sat there forever, showing a settled pot
   * and a table full of people who would never be dealt to again. The number
   * was published, displayed, and obeyed by nobody.
   *
   * It lives in broadcast because a hand can end down several paths - the last
   * player acting, a turn timing out, everyone folding to one - and all of them
   * arrive here. Scheduling it at the command site would have covered the first
   * and missed the rest.
   *
   * A refusal is not retried: if the table has emptied to one player, the room
   * says no and the next hand starts when somebody sits down and asks for it.
   */
  private keepDealing(state: RoomState, events: RoomEvent[]): void {
    if (events.some((event) => event.kind === 'handStarted')) {
      this.clearNextHand(state)
      return
    }
    const between = events.find((event) => event.kind === 'between')
    if (between === undefined) return
    this.clearNextHand(state)
    // The room says how long this gap is: longer after a showdown, which takes its time.
    const delay = between.countdownMs
    // After the last card has been read and the pot pushed, not while the table still waits to see it.
    this.letSomebodyGo(state, Math.max(delay * 0.55, delay - GETS_UP_MS))
    this.letSomebodyShow(state, events, delay)
    state.nextHandTimer = setTimeout(() => {
      void this.enqueue(state, async () => {
        state.nextHandTimer = null
        this.seatBots(
          state,
          this.comesAndGoes(state)
            ? chairsFilled(state.botSeats, state.botCast.size, this.botRng)
            : state.botSeats,
        )
        await this.loadBotMemories(state)
        const result = state.room.submit({ kind: 'startHand' })
        if (result.ok) this.broadcast(state, null, result.events)
      })
    }, delay)
  }

  private clearNextHand(state: RoomState): void {
    if (state.showingTimer !== null) clearTimeout(state.showingTimer)
    state.showingTimer = null
    if (state.trafficTimer !== null) clearTimeout(state.trafficTimer)
    state.trafficTimer = null
    if (state.nextHandTimer === null) return
    clearTimeout(state.nextHandTimer)
    state.nextHandTimer = null
  }

  private interruptEmotes(state: RoomState, events: RoomEvent[]): void {
    if (
      !events.some(
        (event) =>
          event.kind === 'handStarted' ||
          event.kind === 'blinds' ||
          event.kind === 'street' ||
          event.kind === 'acted' ||
          event.kind === 'timedOut' ||
          event.kind === 'awayPlayed' ||
          event.kind === 'uncontested' ||
          event.kind === 'showdown',
      )
    ) {
      return
    }
    for (const playerId of state.activeEmotes) {
      this.broadcastSocial(state, null, { kind: 'emoteInterrupted', playerId })
    }
    state.activeEmotes.clear()
  }

  private consumeSocialAction(state: RoomState, playerId: string): boolean {
    const now = state.room.config.nowMs()
    const { maxActions, windowMs } = state.room.config.socialRateLimit
    const recent = (state.socialActions.get(playerId) ?? []).filter((at) => at > now - windowMs)
    if (recent.length >= maxActions) {
      state.socialActions.set(playerId, recent)
      return false
    }
    recent.push(now)
    state.socialActions.set(playerId, recent)
    return true
  }

  private broadcastSocial(state: RoomState, requestId: string | null, event: SocialEvent): void {
    if (event.kind === 'chat') state.talk.heard(event.playerId, event.text, event.sentAtMs)
    for (const connection of state.connections) {
      if (connection.roomId === null) continue
      this.send(connection, {
        kind: 'social',
        roomId: connection.roomId,
        requestId: connection === this.activePlayers.get(event.playerId) ? requestId : null,
        event,
      })
    }
  }

  /**
   * What the table says about what just happened.
   *
   * Three finished modules sat behind this with nothing calling them: 480
   * written lines, a per-personality chatter model that decides whether someone
   * speaks at all, and a table scheduler that stops nine bots answering the
   * same event on the same frame. The bots have never said a word.
   *
   * Lines go out on the existing chat wire rather than a new one. It is already
   * rate limited, already refused during a player's own decision window, and
   * already rendered in a panel - a second path would have been a second set of
   * those rules to keep in step.
   */
  private speakAboutIt(state: RoomState, events: RoomEvent[]): void {
    // A new hand cancels anything still queued from the last one. A bad-beat
    // line landing three seconds into the next deal reads as a bot talking to
    // itself about a hand nobody is still playing.
    if (events.some((event) => event.kind === 'handStarted')) {
      for (const timer of state.speechTimers) clearTimeout(timer)
      state.speechTimers.clear()
    }
    if (state.botCast.size === 0) return
    const now = state.room.config.nowMs()
    const view = state.room.viewFor('')
    const seatOf = new Map<string, number>()
    for (const seat of view.seats) {
      if (seat.playerId !== null) seatOf.set(seat.playerId, seat.seat)
    }

    const candidates: SpeechCandidate[] = []
    for (const event of events) {
      for (const [playerId, personality] of state.botCast) {
        const seat = seatOf.get(playerId)
        if (seat === undefined) continue
        const voice = voiceEventFor(event, playerId)
        if (voice === null) continue
        candidates.push({
          seat,
          personalityId: personality.id,
          chatter: personality.chatter,
          event: voice,
          priority: VOICE_PRIORITY[voice] ?? 0,
        })
      }
    }
    if (candidates.length === 0) return

    const seatToPlayer = new Map<number, string>()
    for (const [playerId, seat] of seatOf) seatToPlayer.set(seat, playerId)

    for (const slot of scheduleTableSpeech(candidates, state.lastSpokeAtMs, now)) {
      const playerId = seatToPlayer.get(slot.seat)
      if (playerId === undefined) continue
      const personality = state.botCast.get(playerId)
      if (personality === undefined) continue
      const line = nextUtterance(
        VOICE_PACK,
        personality,
        slot.event,
        state.lastSpokeAtMs.get(slot.seat) ?? null,
        now,
        this.botRng(),
      )
      // A silent character often has nothing to say, and that is the model
      // working rather than a failure to find a line.
      if (line === null || line.text.trim().length === 0) continue
      state.lastSpokeAtMs.set(slot.seat, now + slot.delayMs)
      const timer = setTimeout(() => {
        state.speechTimers.delete(timer)
        this.broadcastSocial(state, null, {
          kind: 'chat',
          playerId,
          text: line.text,
          sentAtMs: state.room.config.nowMs(),
        })
      }, slot.delayMs)
      state.speechTimers.add(timer)
    }
  }

  private broadcastAvatarVo(state: RoomState, events: RoomEvent[]): void {
    const sentAtMs = state.room.config.nowMs()
    for (const event of events) {
      if (event.kind === 'acted' && event.action.kind === 'allIn') {
        this.broadcastSocial(state, null, {
          kind: 'avatarVo',
          playerId: event.playerId,
          trigger: 'allIn',
          sentAtMs,
        })
      }
      if (event.kind === 'uncontested') {
        this.broadcastSocial(state, null, {
          kind: 'avatarVo',
          playerId: event.playerId,
          trigger: 'win',
          sentAtMs,
        })
      }
      if (event.kind === 'showdown') {
        const winnerIds = new Set(event.awards.map((award) => award.playerId))
        for (const seat of state.room.viewFor('').seats) {
          if (seat.playerId === null || seat.folded) continue
          this.broadcastSocial(state, null, {
            kind: 'avatarVo',
            playerId: seat.playerId,
            trigger: winnerIds.has(seat.playerId) ? 'win' : 'loss',
            sentAtMs,
          })
        }
      }
    }
  }

  private snapshot(
    connection: ConnectionState,
    state: RoomState,
    requestId: string | null,
    events: RoomEvent[],
  ): void {
    const player = connection.player
    if (player === null || connection.roomId === null) return
    this.send(connection, {
      kind: 'snapshot',
      roomId: connection.roomId,
      requestId,
      view: state.room.viewFor(player.playerId),
      balance: connection.balance,
      ownedItems: connection.ownedItems.map((entry) => ({ ...entry })),
      ownedCosmetics: connection.ownedCosmetics.map((entry) => ({ ...entry })),
      botSeats: state.botSeats,
      botPreset: state.botPreset,
      rabbit: state.room.rabbitFor(player.playerId),
      events,
    })
  }

  private error(
    connection: ConnectionState,
    requestId: string | null,
    code: string,
    message: string,
  ): void {
    this.send(connection, { kind: 'error', requestId, code, message })
  }

  private send(connection: ConnectionState, message: ServerMessage): void {
    connection.peer.send(JSON.stringify(message))
  }
}
