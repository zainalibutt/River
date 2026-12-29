import { randomBytes } from 'node:crypto'
import type {
  Card,
  HandAction,
  HandRecord,
  LegalActions,
  SidePot,
  Street,
  TurnAction,
} from '@river/engine'
import {
  BettingError,
  BettingHand,
  type Challenge,
  challengeProgressFor,
  compareRanks,
  computeRep,
  DEFAULT_STAKE,
  dailySet,
  earningRatePercent,
  evaluateBest,
  holeDealMs,
  levelTable,
  type MetricTally,
  makeDeck,
  runoutMs,
  SEATS_PER_SHAPE,
  type StakeConfig,
  showdownOrder,
  showdownPresentationMs,
  showdownReveals,
  streetDealMs,
} from '@river/engine'
import { isBotPlayer } from './bot-service.js'
import {
  derivedFallbackSeed,
  type FairnessClientSeed,
  type FallbackSeed,
  fairDeck,
  fairnessCommit,
  fallbackSeedsCommit,
  freshFairnessSeed,
  isFairnessSeed,
} from './fairness.js'
import { HandRecorder } from './hand-recorder.js'
import type {
  AwayPolicy,
  KickReason,
  RabbitOffer,
  RoomCommand,
  RoomConfig,
  RoomEvent,
  RoomHandle,
  RoomResult,
  RoomSeatView,
  RoomView,
  ShownCards,
  TurnTimerPreset,
} from './protocol.js'

const STREET_ORDER: Street[] = ['preflop', 'flop', 'turn', 'river']
const DEFAULT_MAX_SEATS = SEATS_PER_SHAPE.full
const DEFAULT_TURN_BUDGETS_MS: Record<Street, number> = {
  preflop: 15_000,
  flop: 20_000,
  turn: 20_000,
  river: 25_000,
}
const DEFAULT_SOCIAL_RATE_LIMIT = { maxActions: 6, windowMs: 10_000 }

export const KNOWN_STAKES: readonly StakeConfig[] = [DEFAULT_STAKE]

export const TURN_TIMER_PRESETS: Readonly<Record<TurnTimerPreset, Record<Street, number>>> = {
  standard: DEFAULT_TURN_BUDGETS_MS,
}

export function isKnownStakeId(value: unknown): value is string {
  return typeof value === 'string' && KNOWN_STAKES.some((stake) => stake.id === value)
}

export function stakeForId(stakeId: string): StakeConfig {
  const stake = KNOWN_STAKES.find((candidate) => candidate.id === stakeId)
  if (stake === undefined) throw new Error(`unknown stake ${stakeId}`)
  return stake
}

export function isTurnTimerPreset(value: unknown): value is TurnTimerPreset {
  return typeof value === 'string' && value in TURN_TIMER_PRESETS
}

export function turnBudgetsForPreset(preset: TurnTimerPreset): Record<Street, number> {
  return TURN_TIMER_PRESETS[preset]
}

interface PlayerState {
  name: string
  seat: number | null
  disconnected: boolean
  /** When the player last disconnected, or null while connected. */
  disconnectedAtMs?: number | null
}

/**
 * Level for a REP total.
 *
 * Deliberately not `progressFor` from the barrel: challenges.ts and
 * rep-progression.ts both export a `progressFor`, so `export *` resolves to
 * whichever loads last. The server only needs the level number.
 */
function levelAt(totalRep: number): number {
  let level = 1
  for (const entry of levelTable()) {
    if (totalRep >= entry.repRequired) level = entry.level
  }
  return level
}

interface SeatState {
  playerId: string | null
  stack: number
  hole: Card[]
  busted: boolean
  /** Reputation, not chips. Never spendable, never through the ledger. */
  totalRep: number
  /** REP rates from equipped table items. Server-supplied, never client-sent. */
  repModifiers: number[]
  /** Challenge metrics for the current UTC day, reset when the day turns. */
  tally: MetricTally
  tallyDay: string
}

class DrawPile {
  private cursor = 0
  constructor(readonly cards: Card[]) {}
  next(): Card {
    const card = this.cards[this.cursor]
    this.cursor++
    if (card === undefined) {
      throw new Error('deck exhausted')
    }
    return card
  }
}

function emptyLegal(): LegalActions {
  return {
    fold: { enabled: false, amount: 0 },
    check: { enabled: false, amount: 0 },
    call: { enabled: false, amount: 0 },
    raiseTo: { enabled: false, min: 0 },
    allIn: { enabled: false, amount: 0 },
  }
}

export function defaultRoomConfig(overrides: Partial<RoomConfig> & { seed: string }): RoomConfig {
  const randomSource = overrides.randomBytes
  return {
    maxSeats: overrides.maxSeats ?? DEFAULT_MAX_SEATS,
    stake: overrides.stake ?? DEFAULT_STAKE,
    venueId: overrides.venueId ?? 'rooftop',
    seed: overrides.seed,
    countdownMs: overrides.countdownMs ?? 3000,
    nowMs: overrides.nowMs ?? Date.now,
    awayPolicy: overrides.awayPolicy ?? ('check-or-fold' satisfies AwayPolicy),
    inviteCode: overrides.inviteCode ?? newInviteCode(randomSource),
    hostPlayerId: overrides.hostPlayerId ?? '',
    open: overrides.open ?? false,
    reconnectGraceMs: overrides.reconnectGraceMs ?? 30_000,
    reloadHoldMs: overrides.reloadHoldMs ?? 10_000,
    seedCollectionMs: overrides.seedCollectionMs ?? 1_500,
    randomBytes: randomSource ?? randomBytes,
    turnBudgetsMs: overrides.turnBudgetsMs ?? DEFAULT_TURN_BUDGETS_MS,
    turnTimerPreset: overrides.turnTimerPreset ?? 'standard',
    socialRateLimit: overrides.socialRateLimit ?? DEFAULT_SOCIAL_RATE_LIMIT,
  }
}

const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function newInviteCode(source?: (size: number) => Uint8Array): string {
  const bytes = source === undefined ? randomBytes(6) : source(6)
  if (bytes.length < 6) throw new Error('invite random source must return at least 6 bytes')
  return Array.from(bytes.slice(0, 6), (byte) => INVITE_ALPHABET[byte & 31] ?? 'R').join('')
}

function sameInvite(received: string | undefined, expected: string): boolean {
  return received?.trim().toUpperCase() === expected.toUpperCase()
}

/**
 * The side pots, with every chip in one that somebody can win.
 *
 * A player who leaves mid-hand folds, and what they bet stays in the pot -
 * including any part nobody else could match, which makes a pot nobody left in
 * the hand is eligible for. It goes in with the highest pot below it that
 * somebody can win, rather than to nobody.
 */
function winnablePots(pots: readonly SidePot[]): SidePot[] {
  const merged: SidePot[] = []
  for (const pot of pots) {
    const below = merged.at(-1)
    if (pot.eligibleIds.length === 0 && below !== undefined) {
      merged[merged.length - 1] = { ...below, amount: below.amount + pot.amount }
    } else {
      merged.push(pot)
    }
  }
  return merged
}

export class Room implements RoomHandle {
  readonly id: string
  readonly config: RoomConfig
  private readonly players = new Map<string, PlayerState>()
  private readonly seats: SeatState[]
  private readonly fixedDeck: Card[] | null
  private handNumber = 0
  private phase: 'open' | 'seeding' | 'hand' | 'between' = 'open'
  private dealerSeat = -1
  private betting: BettingHand | null = null
  private board: Card[] = []
  private lastStreet: Street = 'preflop'
  private pendingPlayerId: string | null = null
  private turnDeadlineMs: number | null = null
  private dealSettlesAtMs: number | null = null
  private betweenSince = 0
  /**
   * How long this gap between hands lasts: the countdown, plus the time a showdown takes to
   * tell. A flat three seconds cut every showdown off the moment it got interesting, and a
   * six-way one before it had started.
   */
  private betweenMs = 0
  private revealed = false
  private readonly revealedPlayerIds = new Set<string>()
  /** Players who show a losing hand at a showdown rather than throwing it away. */
  private readonly alwaysShow = new Set<string>()
  private drawPile: DrawPile | null = null
  /** The hands of the last deal that nobody was shown, for whoever would like to. */
  private unseen: {
    handNumber: number
    hands: Map<string, { seat: number; cards: Card[]; shown: boolean[] }>
  } | null = null
  /** The undealt board of a hand that ended early, until the next hand starts. */
  private rabbit: {
    handNumber: number
    cards: Card[]
    dealtIn: Set<string>
    shown: boolean
  } | null = null
  private currentCommit: string | null = null
  private pendingServerSeed: string | null = null
  private currentServerSeed: string | null = null
  private revealedSeed: string | null = null
  private pendingClientSeeds = new Map<string, string>()
  /** Each dealt seat's fallback seed, drawn and committed as the hand starts. */
  private pendingFallbacks = new Map<number, string>()
  private fallbackCommit: string | null = null
  private revealedFallbacks: FallbackSeed[] | null = null
  private settledClientSeeds: FairnessClientSeed[] | null = null
  private status: string | null = null
  private readonly recorder = new HandRecorder()
  /**
   * Players who left while all in. Their hand plays out with their seat in it,
   * away, and they are stood up when it settles.
   */
  private readonly leavingAfterHand = new Set<string>()
  /**
   * Players removed while all in: kicked, or gone past their reconnect grace.
   * Releasing the seat there and then threw their cards away with their share
   * of the pot still in it, so the hand plays out with them in it, as for a
   * leave, and only a reconnect cannot undo it.
   */
  private readonly removedAfterHand = new Set<string>()
  /**
   * The stack each player who left during this hand took with them, by seat, so
   * its record has them down what they bet rather than all they sat down with.
   */
  private readonly leftWith = new Map<number, number>()
  /** Players whose running turn was already extended for a dropped connection this hand. */
  private readonly returnAllowanceUsed = new Set<string>()
  /** Where the button was before the deal in progress, for a deal that is called off. */
  private dealerBeforeDeal = -1

  constructor(id: string, config: RoomConfig, fixedDeck?: Card[]) {
    if (config.maxSeats < 2 || config.maxSeats > DEFAULT_MAX_SEATS) {
      throw new Error(`maxSeats must be between 2 and ${DEFAULT_MAX_SEATS}`)
    }
    for (const street of STREET_ORDER) {
      const budget = config.turnBudgetsMs[street]
      if (!Number.isFinite(budget) || budget <= 0) {
        throw new Error(`turn budget for ${street} must be positive`)
      }
    }
    if (
      !Number.isSafeInteger(config.socialRateLimit.maxActions) ||
      config.socialRateLimit.maxActions <= 0 ||
      !Number.isFinite(config.socialRateLimit.windowMs) ||
      config.socialRateLimit.windowMs <= 0
    ) {
      throw new Error('social rate limit must be positive')
    }
    this.id = id
    this.config = config
    this.seats = Array.from({ length: config.maxSeats }, () => ({
      playerId: null,
      stack: 0,
      hole: [],
      busted: false,
      totalRep: 0,
      repModifiers: [],
      tally: {},
      tallyDay: '',
    }))
    this.fixedDeck = fixedDeck ?? null
  }

  /**
   * Settled hands, most recent first.
   *
   * A player who joins mid session has seen none of the `handRecorded` events,
   * so the table has to be able to hand over what it already knows.
   */
  recentHands(count?: number): readonly HandRecord[] {
    return count === undefined ? this.recorder.recent() : this.recorder.recent(count)
  }

  currentActions(): readonly HandAction[] | null {
    return this.recorder.currentActions()
  }

  viewFor(playerId: string): RoomView {
    const betting = this.betting
    const seats: RoomSeatView[] = this.seats.map((seat, index) => {
      const player = seat.playerId === null ? null : (this.players.get(seat.playerId) ?? null)
      const bettingPlayer =
        seat.playerId === null
          ? null
          : (betting?.players.find((p) => p.id === seat.playerId) ?? null)
      const visible =
        seat.playerId === playerId ||
        (seat.playerId !== null && this.revealedPlayerIds.has(seat.playerId))
          ? seat.hole.map((card) => ({ ...card }))
          : null
      return {
        seat: index,
        playerId: seat.playerId,
        name: player?.name ?? null,
        stack: seat.stack,
        betHand: bettingPlayer?.betThisHand ?? 0,
        betStreet: bettingPlayer?.betThisStreet ?? 0,
        folded: bettingPlayer?.folded ?? false,
        allIn: bettingPlayer?.allIn ?? false,
        hole: visible,
        hasHole: seat.hole.length > 0,
        sittingOut: this.phase !== 'hand' && this.handNumber > 0 && seat.stack <= 0,
        busted: seat.busted,
        disconnected: player?.disconnected ?? false,
        dealer: index === this.dealerSeat,
      }
    })
    let currentActor: { playerId: string; seat: number } | null = null
    if (this.phase === 'hand' && betting !== null && betting.toActId !== undefined) {
      const actorSeat = this.seatOfPlayer(betting.toActId)
      if (actorSeat !== -1) {
        currentActor = { playerId: betting.toActId, seat: actorSeat }
      }
    }
    return {
      venueId: this.config.venueId,
      tableSettings: {
        maxSeats: this.config.maxSeats,
        stakeId: this.config.stake.id,
        turnTimerPreset: this.config.turnTimerPreset,
      },
      handNumber: this.handNumber,
      phase: this.phase,
      street: this.lastStreet,
      board: this.board.map((card) => ({ ...card })),
      pot: betting === null ? 0 : betting.pot(),
      currentBet: betting === null ? 0 : betting.currentBet,
      countdownMs:
        this.phase === 'between'
          ? Math.max(0, this.betweenMs - (this.now() - this.betweenSince))
          : 0,
      seats,
      currentActor,
      legal: this.pendingPlayerId === playerId ? this.legalFor(playerId) : null,
      turnDeadlineMs: this.turnDeadlineMs,
      turnBudgetMs:
        this.phase === 'hand' && this.turnDeadlineMs !== null
          ? this.config.turnBudgetsMs[this.lastStreet]
          : null,
      commit: this.currentCommit,
      fallbackCommit: this.fallbackCommit,
      fallbackSeeds:
        this.revealedSeed === null || this.revealedFallbacks === null
          ? null
          : this.revealedFallbacks.map((entry) => ({ ...entry })),
      revealedSeed: this.revealedSeed,
      clientSeeds:
        this.revealedSeed === null || this.settledClientSeeds === null
          ? null
          : this.settledClientSeeds.map((seed) => ({ ...seed })),
      message: this.status ?? null,
      revealed: this.revealed,
      selfId: playerId,
      challenges: this.challengesFor(playerId),
      hostPlayerId: this.config.hostPlayerId,
      inviteCode: this.config.inviteCode,
      ...(this.config.open ? { open: true as const } : {}),
    }
  }

  totalChips(): number {
    const pending =
      this.betting === null ? 0 : this.betting.players.reduce((sum, p) => sum + p.betThisHand, 0)
    const seated = this.seats.reduce((sum, seat) => sum + seat.stack, 0)
    return seated + pending
  }

  submit(command: RoomCommand): RoomResult {
    switch (command.kind) {
      case 'join':
        return this.join(command.playerId, command.name, command.inviteCode)
      case 'leave':
        return this.leave(command.playerId)
      case 'sit':
        return this.sit(command.playerId, command.seat, command.buyIn, command.repModifiers ?? [])
      case 'stand':
        return this.stand(command.playerId)
      case 'startHand':
        return this.startHand()
      case 'submitSeed':
        return this.submitSeed(command.playerId, command.seed)
      case 'finalizeSeeds':
        return this.finalizeSeeds()
      case 'timeoutTurn':
        return this.timeoutTurn()
      case 'act':
        return this.act(command.playerId, command.action)
      case 'rebuy':
        return this.rebuy(command.playerId, command.amount)
      case 'disconnect':
        return this.disconnect(command.playerId)
      case 'reconnect':
        return this.reconnect(command.playerId)
      case 'kick':
        return this.kick(command.byPlayerId, command.targetPlayerId, command.reason)
      case 'expireReconnect':
        return this.expireReconnect(command.playerId)
      case 'showHands':
        return this.showHands(command.playerId, command.always)
      case 'rabbitHunt':
        return this.rabbitHunt(command.playerId)
      case 'showCards':
        return this.showCards(command.playerId, command.which)
    }
  }

  /**
   * The rabbit on offer to this player now, or null: only to somebody dealt into that
   * hand, and with its cards only once somebody has turned them over.
   */
  rabbitFor(playerId: string): RabbitOffer | null {
    const rabbit = this.rabbit
    if (rabbit === null || !rabbit.dealtIn.has(playerId)) return null
    const live =
      rabbit.handNumber === this.handNumber
        ? this.phase === 'between'
        : rabbit.handNumber === this.handNumber - 1
    if (!live) return null
    return {
      handNumber: rabbit.handNumber,
      cards: rabbit.shown ? rabbit.cards.map((card) => ({ ...card })) : null,
    }
  }

  /**
   * Turn over the rabbit for the hand last settled. Once per hand, by anybody dealt in,
   * never while the hand those cards belong to is live.
   */
  private rabbitHunt(playerId: string): RoomResult {
    const rabbit = this.rabbit
    // The gap after an early fold is three seconds, too short to decide in, so the
    // rabbit stays on offer through the next hand: another deck, so it tells nothing
    // about the hand being played. It goes when that hand settles.
    const settled =
      rabbit !== null &&
      (rabbit.handNumber === this.handNumber
        ? this.phase === 'between'
        : rabbit.handNumber === this.handNumber - 1)
    if (rabbit === null || !settled) {
      return this.reject(playerId, 'no rabbit to hunt')
    }
    if (!rabbit.dealtIn.has(playerId)) return this.reject(playerId, 'not in that hand')
    if (rabbit.shown) return { ok: true, events: [] }
    rabbit.shown = true
    return this.result({
      kind: 'rabbit',
      handNumber: rabbit.handNumber,
      playerId,
      cards: rabbit.cards.map((card) => ({ ...card })),
    })
  }

  /** Whether this player still holds a settled hand that nobody has seen the whole of. */
  mayShow(playerId: string): boolean {
    const hand = this.unseen?.hands.get(playerId)
    return this.unseenIsLive() && hand?.shown.some((shown) => !shown) === true
  }

  /** The cards of the hand last settled, until the one after it settles: another deck by then. */
  private unseenIsLive(): boolean {
    if (this.unseen === null) return false
    return this.unseen.handNumber === this.handNumber
      ? this.phase === 'between'
      : this.unseen.handNumber === this.handNumber - 1
  }

  /** Never while the hand is being played: what is shown is only ever a hand that is over. */
  private showCards(playerId: string, which: ShownCards): RoomResult {
    const { unseen } = this
    const hand = unseen?.hands.get(playerId)
    if (unseen === null || hand === undefined || !this.unseenIsLive()) {
      return this.reject(playerId, 'no cards to show')
    }
    const before = hand.shown.join()
    if (which !== 'second') hand.shown[0] = true
    if (which !== 'first') hand.shown[1] = true
    if (hand.shown.join() === before) return { ok: true, events: [] }
    return this.result({
      kind: 'cardsShown',
      handNumber: unseen.handNumber,
      playerId,
      seat: hand.seat,
      cards: hand.cards.map((card, index) => (hand.shown[index] === true ? { ...card } : null)),
    })
  }

  /** A preference, not an action: it changes nothing anybody else can see until a showdown. */
  private showHands(playerId: string, always: boolean): RoomResult {
    if (!this.players.has(playerId)) return this.reject(playerId, 'not joined')
    if (always) this.alwaysShow.add(playerId)
    else this.alwaysShow.delete(playerId)
    return { ok: true, events: [] }
  }

  private join(playerId: string, name: string, inviteCode?: string): RoomResult {
    if (this.players.has(playerId)) {
      return this.reject(playerId, 'already joined')
    }
    const trimmed = name.trim()
    if (trimmed === '') {
      return this.reject(playerId, 'name required')
    }
    if (
      !this.config.open &&
      this.config.hostPlayerId !== '' &&
      inviteCode !== undefined &&
      !sameInvite(inviteCode, this.config.inviteCode)
    ) {
      return this.reject(playerId, 'That code does not match a table.')
    }
    // At an open table the house's players make room, so only people count towards it being full.
    const here = this.config.open
      ? [...this.players.keys()].filter((id) => !isBotPlayer(id)).length
      : this.players.size
    if (this.config.hostPlayerId !== '' && here >= this.config.maxSeats) {
      return this.reject(playerId, 'That table is full.')
    }
    this.players.set(playerId, { name: trimmed, seat: null, disconnected: false })
    if (this.config.hostPlayerId === '') this.config.hostPlayerId = playerId
    return this.result({ kind: 'joined', playerId, name: trimmed })
  }

  /**
   * Leave the table, at any point in a hand.
   *
   * A player still in the hand folds, on their turn or off it, and whatever
   * they have bet stays in the pot. An all-in player has no decision left to
   * fold, so their hand plays out: the seat stays in it, away, and they are
   * stood up with whatever it left them when it settles. Leaving while the
   * cards are being shuffled is leaving before the deal.
   */
  private leave(playerId: string): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined) {
      return this.reject(playerId, 'not joined')
    }
    const hand =
      this.phase === 'hand'
        ? this.betting?.players.find((entry) => entry.id === playerId)
        : undefined
    if (hand?.allIn && !hand.folded) {
      this.leavingAfterHand.add(playerId)
      player.disconnected = true
      return this.result({ kind: 'disconnected', playerId })
    }
    const events: RoomEvent[] = []
    if (hand !== undefined && !hand.folded) this.forfeit(playerId, events)
    if (hand !== undefined && this.phase === 'hand' && player.seat !== null) {
      this.leftWith.set(player.seat, this.seatAt(player.seat).stack)
    }
    this.pendingClientSeeds.delete(playerId)
    this.releaseSeat(player)
    this.players.delete(playerId)
    this.migrateHost(playerId)
    events.push({ kind: 'left', playerId })
    if (this.phase === 'seeding' && this.activeSeats().length < 2) this.callOffDeal(events)
    return { ok: true, events }
  }

  /**
   * Fold the hand of a player who is leaving. On their own turn it is an
   * ordinary fold and the turn moves on; off it, the turn in progress keeps its
   * player and its clock unless the fold has decided the hand.
   */
  private forfeit(
    playerId: string,
    events: RoomEvent[],
    eventKind: 'acted' | 'awayPlayed' = 'acted',
  ): void {
    const betting = this.betting
    if (betting === null) return
    const theirTurn = this.pendingPlayerId === playerId
    if (!this.apply(playerId, { kind: 'fold' }, events, eventKind, true)) return
    if (theirTurn || betting.finished || betting.toActId !== this.pendingPlayerId) {
      this.pendingPlayerId = null
      this.turnDeadlineMs = null
      this.drive(events)
    }
  }

  /**
   * Call off a deal nobody has been dealt yet, when a leave has left it fewer
   * than two players: back to before it, with the button where it was. Nothing
   * was dealt, so there is nothing to verify, and the next deal commits afresh.
   */
  private callOffDeal(events: RoomEvent[]): void {
    this.handNumber -= 1
    this.dealerSeat = this.dealerBeforeDeal
    this.pendingServerSeed = null
    this.currentCommit = null
    this.fallbackCommit = null
    this.pendingFallbacks.clear()
    this.pendingClientSeeds.clear()
    // Before the first hand, the host deals it; after one, the gap between
    // hands deals the next once two players are seated again.
    if (this.handNumber === 0) {
      this.phase = 'open'
      return
    }
    this.phase = 'between'
    this.betweenSince = this.now()
    this.betweenMs = this.config.countdownMs
    events.push({ kind: 'between', handNumber: this.handNumber, countdownMs: this.betweenMs })
  }

  /** Stand up the players who left while all in, now that their hand is over. */
  private standUpLeavers(events: RoomEvent[]): void {
    for (const playerId of new Set([...this.leavingAfterHand, ...this.removedAfterHand])) {
      const player = this.players.get(playerId)
      if (player === undefined || player.seat === null) continue
      const seat = player.seat
      const stack = this.seatAt(seat).stack
      this.releaseSeat(player)
      this.players.delete(playerId)
      this.migrateHost(playerId)
      events.push({ kind: 'leftAfterHand', playerId, seat, stack })
    }
    this.leavingAfterHand.clear()
    this.removedAfterHand.clear()
  }

  private sit(
    playerId: string,
    seatIndex: number,
    buyIn: number,
    repModifiers: number[],
  ): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined) {
      return this.reject(playerId, 'not joined')
    }
    if (player.seat !== null) {
      return this.reject(playerId, 'already seated')
    }
    if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= this.seats.length) {
      return this.reject(playerId, 'invalid seat')
    }
    const seat = this.seatAt(seatIndex)
    if (seat.playerId !== null) {
      return this.reject(playerId, 'seat occupied')
    }
    if (this.phase === 'hand' || this.phase === 'seeding') {
      return this.reject(playerId, 'cannot sit mid-hand')
    }
    if (
      !Number.isFinite(buyIn) ||
      buyIn < this.config.stake.minBuyIn ||
      buyIn > this.config.stake.maxBuyIn
    ) {
      return this.reject(
        playerId,
        `buy-in must be between ${this.config.stake.minBuyIn} and ${this.config.stake.maxBuyIn}`,
      )
    }
    seat.playerId = playerId
    seat.stack = buyIn
    seat.repModifiers = repModifiers
    seat.hole = []
    seat.busted = false
    player.seat = seatIndex
    return this.result({ kind: 'seated', playerId, seat: seatIndex, stack: buyIn })
  }

  private stand(playerId: string): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined) {
      return this.reject(playerId, 'not joined')
    }
    if (player.seat === null) {
      return this.reject(playerId, 'not seated')
    }
    if (this.phase === 'hand' || this.phase === 'seeding') {
      return this.reject(playerId, 'cannot stand mid-hand')
    }
    const seatIndex = player.seat
    const seat = this.seatAt(seatIndex)
    const stack = seat.stack
    this.releaseSeat(player)
    return this.result({ kind: 'stood', playerId, seat: seatIndex, stack })
  }

  private startHand(): RoomResult {
    if (this.phase === 'hand' || this.phase === 'seeding') {
      return this.reject(null, 'hand already in progress')
    }
    const active = this.activeSeats()
    if (active.length < 2) {
      return this.reject(null, 'at least two seated players with chips required')
    }
    this.dealerBeforeDeal = this.dealerSeat
    this.dealerSeat = this.findNextDealer(this.dealerSeat === -1)
    this.handNumber++
    this.revealed = false
    this.revealedSeed = null
    this.settledClientSeeds = null
    this.revealedPlayerIds.clear()
    this.board = []
    this.betweenSince = 0
    this.status = null
    this.pendingPlayerId = null
    this.returnAllowanceUsed.clear()
    this.turnDeadlineMs = null
    for (const seat of this.seats) {
      seat.hole = []
    }
    this.pendingClientSeeds.clear()
    this.pendingServerSeed = freshFairnessSeed(this.config.randomBytes)
    this.currentServerSeed = null
    this.currentCommit = fairnessCommit(this.pendingServerSeed)
    // Every seat's fallback, drawn now, before any player seed can arrive, and
    // committed with the server's seed, in the order they used to be drawn at
    // the deal so a deterministic table deals the decks it always did.
    this.pendingFallbacks.clear()
    this.revealedFallbacks = null
    for (const seat of active) {
      this.pendingFallbacks.set(
        this.seats.indexOf(seat),
        freshFairnessSeed(this.config.randomBytes),
      )
    }
    this.fallbackCommit = fallbackSeedsCommit(this.fallbackList())
    this.phase = 'seeding'
    const events: RoomEvent[] = [
      {
        kind: 'seedCommitted',
        handNumber: this.handNumber,
        commit: this.currentCommit,
        fallbackCommit: this.fallbackCommit,
      },
    ]
    if (this.config.seedCollectionMs === 0) this.finalizeSeedsInto(events)
    return { ok: true, events }
  }

  private submitSeed(playerId: string, seed: string): RoomResult {
    if (this.phase !== 'seeding') return this.reject(playerId, 'seed collection is not active')
    const player = this.players.get(playerId)
    if (player === undefined || player.seat === null || !isFairnessSeed(seed)) {
      return this.reject(playerId, 'invalid client seed')
    }
    const seat = this.seatAt(player.seat)
    if (seat.stack <= 0 || seat.playerId !== playerId) return this.reject(playerId, 'not active')
    this.pendingClientSeeds.set(playerId, seed.toLowerCase())
    const events: RoomEvent[] = [{ kind: 'seedSubmitted', playerId, seat: player.seat }]
    if (
      this.activeSeats().every(
        (activeSeat) =>
          activeSeat.playerId !== null && this.pendingClientSeeds.has(activeSeat.playerId),
      )
    ) {
      this.finalizeSeedsInto(events)
    }
    return { ok: true, events }
  }

  private finalizeSeeds(): RoomResult {
    if (this.phase !== 'seeding') return this.reject(null, 'seed collection is not active')
    const events: RoomEvent[] = []
    this.finalizeSeedsInto(events)
    return { ok: true, events }
  }

  private finalizeSeedsInto(events: RoomEvent[]): void {
    const active = this.activeSeats()
    // A leave calls the deal off the moment it leaves one player; this only
    // makes sure a deal to nobody can never reach the betting.
    if (active.length < 2) {
      this.callOffDeal(events)
      return
    }
    const serverSeed = this.pendingServerSeed
    const commit = this.currentCommit
    if (serverSeed === null || commit === null) throw new Error('fairness commitment missing')
    const clientSeeds: FairnessClientSeed[] = active.map((seat) => {
      const playerId = seat.playerId
      if (playerId === null) throw new Error('active seat missing player')
      const submitted = this.pendingClientSeeds.get(playerId)
      const seatIndex = this.seatOfPlayer(playerId)
      return {
        playerId,
        seat: seatIndex,
        seed:
          submitted ??
          this.pendingFallbacks.get(seatIndex) ??
          derivedFallbackSeed(serverSeed, seatIndex),
        defaulted: submitted === undefined,
      }
    })
    this.currentServerSeed = serverSeed
    this.pendingServerSeed = null
    this.settledClientSeeds = clientSeeds
    this.drawPile =
      this.fixedDeck === null
        ? new DrawPile(fairDeck(makeDeck(), serverSeed, clientSeeds))
        : new DrawPile([...this.fixedDeck])
    const dealerActive = active.findIndex(
      (seat) => seat.playerId === this.playerAt(this.dealerSeat),
    )
    const dealOrder = this.dealOrder(active, dealerActive === -1 ? 0 : dealerActive)
    for (let round = 0; round < 2; round++) {
      for (const seat of dealOrder) {
        seat.hole.push(this.drawPile.next())
      }
    }
    this.recorder.begin({
      handNumber: this.handNumber,
      startedAtMs: this.now(),
      stake: {
        smallBlind: this.config.stake.smallBlind,
        bigBlind: this.config.stake.bigBlind,
      },
      seats: active.map((seat) => ({
        seat: this.seats.indexOf(seat),
        playerId: seat.playerId ?? '',
        startingStack: seat.stack,
      })),
      commit,
    })
    this.betting = new BettingHand({
      seats: active.map((seat) => ({ id: seat.playerId ?? '', stack: seat.stack })),
      dealerIndex: dealerActive === -1 ? 0 : dealerActive,
      smallBlind: this.config.stake.smallBlind,
      bigBlind: this.config.stake.bigBlind,
    })
    for (const seat of active) {
      const player = this.betting.players.find((p) => p.id === seat.playerId)
      if (player !== undefined) {
        seat.stack = player.stack
      }
    }
    this.lastStreet = this.betting.street
    this.phase = 'hand'
    events.push({
      kind: 'handStarted',
      handNumber: this.handNumber,
      dealerSeat: this.dealerSeat,
      commit,
    })
    const posts: { seat: number; amount: number }[] = []
    for (const player of this.betting.players) {
      if (player.betThisHand > 0) {
        posts.push({ seat: this.seatOfPlayer(player.id), amount: player.betThisHand })
      }
    }
    if (posts.length > 0) {
      events.push({ kind: 'blinds', posts })
    }
    this.drive(events)
  }

  private act(playerId: string, action: TurnAction): RoomResult {
    if (this.phase !== 'hand' || this.pendingPlayerId !== playerId || this.betting === null) {
      return this.reject(playerId, 'not your turn')
    }
    if (this.turnDeadlineMs !== null && this.now() >= this.turnDeadlineMs) {
      return this.timeoutTurn()
    }
    const events: RoomEvent[] = []
    this.status = null
    if (!this.apply(playerId, action, events, 'acted')) {
      return this.reject(playerId, this.status ?? 'invalid action')
    }
    this.pendingPlayerId = null
    this.turnDeadlineMs = null
    this.drive(events)
    return { ok: true, events }
  }

  private timeoutTurn(): RoomResult {
    const playerId = this.pendingPlayerId
    const deadline = this.turnDeadlineMs
    if (this.phase !== 'hand' || this.betting === null || playerId === null || deadline === null) {
      return this.reject(null, 'no active turn to timeout')
    }
    if (this.now() < deadline) return this.reject(playerId, 'turn deadline not reached')
    const legal = this.legalFor(playerId)
    const action: TurnAction = legal.check.enabled ? { kind: 'check' } : { kind: 'fold' }
    const events: RoomEvent[] = []
    this.status = null
    this.turnDeadlineMs = null
    if (!this.apply(playerId, action, events, 'timedOut')) {
      return this.reject(playerId, this.status ?? 'timeout action failed')
    }
    this.pendingPlayerId = null
    this.drive(events)
    return { ok: true, events }
  }

  private rebuy(playerId: string, amount: number): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined) {
      return this.reject(playerId, 'not joined')
    }
    if (player.seat === null) {
      return this.reject(playerId, 'not seated')
    }
    if (this.phase === 'hand' || this.phase === 'seeding') {
      return this.reject(playerId, 'cannot rebuy mid-hand')
    }
    const seat = this.seatAt(player.seat)
    if (!Number.isFinite(amount) || amount <= 0 || amount > this.config.stake.maxBuyIn) {
      return this.reject(playerId, 'invalid rebuy amount')
    }
    if (seat.stack + amount > this.config.stake.maxBuyIn) {
      return this.reject(playerId, 'rebuy exceeds maximum stack')
    }
    seat.stack += amount
    seat.busted = false
    return this.result({ kind: 'seated', playerId, seat: player.seat, stack: seat.stack })
  }

  private disconnect(playerId: string): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined) {
      return this.reject(playerId, 'not joined')
    }
    if (player.disconnected) {
      return this.reject(playerId, 'already disconnected')
    }
    player.disconnected = true
    player.disconnectedAtMs = this.now()
    // A turn already running keeps its clock. Playing it away here folded
    // anybody who reloaded or pressed Back while facing a bet, before they
    // could get back to the table; the deadline still ends the turn the usual
    // way if they do not return in time.
    this.allowReturn(playerId)
    const events: RoomEvent[] = [{ kind: 'disconnected', playerId }]
    return { ok: true, events }
  }

  /**
   * Leave a player who drops during their own turn long enough to come back.
   *
   * A reload takes a few seconds, and with less than that left on the clock
   * the turn timed out before the page was back, folding the hand. The turn
   * now runs for at least the reload hold from the drop, never longer than a
   * full turn, and once a hand for each player, so dropping again buys nothing.
   */
  private allowReturn(playerId: string): void {
    if (!this.heldTurnFor(playerId) || this.turnDeadlineMs === null) return
    if (this.returnAllowanceUsed.has(playerId)) return
    this.returnAllowanceUsed.add(playerId)
    const allowance = Math.min(this.config.reloadHoldMs, this.config.turnBudgetsMs[this.lastStreet])
    this.turnDeadlineMs = Math.max(this.turnDeadlineMs, this.now() + allowance)
  }

  private reconnect(playerId: string): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined) {
      return this.reject(playerId, 'not joined')
    }
    // Back before the hand they left all in has ended: still in their seat.
    this.leavingAfterHand.delete(playerId)
    // A newer tab taking over from one still at the table: the player never
    // left, so there is nothing to tell anyone.
    if (!player.disconnected) return { ok: true, events: [] }
    player.disconnected = false
    player.disconnectedAtMs = null
    return this.result({ kind: 'reconnected', playerId })
  }

  private kick(byPlayerId: string, targetPlayerId: string, reason: KickReason): RoomResult {
    if (reason === 'host' && this.config.open) {
      return this.reject(byPlayerId, 'nobody can be removed from an open table')
    }
    if (reason === 'host' && byPlayerId !== this.config.hostPlayerId) {
      return this.reject(byPlayerId, 'only the host can remove a player')
    }
    const target = this.players.get(targetPlayerId)
    if (target === undefined) return this.reject(byPlayerId, 'not joined')
    if (reason === 'host' && targetPlayerId === byPlayerId) {
      return this.reject(byPlayerId, 'cannot remove yourself')
    }
    if (this.phase === 'seeding') {
      return this.reject(byPlayerId, 'cannot remove a player during seed collection')
    }
    const events: RoomEvent[] = []
    if (this.phase === 'hand' && this.betting !== null) {
      const player = this.betting.players.find((item) => item.id === targetPlayerId)
      // Off their turn, the turn in progress keeps its player and its clock.
      // Re-driving it here restarted that clock, and played away at once a
      // player who had only stepped out for a reload.
      if (player !== undefined && !player.folded && !player.allIn) {
        this.forfeit(targetPlayerId, events, 'awayPlayed')
      }
      if (player?.allIn && !player.folded && target.seat !== null) {
        // All in, with nothing left to decide: the seat stays in the hand until
        // it settles, and is released then with whatever the hand left it.
        this.removedAfterHand.add(targetPlayerId)
        target.disconnected = true
        events.push({ kind: 'kicked', playerId: targetPlayerId, reason })
        return { ok: true, events }
      }
      // The hand goes on without them, and its record needs what they went away with.
      if (player !== undefined && this.phase === 'hand' && target.seat !== null) {
        this.leftWith.set(target.seat, this.seatAt(target.seat).stack)
      }
    }
    this.releaseSeat(target)
    this.players.delete(targetPlayerId)
    this.migrateHost(targetPlayerId)
    events.push({ kind: 'kicked', playerId: targetPlayerId, reason })
    return { ok: true, events }
  }

  private expireReconnect(playerId: string): RoomResult {
    const player = this.players.get(playerId)
    if (player === undefined || !player.disconnected)
      return this.reject(playerId, 'not disconnected')
    // A turn held for a player who dropped mid-reload ends on its own deadline,
    // not when the reconnect grace runs out partway through it.
    if (this.heldTurnFor(playerId)) return this.reject(playerId, 'turn still running')
    return this.kick(this.config.hostPlayerId, playerId, 'idle')
  }

  private reject(playerId: string | null, message: string): RoomResult {
    const event: RoomEvent = { kind: 'rejected', playerId, message }
    return { ok: false, events: [event] }
  }

  private result(event: RoomEvent): RoomResult {
    return { ok: true, events: [event] }
  }

  private apply(
    playerId: string,
    action: TurnAction,
    events: RoomEvent[],
    eventKind: 'acted' | 'awayPlayed' | 'timedOut',
    /** A fold by a player leaving the table, which need not wait for their turn. */
    leaving = false,
  ): boolean {
    const betting = this.betting
    if (betting === null) {
      return false
    }
    const street = betting.street
    const actor = betting.players.find((player) => player.id === playerId)
    if (actor === undefined) return false
    const stackBefore = actor.stack
    const streetBetBefore = actor.betThisStreet
    const potBefore = betting.pot()
    try {
      switch (action.kind) {
        case 'fold':
          if (!leaving) betting.fold(playerId)
          else if (!betting.forfeit(playerId)) return false
          break
        case 'check':
          betting.check(playerId)
          break
        case 'call':
          betting.call(playerId)
          break
        case 'raiseTo':
          betting.raiseTo(playerId, action.to)
          break
        case 'allIn':
          betting.allIn(playerId)
          break
      }
    } catch (error) {
      if (error instanceof BettingError) {
        this.status = error.message
        return false
      }
      throw error
    }
    this.syncStacks(betting)
    const amountCommitted = stackBefore - actor.stack
    this.recorder.record(this.seatOfPlayer(playerId), street, action, {
      amountCommitted,
      potBefore,
      streetBetAfter: streetBetBefore + amountCommitted,
    })
    events.push({ kind: eventKind, playerId, action })
    this.advanceBoard(betting.street, events)
    return true
  }

  /** When the cards dealt with the current turn finish landing, or null between turns. */
  dealSettlesAt(): number | null {
    return this.turnDeadlineMs === null ? null : this.dealSettlesAtMs
  }

  /**
   * How long the cards this batch of events dealt take to land: the hole cards at the
   * start of a hand, and every street turned since. The table sweeps the bets in before
   * a street whenever there were any, so a street always allows for the sweep.
   */
  private dealHoldMs(events: readonly RoomEvent[]): number {
    let hold = 0
    for (const event of events) {
      if (event.kind === 'handStarted') hold += holeDealMs(this.betting?.players.length ?? 0)
      if (event.kind === 'street') hold += streetDealMs(event.cards.length, true)
    }
    return hold
  }

  private drive(events: RoomEvent[]): void {
    while (this.betting !== null && !this.betting.finished) {
      const actorId = this.betting.toActId
      if (actorId === undefined) {
        this.pendingPlayerId = null
        this.turnDeadlineMs = null
        break
      }
      const player = this.players.get(actorId)
      const seatIndex = this.seatOfPlayer(actorId)
      if (player === undefined || seatIndex === -1) {
        this.pendingPlayerId = null
        this.turnDeadlineMs = null
        this.applyAway(actorId, events)
        continue
      }
      if (player.disconnected && !this.mayStillReturn(player)) {
        this.pendingPlayerId = null
        this.turnDeadlineMs = null
        this.applyAway(actorId, events)
        continue
      }
      this.pendingPlayerId = actorId
      // The clock starts once the cards dealt with this turn have landed on the table.
      this.dealSettlesAtMs = this.now() + this.dealHoldMs(events)
      this.turnDeadlineMs = this.dealSettlesAtMs + this.config.turnBudgetsMs[this.betting.street]
      events.push({
        kind: 'awaiting',
        playerId: actorId,
        seat: seatIndex,
        legal: this.legalFor(actorId),
      })
      return
    }
    if (this.phase === 'hand' && this.betting !== null && this.betting.finished) {
      this.settle(events)
    }
  }

  /**
   * A player who dropped moments ago - a reload, Back then Forward - gets their
   * turn on the normal clock. One gone for longer, or one leaving after an
   * all-in, is played away at once so the table does not wait on them.
   */
  /**
   * What each player dealt into the hand in progress has put in its pot, while
   * the pot is still unawarded. Empty between hands and while seeds are taken,
   * before any blind is posted.
   */
  unsettledContributions(): Map<string, number> {
    const contributions = new Map<string, number>()
    if (this.phase !== 'hand' || this.betting === null) return contributions
    for (const player of this.betting.players) {
      if (player.betThisHand > 0) contributions.set(player.id, player.betThisHand)
    }
    return contributions
  }

  /** Whether the player owns the turn in progress and its clock is still running. */
  heldTurnFor(playerId: string): boolean {
    return (
      this.phase === 'hand' &&
      this.pendingPlayerId === playerId &&
      this.turnDeadlineMs !== null &&
      this.now() < this.turnDeadlineMs
    )
  }

  private mayStillReturn(player: PlayerState): boolean {
    const since = player.disconnectedAtMs
    if (since === null || since === undefined) return false
    return this.now() - since < this.config.reloadHoldMs
  }

  private applyAway(playerId: string, events: RoomEvent[]): void {
    const betting = this.betting
    if (betting === null) {
      return
    }
    const action: TurnAction =
      this.config.awayPolicy === 'check-or-fold' && betting.betToCall(playerId) === 0
        ? { kind: 'check' }
        : { kind: 'fold' }
    this.apply(playerId, action, events, 'awayPlayed')
  }

  /**
   * Credit REP to everyone dealt into the hand.
   *
   * REP is not chips. It never touches the ledger and is not spendable - it is
   * reputation, and it is kept deliberately separate from bankroll so the two
   * can sit near each other in the UI without sharing state.
   *
   * The scale comes from the table stake rather than a player's stack, so a
   * short stack at a big table earns the same as a deep one.
   */
  /**
   * Accumulate this player's challenge metrics for the day.
   *
   * The tally is per UTC day and resets when the day turns, so a challenge set
   * cannot be completed with yesterday's play. Metrics measure behaviour a
   * player controls by playing, never an outcome they cannot influence.
   */
  /**
   * The day's challenges with this player's progress.
   *
   * The set is seeded by the UTC day so every player at every table sees the
   * same three challenges, and the same day always yields the same set.
   */
  private challengesFor(playerId: string): {
    challenge: Challenge
    current: number
    complete: boolean
    fractionComplete: number
  }[] {
    const now = new Date(this.now())
    const day = now.toISOString().slice(0, 10)
    const daySeed = Math.floor(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86_400_000,
    )
    const seat = this.seats.find((one) => one.playerId === playerId)
    const tally = seat !== undefined && seat.tallyDay === day ? seat.tally : {}
    return dailySet(daySeed).map((challenge) => {
      const progress = challengeProgressFor(challenge, tally)
      return {
        challenge: progress.challenge,
        current: progress.current,
        complete: progress.complete,
        fractionComplete: progress.fractionComplete,
      }
    })
  }

  private tallyHand(
    seat: { tally: MetricTally; tallyDay: string },
    player: { id: string; folded: boolean; allIn: boolean },
    winners: ReadonlySet<string>,
  ): void {
    const day = new Date(this.now()).toISOString().slice(0, 10)
    if (seat.tallyDay !== day) {
      seat.tally = {}
      seat.tallyDay = day
    }
    const bump = (metric: keyof MetricTally): void => {
      seat.tally[metric] = (seat.tally[metric] ?? 0) + 1
    }
    bump('handsPlayed')
    if (winners.has(player.id)) bump('handsWon')
    if (this.revealed && !player.folded) bump('showdownsReached')
    if (winners.has(player.id) && this.revealed) bump('potsScooped')
    if (player.folded && this.lastStreet === 'preflop') bump('foldsPreflop')
    if (player.allIn && !player.folded) bump('allInsSurvived')
  }

  private awardRep(winners: ReadonlySet<string>, events: RoomEvent[]): void {
    const betting = this.betting
    if (betting === null) return

    const awards: {
      playerId: string
      totalRep: number
      earningRatePercent: number
      levelBefore: number
      levelAfter: number
    }[] = []

    for (const player of betting.players) {
      const seat = this.seats.find((one) => one.playerId === player.id)
      if (seat === undefined) continue
      const breakdown = computeRep({
        wonHand: winners.has(player.id),
        reachedShowdown: this.revealed && !player.folded,
        // Scale from the table stake, not the player's stack, so a short stack
        // at a big table earns the same as a deep one.
        buyIn: this.config.stake.defaultBuyIn,
        tableItemModifiers: seat.repModifiers,
        eventModifiers: [],
        challengeModifiers: [],
        otherModifiers: [],
      })
      this.tallyHand(seat, player, winners)
      const before = seat.totalRep
      seat.totalRep = before + breakdown.totalRep
      awards.push({
        playerId: player.id,
        totalRep: breakdown.totalRep,
        earningRatePercent: earningRatePercent(breakdown),
        levelBefore: levelAt(before),
        levelAfter: levelAt(seat.totalRep),
      })
    }

    if (awards.length > 0) {
      events.push({ kind: 'repAwarded', handNumber: this.handNumber, awards })
    }
  }

  private settle(events: RoomEvent[]): void {
    const betting = this.betting
    if (betting === null) {
      return
    }
    const winners = new Set<string>()
    const muckedPlayerIds: string[] = []
    // The last hand's rabbit has had its hand to be asked for.
    this.rabbit = null
    this.advanceBoard(betting.street, events)
    // An all-in run-out: the streets betting never reached are dealt in the message that
    // ends the hand, some before this point and some by advanceBoard above. The table turns
    // the hands face up and deals those streets one beat at a time, so the next hand waits
    // for that as well as for the showdown.
    const runout = events.flatMap((event) => (event.kind === 'street' ? [event.cards.length] : []))
    const potTotal = betting.pot()
    const winnerId = betting.uncontestedWinnerId
    if (winnerId !== undefined) {
      const amount = betting.pot()
      betting.award(winnerId, amount)
      this.syncStacks(betting)
      winners.add(winnerId)
      events.push({ kind: 'uncontested', playerId: winnerId, amount })
      // Kept, not sent: the next cards off this hand's deck, read now while it is still
      // the hand's, and turned over only if somebody asks once the hand is settled.
      const missing = 5 - this.board.length
      if (this.drawPile !== null && missing > 0) {
        const drawPile = this.drawPile
        this.rabbit = {
          handNumber: this.handNumber,
          cards: Array.from({ length: missing }, () => drawPile.next()),
          dealtIn: new Set(betting.players.map((player) => player.id)),
          shown: false,
        }
      }
    } else {
      this.revealed = true
      // The house rule: hands are shown in the dealer's order and a hand that cannot beat
      // or tie the best already shown is thrown away unseen, unless its player always shows
      // or somebody is all in, when every hand is turned face up. Thrown-away cards are
      // never sent to anybody.
      const contenders = betting.players.filter((player) => !player.folded)
      const seatOf = new Map(contenders.map((player) => [this.seatOfPlayer(player.id), player]))
      const order = showdownOrder({
        record: { actions: this.recorder.actions() },
        shownSeats: [...seatOf.keys()],
        dealerSeat: this.dealerSeat,
        seatCount: this.seats.length,
      })
      const showing = showdownReveals({
        order,
        ranks: new Map(
          order.map((seat) => [
            seat,
            evaluateBest([...(this.seats[seat]?.hole ?? []), ...this.board]),
          ]),
        ),
        allIn: contenders.some((player) => player.allIn),
        alwaysShow: new Set(
          order.filter((seat) => this.alwaysShow.has(seatOf.get(seat)?.id ?? '')),
        ),
      })
      for (const seat of order) {
        const player = seatOf.get(seat)
        if (player === undefined) continue
        if (showing.has(seat)) this.revealedPlayerIds.add(player.id)
        else muckedPlayerIds.push(player.id)
      }
      const awards: { playerId: string; amount: number }[] = []
      for (const pot of winnablePots(betting.sidePots())) {
        this.awardPot(betting, pot, awards)
      }
      this.syncStacks(betting)
      for (const award of awards) winners.add(award.playerId)
      events.push(
        muckedPlayerIds.length > 0
          ? { kind: 'showdown', awards, mucked: muckedPlayerIds }
          : { kind: 'showdown', awards },
      )
    }
    this.unseen = { handNumber: this.handNumber, hands: new Map() }
    for (const player of betting.players) {
      const seat = this.seatOfPlayer(player.id)
      if (seat === -1 || this.revealedPlayerIds.has(player.id)) continue
      const cards = this.seatAt(seat).hole.map((card) => ({ ...card }))
      if (cards.length === 2) {
        this.unseen.hands.set(player.id, { seat, cards, shown: [false, false] })
      }
    }
    if (this.currentServerSeed === null || this.settledClientSeeds === null) {
      throw new Error('fairness reveal missing')
    }
    this.awardRep(winners, events)
    this.revealedSeed = this.currentServerSeed
    this.revealedFallbacks = this.fallbackList()
    events.push({
      kind: 'seedRevealed',
      handNumber: this.handNumber,
      serverSeed: this.revealedSeed,
      clientSeeds: this.settledClientSeeds.map((seed) => ({ ...seed })),
    })
    const recorded = this.recorder.finish({
      board: this.board,
      potSize: potTotal,
      finalStacks: new Map(
        this.seats.map((seat, index) => [index, this.leftWith.get(index) ?? seat.stack]),
      ),
      showedSeats: new Set(
        [...this.revealedPlayerIds]
          .map((playerId) => this.seatOfPlayer(playerId))
          .filter((seat) => seat !== -1),
      ),
      revealedSeed: this.revealedSeed,
    })
    this.leftWith.clear()
    if (recorded !== null) {
      events.push({ kind: 'handRecorded', record: recorded })
    }
    for (const seat of this.seats) {
      if (seat.stack <= 0 && seat.playerId !== null && !seat.busted) {
        seat.busted = true
        events.push({ kind: 'bust', playerId: seat.playerId })
      }
    }
    this.standUpLeavers(events)
    this.betting = null
    this.pendingPlayerId = null
    this.turnDeadlineMs = null
    this.phase = 'between'
    this.betweenSince = this.now()
    this.betweenMs =
      this.config.countdownMs +
      showdownPresentationMs(this.revealedPlayerIds.size, {
        mucked: muckedPlayerIds.length,
        tabled: winnerId === undefined && runout.length > 0,
      }) +
      (winnerId === undefined && runout.length > 0
        ? runoutMs(runout, this.revealedPlayerIds.size, true)
        : 0)
    events.push({
      kind: 'between',
      handNumber: this.handNumber,
      countdownMs: this.betweenMs,
    })
  }

  private awardPot(
    betting: BettingHand,
    pot: SidePot,
    awards: { playerId: string; amount: number }[],
  ): void {
    const contenders = pot.eligibleIds.map((id) => {
      const seat = this.seatOfPlayer(id)
      const hole = seat === -1 ? [] : this.seatAt(seat).hole
      return { id, rank: evaluateBest([...hole, ...this.board]) }
    })
    let best = contenders[0]
    if (best === undefined) {
      return
    }
    let winnerIds = [best.id]
    for (const contender of contenders.slice(1)) {
      const cmp = compareRanks(contender.rank, best.rank)
      if (cmp > 0) {
        best = contender
        winnerIds = [contender.id]
      } else if (cmp === 0) {
        winnerIds.push(contender.id)
      }
    }
    const each = Math.floor(pot.amount / winnerIds.length)
    const remainder = pot.amount % winnerIds.length
    winnerIds.forEach((id, index) => {
      const amount = each + (index === 0 ? remainder : 0)
      betting.award(id, amount)
      awards.push({ playerId: id, amount })
    })
  }

  private legalFor(playerId: string): LegalActions {
    const betting = this.betting
    if (betting === null) {
      return emptyLegal()
    }
    const seatIndex = this.seatOfPlayer(playerId)
    const seat = seatIndex === -1 ? null : this.seatAt(seatIndex)
    if (seat === null || seat.playerId !== playerId) {
      return emptyLegal()
    }
    const cost = betting.betToCall(playerId)
    const raise = betting.minRaiseTo()
    const open = betting.canRaise(playerId)
    const maxTo = seat.stack + betting.valueOf(playerId)
    return {
      fold: { enabled: true, amount: 0 },
      check: { enabled: cost === 0, amount: 0 },
      call: { enabled: cost > 0 && seat.stack > 0, amount: Math.min(cost, seat.stack) },
      raiseTo: { enabled: open && maxTo >= raise, min: raise },
      allIn: { enabled: seat.stack > 0 && (open || seat.stack <= cost), amount: maxTo },
    }
  }

  private advanceBoard(target: Street, events: RoomEvent[]): void {
    const drawPile = this.drawPile
    if (drawPile === null) {
      return
    }
    const currentIndex = STREET_ORDER.indexOf(this.lastStreet)
    const targetIndex = STREET_ORDER.indexOf(target)
    for (let index = currentIndex + 1; index <= targetIndex; index++) {
      const street = STREET_ORDER[index]
      if (street === undefined) {
        continue
      }
      this.lastStreet = street
      if (street === 'preflop') {
        continue
      }
      const count = street === 'flop' ? 3 : 1
      const cards = Array.from({ length: count }, () => drawPile.next())
      this.board.push(...cards)
      events.push({ kind: 'street', street, cards: cards.map((card) => ({ ...card })) })
    }
  }

  private findNextDealer(includeCurrent: boolean): number {
    const count = this.seats.length
    const start = this.dealerSeat === -1 ? 0 : this.dealerSeat
    const firstOffset = includeCurrent ? 0 : 1
    for (let offset = firstOffset; offset < count + firstOffset; offset++) {
      const index = (start + offset) % count
      const seat = this.seatAt(index)
      if (seat.playerId !== null && seat.stack > 0) {
        return index
      }
    }
    throw new Error('no active dealer seat')
  }

  private dealOrder(active: SeatState[], dealerActive: number): SeatState[] {
    const count = active.length
    if (count === 0) {
      return []
    }
    const first = count === 2 ? dealerActive : (dealerActive + 1) % count
    return Array.from({ length: count }, (_, k) => {
      const seat = active[(first + k) % count]
      if (seat === undefined) {
        throw new Error('deal order fell off the active list')
      }
      return seat
    })
  }

  private fallbackList(): FallbackSeed[] {
    return [...this.pendingFallbacks]
      .map(([seat, seed]) => ({ seat, seed }))
      .sort((left, right) => left.seat - right.seat)
  }

  private activeSeats(): SeatState[] {
    return this.seats.filter((seat) => seat.playerId !== null && seat.stack > 0)
  }

  private playerAt(seatIndex: number): string | null {
    const seat = this.seatAt(seatIndex)
    return seat.playerId
  }

  private seatOfPlayer(playerId: string): number {
    const player = this.players.get(playerId)
    return player?.seat ?? -1
  }

  private seatAt(index: number): SeatState {
    const seat = this.seats[index]
    if (seat === undefined) {
      throw new Error(`seat ${index} out of range`)
    }
    return seat
  }

  private releaseSeat(player: PlayerState): void {
    if (player.seat === null) {
      return
    }
    const seat = this.seatAt(player.seat)
    seat.playerId = null
    seat.stack = 0
    seat.hole = []
    seat.busted = false
    player.seat = null
  }

  private migrateHost(removedPlayerId: string): void {
    if (this.config.hostPlayerId !== removedPlayerId) return
    this.config.hostPlayerId = this.players.keys().next().value ?? ''
  }

  private syncStacks(betting: BettingHand): void {
    for (const seat of this.seats) {
      const playerId = seat.playerId
      if (playerId === null) {
        continue
      }
      const player = betting.players.find((p) => p.id === playerId)
      if (player !== undefined) {
        seat.stack = player.stack
      }
    }
  }

  private now(): number {
    return this.config.nowMs()
  }
}
