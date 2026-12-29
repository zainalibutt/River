import type {
  Card,
  Challenge,
  HandRecord,
  LegalActions,
  StakeConfig,
  Street,
  TurnAction,
} from '@river/engine'
import type { FairnessClientSeed } from './fairness.js'

export type VenueId = 'rooftop' | 'basement' | 'suite'
export type TurnTimerPreset = 'standard'

export interface TableSettings {
  maxSeats: number
  stakeId: string
  turnTimerPreset: TurnTimerPreset
}

export const VENUE_IDS: readonly VenueId[] = ['rooftop', 'basement', 'suite']

/** A venue arriving over the wire is a string until this says otherwise. */
export function isVenueId(value: unknown): value is VenueId {
  return typeof value === 'string' && (VENUE_IDS as readonly string[]).includes(value)
}
export type AwayPolicy = 'check-or-fold'
export type KickReason = 'host' | 'idle' | 'duplicate-session'
export const EMOTE_NAMES = [
  'wave', 'laugh', 'facepalm', 'fistPump', 'chipTrick', 'dance', 'confetti', 'tableKnock',
  'fingerGuns', 'shrug', 'hatTip', 'applause', 'brush', 'bow', 'wink', 'cuffs', 'coin',
] as const // biome-ignore format: one row for each set
export type Emote = (typeof EMOTE_NAMES)[number]

export interface SocialRateLimit {
  maxActions: number
  windowMs: number
}

export interface RoomConfig {
  maxSeats: number
  stake: StakeConfig
  seed: string
  countdownMs: number
  nowMs: () => number
  awayPolicy: AwayPolicy
  inviteCode: string
  hostPlayerId: string
  /** Anybody may sit down here: no code to get in, and nobody in charge of who stays. */
  open: boolean
  reconnectGraceMs: number
  /**
   * How long after a disconnect a turn that reaches the player still waits on
   * the normal clock rather than being played away at once. Long enough for a
   * reload or a Back-then-Forward; short enough that a player who has gone for
   * good does not hold every later turn up.
   */
  reloadHoldMs: number
  seedCollectionMs: number
  randomBytes: (size: number) => Uint8Array
  turnBudgetsMs: Record<Street, number>
  turnTimerPreset: TurnTimerPreset
  socialRateLimit: SocialRateLimit
  /**
   * Which room this table is in. Server-side because the lobby groups by it,
   * and a client-supplied venue would let two players at one table disagree
   * about where they are sitting.
   */
  venueId: VenueId
}

export type RoomCommand =
  | { kind: 'join'; playerId: string; name: string; inviteCode?: string }
  | { kind: 'leave'; playerId: string }
  | {
      kind: 'sit'
      playerId: string
      seat: number
      buyIn: number
      /**
       * REP earning modifiers from the player's equipped table items, supplied
       * by the transport from server-side inventory. Never taken from the
       * client, which could otherwise claim any rate it liked.
       */
      repModifiers?: number[]
    }
  | { kind: 'stand'; playerId: string }
  | { kind: 'startHand' }
  | { kind: 'submitSeed'; playerId: string; seed: string }
  | { kind: 'finalizeSeeds' }
  | { kind: 'timeoutTurn' }
  | { kind: 'act'; playerId: string; action: TurnAction }
  | { kind: 'rebuy'; playerId: string; amount: number }
  | { kind: 'disconnect'; playerId: string }
  | { kind: 'reconnect'; playerId: string }
  | { kind: 'kick'; byPlayerId: string; targetPlayerId: string; reason: KickReason }
  | { kind: 'expireReconnect'; playerId: string }
  /** Whether this player shows a losing hand at a showdown rather than throwing it away. */
  | { kind: 'showHands'; playerId: string; always: boolean }
  /** Turn over the cards that would have come, after a hand that ended before the river. */
  | { kind: 'rabbitHunt'; playerId: string }
  /** Turn over some of a hand nobody saw, once it is settled: a bluff, a brag, or one card of the two. */
  | { kind: 'showCards'; playerId: string; which: ShownCards }

/** Which of their two cards a player turns over. */
export type ShownCards = 'both' | 'first' | 'second'

export type RoomEvent =
  | { kind: 'joined'; playerId: string; name: string }
  | { kind: 'left'; playerId: string }
  /**
   * A player who left while all in, stood up now that the hand has ended, with
   * whatever it left them. They left the room when they asked to; this is the
   * seat and the chips following them.
   */
  | { kind: 'leftAfterHand'; playerId: string; seat: number; stack: number }
  | { kind: 'seated'; playerId: string; seat: number; stack: number }
  | { kind: 'stood'; playerId: string; seat: number; stack: number }
  | { kind: 'rejected'; playerId: string | null; message: string }
  | { kind: 'handStarted'; handNumber: number; dealerSeat: number; commit: string }
  | { kind: 'seedCommitted'; handNumber: number; commit: string; fallbackCommit?: string }
  | { kind: 'seedSubmitted'; playerId: string; seat: number }
  | {
      kind: 'seedRevealed'
      handNumber: number
      serverSeed: string
      clientSeeds: FairnessClientSeed[]
    }
  | { kind: 'blinds'; posts: { seat: number; amount: number }[] }
  | { kind: 'street'; street: Street; cards: Card[] }
  | { kind: 'awaiting'; playerId: string; seat: number; legal: LegalActions }
  | { kind: 'acted'; playerId: string; action: TurnAction }
  | { kind: 'timedOut'; playerId: string; action: TurnAction }
  | { kind: 'awayPlayed'; playerId: string; action: TurnAction }
  | { kind: 'uncontested'; playerId: string; amount: number }
  /**
   * The rabbit: the board cards a hand that ended early never dealt, turned over on a
   * player's ask once the hand is settled. They come off the same committed deck in the
   * order they would have been dealt, and they change no chips and no record.
   */
  | { kind: 'rabbit'; handNumber: number; playerId: string; cards: Card[] }
  /**
   * A hand nobody had to see, shown because its player chose to, after it was settled. A card they
   * kept to themselves is null. It changes no chips and no record.
   */
  | {
      kind: 'cardsShown'
      handNumber: number
      playerId: string
      seat: number
      cards: (Card | null)[]
    }
  | {
      kind: 'showdown'
      awards: { playerId: string; amount: number }[]
      /** Players who threw their hand away unseen, in the order the showdown reached them. */
      mucked?: string[]
    }
  | { kind: 'handRecorded'; record: HandRecord }
  | {
      kind: 'repAwarded'
      handNumber: number
      awards: {
        playerId: string
        totalRep: number
        earningRatePercent: number
        levelBefore: number
        levelAfter: number
      }[]
    }
  | { kind: 'bust'; playerId: string }
  | { kind: 'between'; handNumber: number; countdownMs: number }
  | { kind: 'disconnected'; playerId: string }
  | { kind: 'reconnected'; playerId: string }
  | { kind: 'kicked'; playerId: string; reason: KickReason }
  | { kind: 'identityUpgraded'; playerId: string }

export interface RoomSeatView {
  seat: number
  playerId: string | null
  name: string | null
  stack: number
  betHand: number
  betStreet: number
  folded: boolean
  allIn: boolean
  hole: Card[] | null
  hasHole: boolean
  sittingOut: boolean
  busted: boolean
  disconnected: boolean
  dealer: boolean
}

/** The rabbit as one player may see it: offered to those dealt in, its cards once turned. */
export interface RabbitOffer {
  handNumber: number
  cards: Card[] | null
}

export interface RoomView {
  /**
   * Which room this table is in.
   *
   * The lobby already grouped by it, but a seated client was never told, so it
   * chose its own and two players at one table could sit in different rooms -
   * exactly what putting the venue on the server was meant to prevent.
   */
  venueId: VenueId
  tableSettings?: TableSettings
  handNumber: number
  phase: 'open' | 'seeding' | 'hand' | 'between'
  street: Street
  board: Card[]
  pot: number
  currentBet: number
  countdownMs: number
  seats: RoomSeatView[]
  currentActor: { playerId: string; seat: number } | null
  legal: LegalActions | null
  turnDeadlineMs: number | null
  turnBudgetMs: number | null
  commit: string | null
  /** The commitment to every seat's fallback seed, published with `commit`. */
  fallbackCommit?: string | null
  /** Every seat's fallback seed, revealed with the server seed. */
  fallbackSeeds?: { seat: number; seed: string }[] | null
  revealedSeed: string | null
  clientSeeds: FairnessClientSeed[] | null
  message: string | null
  revealed: boolean
  selfId: string
  challenges: {
    challenge: Challenge
    current: number
    complete: boolean
    fractionComplete: number
  }[]
  hostPlayerId: string
  inviteCode: string
  /** Set at a table anybody may sit down at; left out everywhere else. */
  open?: true
}

export interface RoomResult {
  ok: boolean
  events: RoomEvent[]
}

export interface RoomHandle {
  readonly id: string
  readonly config: RoomConfig
  viewFor(playerId: string): RoomView
  totalChips(): number
  submit(command: RoomCommand): RoomResult
}
