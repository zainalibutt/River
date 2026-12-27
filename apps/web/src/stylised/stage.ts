/** Where everything at the table is, and the demonstration hand the lab plays. */

import { CAST_IDS, STYLISED_CAST, type StylisedId } from './cast'
import {
  type Beat,
  CONTACT,
  chance,
  type GestureName,
  gestureLength,
  type Look,
  lookKeys,
  RISE,
  risen,
  type Stand,
  seatTogether,
} from './motion'
import { FELT, RAIL } from './rig'

export interface Seat {
  index: number
  id: StylisedId
  x: number
  z: number
  /** Rotation about Y that turns +Z, a character's forward, to the table. */
  facing: number
  /** Where the holder for this player's drink is let into the rail, in their own frame, if they have one. */
  drink: { x: number; z: number } | null
}

/**
 * How the carriage is set for one size of table. It is always the same table, a full-ring oval with
 * ten places: the conductor in the middle of the far side, the viewer across from him in the
 * middle of the near one, and everybody else spread evenly along the rail between them. Nine
 * players fill it; fewer sit further apart.
 */
export interface Layout {
  others: number
  table: { rx: number; rz: number }
  seats: readonly Seat[]
}

/** Who is in the carriage when no table says: the workbench's own hand is written for these. */
const REGULARS: Readonly<Record<number, readonly StylisedId[]>> = {
  8: ['okoro', 'rafa', 'marlowe', 'ines', 'wren', 'sato', 'noor', 'dolores'],
  7: ['okoro', 'rafa', 'marlowe', 'ines', 'wren', 'sato', 'dolores'],
  6: ['okoro', 'marlowe', 'ines', 'wren', 'sato', 'dolores'],
  5: ['okoro', 'marlowe', 'ines', 'wren', 'dolores'],
  4: ['okoro', 'marlowe', 'wren', 'dolores'],
  3: ['okoro', 'marlowe', 'wren'],
  2: ['marlowe', 'wren'],
  1: ['marlowe'],
}

/**
 * Who has turned up at one table: the whole cast in an order of that room's own. A seat is the same
 * person for everybody who can see it, and two rooms are rarely the same evening.
 */
export function companyOf(room: string): readonly StylisedId[] {
  let seed = 2166136261
  for (let i = 0; i < room.length; i++) seed = Math.imul(seed ^ room.charCodeAt(i), 16777619)
  const company: StylisedId[] = [...CAST_IDS]
  for (let i = company.length - 1; i > 0; i--) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5
    const j = ((seed ^ (seed >>> 13)) >>> 0) % (i + 1)
    const [a, b] = [company[i], company[j]]
    if (a === undefined || b === undefined) continue
    company[i] = b
    company[j] = a
  }
  return company
}

const OVAL = { rx: 1.32, rz: 0.95 }

/**
 * The angles of a side's chairs from the conductor, evenly far apart along the line their hands
 * rest on, with the viewer's place one more step beyond the last. Even angles would not do: an
 * oval turns fastest at its ends, and neighbours there would sit with their hands on top of
 * each other's.
 */
function around(table: Layout['table'], chairs: number): readonly number[] {
  const [rx, rz] = [table.rx - 0.1, table.rz - 0.1]
  const run = [0]
  for (let d = 1; d <= 180; d++) {
    const a = ((d - 0.5) * Math.PI) / 180
    run.push((run[d - 1] ?? 0) + Math.hypot(Math.cos(a) * rx, Math.sin(a) * rz))
  }
  const whole = run[180] ?? 0
  return Array.from({ length: chairs }, (_, i) => {
    const want = (whole * (i + 1)) / (chairs + 1)
    const d = Math.max(
      1,
      run.findIndex((far) => far >= want - 1e-9),
    )
    const [near, far] = [run[d - 1] ?? 0, run[d] ?? 0]
    return d - 1 + (want - near) / (far - near)
  })
}

export function layoutFor(count: number, company?: readonly StylisedId[]): Layout {
  const others = Math.max(1, Math.min(HERO, Math.round(count)))
  const table = OVAL
  const left = Math.ceil(others / 2)
  const angles = [
    ...around(table, left)
      .map((a) => 90 + a)
      .reverse(),
    ...around(table, others - left).map((a) => 90 - a),
  ]
  const who = company ?? REGULARS[others] ?? CAST_IDS
  const seats: Seat[] = angles.map((degrees, index) => {
    const a = (degrees * Math.PI) / 180
    const [ex, ez] = [Math.cos(a) * table.rx, -Math.sin(a) * table.rz]
    // Square to the rail where they sit, not to the table's centre: the table is an oval.
    let [nx, nz] = [ex / table.rx ** 2, ez / table.rz ** 2]
    const n = Math.hypot(nx, nz)
    nx /= n
    nz /= n
    return {
      index,
      id: who[index] ?? 'sato',
      x: ex + nx * 0.42,
      z: ez + nz * 0.42,
      facing: Math.atan2(-nx, -nz),
      drink: null,
    }
  })
  for (const seat of seats) seat.drink = holderAt(seat, table, -(CUPS[others]?.[seat.index] ?? CUP))
  return { others, table, seats }
}

/**
 * How far to each player's right their drink is, by chair from the viewer's left. An even table has
 * the same gap between any two people, so everybody has room for one; only at the fullest tables
 * does it have to be let in more exactly. Found by searching the rail against every arm of every
 * member of the cast in every chair, through a whole hand.
 */
const CUP = 0.4
const CUPS: Readonly<Record<number, readonly number[]>> = {
  7: [0.35, 0.38, 0.4, 0.42, 0.4, 0.4, 0.4],
  8: [0.35, 0.38, 0.4, 0.42, 0.37, 0.39, 0.37, 0.36],
}

/**
 * Where a cigar has been left burning on the rail: the angle round the table from its right-hand
 * end, in degrees, the viewer's own side being 180 to 360. This and CATS are the two gaps that hold
 * nobody's drink, by the viewer's right hand and the conductor's, and no arm comes near either at any size.
 */
const ASHES = [286]
/** The other is the cat's, when he comes to the table. */
const CATS = 106

/** Every cigar at the table as it is set now: on the crest of the rail, the lit end inward. */
export const ashAt = (): { at: Spot; turn: number }[] => crestAt(ASHES)
export const catAt = (): Spot => crestAt([CATS])[0]?.at ?? [0, RAIL.top, -TABLE.rz]

function crestAt(angles: readonly number[]): { at: Spot; turn: number }[] {
  const { rx, rz } = LAYOUT.table
  const crest = 0.42 - (RAIL.near + RAIL.far) / 2
  return angles.map((degrees) => {
    const a = (degrees * Math.PI) / 180
    const [ex, ez] = [Math.cos(a) * rx, -Math.sin(a) * rz]
    const [nx, nz] = [ex / rx ** 2, ez / rz ** 2]
    const n = Math.hypot(nx, nz)
    return {
      at: [ex + (nx / n) * crest, RAIL.top, ez + (nz / n) * crest],
      turn: Math.atan2(-nz, nx) + 0.5,
    }
  })
}

/** The place on the crest of the rail this far to a sitter's left, in their own frame. */
function holderAt(seat: Seat, table: Layout['table'], left: number): { x: number; z: number } {
  const [c, d] = [Math.cos(seat.facing), Math.sin(seat.facing)]
  const from = Math.atan2(seat.z / table.rz, seat.x / table.rx)
  const crest = 0.42 - (RAIL.near + RAIL.far) / 2
  let best = { x: 0, z: 0 }
  let miss = Number.POSITIVE_INFINITY
  for (let a = from - 0.8; a <= from + 0.8; a += 0.002) {
    const [ex, ez] = [Math.cos(a) * table.rx, Math.sin(a) * table.rz]
    const [nx, nz] = [ex / table.rx ** 2, ez / table.rz ** 2]
    const n = Math.hypot(nx, nz)
    const [dx, dz] = [ex + (nx / n) * crest - seat.x, ez + (nz / n) * crest - seat.z]
    const x = dx * c - dz * d
    if (Math.abs(x - left) >= miss) continue
    miss = Math.abs(x - left)
    best = { x, z: dx * d + dz * c }
  }
  return best
}

/** The viewer's place. Every other place is a chair, numbered from the viewer's left. */
export const HERO = 8

/*
 * The carriage as it is set now. These are live bindings: every reader sees the table that
 * arrange() last set, so the room must be built again (the venue keys it) when the size changes.
 */
export let LAYOUT: Layout = layoutFor(6)
export let TABLE = LAYOUT.table
export let SEATS: readonly Seat[] = LAYOUT.seats
/** The conductor, square to the middle of the far side, closer to the rail than a player. */
export let DEALER = { x: 0, z: -(TABLE.rz + 0.31), facing: 0 }
/** Where a card leaves his right hand. */
export let SHOE: Spot = [-0.05, FELT + 0.045, DEALER.z + 0.66]
/** Where thrown-in cards end up, and burned ones with them: under his right hand, clear of bets and pot. */
export let MUCK: Spot = [-0.21, FELT, DEALER.z + 0.63]
/** The viewer, straight across from the conductor. */
export let HERO_AT = { x: 0, z: TABLE.rz + 0.42, facing: Math.PI }

/** Tells everybody who is beside them, so that no two neighbours shift together or sit alike. */
const acquaint = () => seatTogether(SEATS.map((seat) => STYLISED_CAST[seat.id].manner))
acquaint()

/** Sets the carriage for a table of this many besides the viewer, and says who they are. Returns what it set. */
export function arrange(others: number, company?: readonly StylisedId[]): Layout {
  const next = layoutFor(others, company)
  if (
    LAYOUT.others === next.others &&
    next.seats.every((seat, i) => seat.id === LAYOUT.seats[i]?.id)
  )
    return LAYOUT
  LAYOUT = next
  TABLE = LAYOUT.table
  SEATS = LAYOUT.seats
  acquaint()
  DEALER = { x: 0, z: -(TABLE.rz + 0.31), facing: 0 }
  SHOE = [-0.05, FELT + 0.045, DEALER.z + 0.66]
  MUCK = [-0.21, FELT, DEALER.z + 0.63]
  HERO_AT = { x: 0, z: TABLE.rz + 0.42, facing: Math.PI }
  return LAYOUT
}

/** The order the cards go round in: from the conductor's left, past the viewer, and back to his right. */
export function dealOrder(place: number): number {
  const right = SEATS.length - Math.ceil(SEATS.length / 2)
  if (place === HERO) return right
  const left = SEATS.length - right
  return place >= left ? place - left : right + 1 + place
}

export type Spot = readonly [x: number, y: number, z: number]

/** A place given in a sitter's own frame, in the room's. */
export function fromSeat(seat: number, x: number, y: number, z: number): Spot {
  const s = seat === HERO ? HERO_AT : (SEATS[seat] ?? HERO_AT)
  const c = Math.cos(s.facing)
  const d = Math.sin(s.facing)
  return [s.x + x * c + z * d, y, s.z - x * d + z * c]
}

/** Where a seat keeps its things: matched to where the gestures put the hands. */
export const PLACE = {
  stack: { x: -0.21, z: 0.62 },
  bet: { x: -0.12, z: 0.785 },
  cards: { x: 0.0, z: 0.625 },
}
/** Beyond the board from the chair, so a deep pot never stands in front of a card. */
export const POT: Spot = [-0.15, FELT, -0.19]
export const BOARD_PITCH = 0.14
export const BOARD = [-2, -1, 0, 1, 2].map((i): Spot => [i * BOARD_PITCH, FELT, 0.02])

export type Act =
  | { at: number; kind: 'deal'; places?: readonly number[] }
  | { at: number; kind: 'board'; from: number; count: number }
  | { at: number; kind: 'turn'; seat: number }
  | { at: number; kind: 'check' | 'fold'; seat: number }
  /** `big` when it is a good part of what they had in front of them. */
  | { at: number; kind: 'bet' | 'allin'; seat: number; amount: number; big?: boolean }
  | { at: number; kind: 'gather' }
  | { at: number; kind: 'reveal'; seat: number }
  /** Without an amount, the whole of the middle. */
  | { at: number; kind: 'win'; seat: number; big: boolean; amount?: number }
  /** `to` is who it is meant for: they get looked at, and they look back. */
  | { at: number; kind: 'mood'; seat: number; gesture: GestureName; to?: number }
  /** The viewer holding up the corners of their own cards, for as long as they like. */
  | { at: number; kind: 'look'; seat: number; until: number }

/**
 * A whole hand, chosen to use every part of the performance.
 *
 * Amounts are what each action puts in, so the stacks, the bets and the pot always add up to
 * what the table started with; stage.test.ts holds it to that.
 */
/** By place: the six chairs, two empty places a nine-seat table would fill, and the viewer. */
export const DEMO_STACKS = [18_500, 24_000, 41_250, 9_750, 26_300, 15_200, 0, 0, 20_000]
export const DEMO_HAND: readonly Act[] = [
  { at: 0.2, kind: 'bet', seat: 4, amount: 50 },
  { at: 0.5, kind: 'bet', seat: 5, amount: 100 },
  { at: 1.6, kind: 'deal' },
  { at: 5, kind: 'look', seat: HERO, until: 6.4 },
  { at: 5.3, kind: 'mood', seat: 4, gesture: 'peek' },
  { at: 6.3, kind: 'mood', seat: 0, gesture: 'peek' },
  { at: 6.6, kind: 'mood', seat: 1, gesture: 'peek' },
  { at: 7.0, kind: 'mood', seat: 3, gesture: 'peek' },
  { at: 7.4, kind: 'mood', seat: 2, gesture: 'peek' },
  { at: 8.0, kind: 'mood', seat: 5, gesture: 'peek' },
  { at: 6.6, kind: 'turn', seat: HERO },
  { at: 8.2, kind: 'bet', seat: HERO, amount: 100 },
  { at: 9.0, kind: 'turn', seat: 0 },
  { at: 10.0, kind: 'fold', seat: 0 },
  { at: 11.6, kind: 'turn', seat: 1 },
  { at: 12.8, kind: 'bet', seat: 1, amount: 300 },
  { at: 15.2, kind: 'turn', seat: 2 },
  { at: 16.2, kind: 'bet', seat: 2, amount: 300 },
  { at: 18.4, kind: 'turn', seat: 3 },
  { at: 19.0, kind: 'bet', seat: 3, amount: 300 },
  { at: 20.9, kind: 'turn', seat: 4 },
  { at: 22.2, kind: 'fold', seat: 4 },
  { at: 23.8, kind: 'turn', seat: 5 },
  { at: 24.8, kind: 'fold', seat: 5 },
  { at: 25.8, kind: 'turn', seat: HERO },
  { at: 26.8, kind: 'bet', seat: HERO, amount: 200 },
  { at: 28.4, kind: 'gather' },
  { at: 29.6, kind: 'board', from: 0, count: 3 },
  { at: 32.7, kind: 'turn', seat: HERO },
  { at: 33.3, kind: 'check', seat: HERO },
  { at: 33.5, kind: 'turn', seat: 1 },
  { at: 34, kind: 'check', seat: 1 },
  { at: 34.3, kind: 'turn', seat: 2 },
  { at: 35.4, kind: 'bet', seat: 2, amount: 750 },
  { at: 37.8, kind: 'turn', seat: 3 },
  { at: 38.4, kind: 'bet', seat: 3, amount: 750 },
  { at: 39.6, kind: 'turn', seat: HERO },
  { at: 40.4, kind: 'fold', seat: HERO },
  { at: 40.6, kind: 'turn', seat: 1 },
  { at: 41.4, kind: 'mood', seat: 1, gesture: 'think' },
  { at: 45.6, kind: 'fold', seat: 1 },
  { at: 47.8, kind: 'gather' },
  { at: 49.2, kind: 'board', from: 3, count: 1 },
  { at: 51.5, kind: 'turn', seat: 2 },
  { at: 52.6, kind: 'check', seat: 2 },
  { at: 54.2, kind: 'turn', seat: 3 },
  { at: 55.8, kind: 'allin', seat: 3, amount: 8700 },
  { at: 60.4, kind: 'turn', seat: 2 },
  { at: 61.0, kind: 'mood', seat: 2, gesture: 'think' },
  { at: 62.4, kind: 'mood', seat: 2, gesture: 'peek' },
  { at: 65.8, kind: 'bet', seat: 2, amount: 8700, big: true },
  { at: 68.6, kind: 'gather' },
  { at: 69.8, kind: 'reveal', seat: 3 },
  { at: 71.4, kind: 'reveal', seat: 2 },
  { at: 74.4, kind: 'board', from: 4, count: 1 },
  { at: 77.4, kind: 'win', seat: 3, big: true },
  { at: 77.8, kind: 'mood', seat: 2, gesture: 'lose' },
  { at: 78.4, kind: 'mood', seat: 0, gesture: 'nod' },
]
export const DEMO_LENGTH = 85
/** The viewer's own two, which only the viewer's client is ever sent. */
export const DEMO_OWN: readonly [string, string] = ['Ah', 'Jc']
export const DEMO_BOARD = ['Qh', '8s', '3d', 'Kc', '9h']
export const DEMO_SHOWN: Readonly<Record<number, readonly [string, string]>> = {
  3: ['Jh', 'Th'],
  2: ['Ks', 'Kd'],
}

/** The viewer's own is 1: what they do starts when they do it. */
export const tempo = (seat: number) =>
  seat === HERO ? 1 : STYLISED_CAST[SEATS[seat]?.id ?? 'sato'].manner.tempo

/** What a player does to put chips in: a push, or a push that means it. */
export const pushOf = (act: { kind: 'bet' | 'allin'; big?: boolean }) =>
  act.kind === 'bet' && act.big === true ? 'betBig' : act.kind

/** When a hand closes on and lets go of what an act moves. */
export function contact(act: Act): { grip: number; release: number } {
  if (
    act.kind === 'bet' ||
    act.kind === 'allin' ||
    act.kind === 'fold' ||
    act.kind === 'reveal' ||
    act.kind === 'win'
  ) {
    const t =
      CONTACT[act.kind === 'bet' ? pushOf({ kind: 'bet', big: act.big === true }) : act.kind]
    // The big win is a celebration first; the chips come in with the second half of it.
    const wait = act.kind === 'win' && act.big ? 3 : 0
    return {
      grip: act.at + wait + t.grip / tempo(act.seat),
      release: act.at + wait + t.release / tempo(act.seat),
    }
  }
  return { grip: act.at, release: act.at + 0.8 }
}

/** When the cards on the table are drawn in after a hand, or null while nobody has won it. */
export function drawnInAt(hand: readonly Act[]): number | null {
  const deal = hand.findLast((act) => act.kind === 'deal')
  const dealt = deal?.at ?? Number.NEGATIVE_INFINITY
  const wins = hand.filter((act) => act.kind === 'win' && act.at >= dealt)
  const first = wins[0]
  if (first === undefined) return null
  // Not before the pot is where it is going; and if cards were shown, not before they have been read.
  const shown = (act: Act) => act.kind === 'reveal' && act.at >= dealt && act.at <= first.at
  const read = hand.some(shown) ? 2.6 : 1.5
  return Math.max(first.at + read, ...wins.map((act) => contact(act).release + 0.25))
}

/** He watches whoever is to act, the board when it comes, and his own hands when they are full. */
export function dealerLooks(hand: readonly Act[]): Look[] {
  const looks: Look[] = [{ at: -1, yaw: 0, pitch: 8 }]
  const toward = (at: number, point: Spot) => {
    const [dx, dy, dz] = [point[0] - DEALER.x, point[1] - 1.24, point[2] - DEALER.z]
    const yaw = Math.atan2(dx, dz) * (180 / Math.PI)
    looks.push({
      at,
      yaw: Math.max(-70, Math.min(70, yaw)),
      pitch: -Math.atan2(dy, Math.hypot(dx, dz)) * (180 / Math.PI),
    })
  }
  const stands = standing(hand)
  const face = (at: number, whose: number) => toward(at, faceOf(whose, upAt(stands.get(whose), at)))
  for (const [who, times] of stands) for (const { up } of times) face(up + 0.45, who)
  for (const act of hand) {
    if (act.kind === 'turn') face(act.at + 0.15, act.seat)
    else if (act.kind === 'board') toward(act.at, [0, FELT, 0.02])
    else if (act.kind === 'gather' || act.kind === 'deal') toward(act.at, [0, FELT, -0.3])
    else if (act.kind === 'win') face(act.at + 0.2, act.seat)
  }
  const drawn = drawnInAt(hand)
  if (drawn !== null) toward(drawn - 0.15, [0, FELT, -0.3])
  return looks.sort((a, b) => a.at - b.at)
}

/**
 * When somebody is on their feet: from having pushed everything in to knowing how it ended. It
 * follows from the all-in alone, which everybody has seen, so it says nothing about their cards.
 */
export function standsFor(seat: number, hand: readonly Act[]): Stand[] {
  const stands: Stand[] = []
  hand.forEach((act, i) => {
    if (act.kind !== 'allin' || act.seat !== seat) return
    const up = seat === HERO ? contact(act).release + 0.6 : contact(act).release + 0.9
    const end = hand.slice(i + 1).find((next) => next.kind === 'win' || next.kind === 'deal')
    let down = Number.POSITIVE_INFINITY
    if (end?.kind === 'deal') down = end.at
    // A winner cheers first, if it was worth cheering, and sits down to take the chips in.
    else if (end?.kind === 'win') down = end.at + (end.seat !== seat ? 0.9 : end.big ? 1.9 : 0)
    // The conductor is on the left of everybody on the viewer's left.
    const room = (SEATS[seat]?.x ?? 0) < DEALER.x ? 'r' : 'l'
    const beaten = end?.kind === 'win' && end.seat !== seat
    if (down > up) stands.push({ up, down, room, beaten })
  })
  return stands
}

/**
 * A long reach at a full table goes through the next chair's elbow room, and so does getting up or
 * sitting down at any, so whoever sits there draws the near arm in for it.
 */
function roomFor(seat: number, act: Act): Beat[] {
  if (act.kind !== 'bet' && act.kind !== 'allin' && act.kind !== 'win') return []
  if (act.seat === HERO || Math.abs(act.seat - seat) !== 1) return []
  if (LAYOUT.others <= 6 && act.kind !== 'allin' && !(act.kind === 'win' && act.big)) return []
  // The conductor sits between the two either side of him and gives way himself. For an all-in or a
  // pot he gives way far enough that whoever is on his other side has to as well.
  const [mine, theirs] = [SEATS[seat]?.x ?? 0, SEATS[act.seat]?.x ?? 0]
  if (act.kind === 'bet' && mine < DEALER.x !== theirs < DEALER.x) return []
  const left = act.seat > seat
  // With a drink right in front of them the hands stay put, and only the body goes.
  const penned = (SEATS[seat]?.drink?.x ?? -1) > -0.1
  const gesture = penned ? (left ? 'shyL' : 'shyR') : left ? 'yieldL' : 'yieldR'
  const times =
    act.kind === 'win'
      ? act.big
        ? [act.at + 1.6, act.at + 3.3]
        : [act.at + 0.3]
      : act.kind === 'allin'
        ? [contact(act).grip - 0.45, contact(act).grip + 1.6]
        : [contact(act).grip - 0.45]
  return times.map((at) => ({ at, gesture }))
}

export function beatsFor(seat: number, hand: readonly Act[]): Beat[] {
  const beats: Beat[] = []
  for (const act of hand) {
    if (!('seat' in act)) continue
    if (act.seat !== seat) {
      beats.push(...roomFor(seat, act))
      continue
    }
    if (act.kind === 'mood') beats.push({ at: act.at, gesture: act.gesture })
    else if (act.kind === 'look')
      beats.push({ at: act.at, gesture: 'peek', keys: lookKeys(act.until - act.at) })
    else if (act.kind === 'win') {
      beats.push({ at: act.at, gesture: act.big ? 'winBig' : 'win' })
      if (act.big) beats.push({ at: act.at + 3, gesture: 'win' })
    } else if (act.kind === 'bet') beats.push({ at: act.at, gesture: act.big ? 'betBig' : 'bet' })
    else if (act.kind !== 'turn') beats.push({ at: act.at, gesture: act.kind })
  }
  return beats
}

/** The angles from a sitter's eyes to a point in the room. */
export function angleTo(seat: number, point: Spot): { yaw: number; pitch: number } {
  const s = seat === HERO ? HERO_AT : SEATS[seat]
  if (s === undefined) return { yaw: 0, pitch: 0 }
  const [dx, dy, dz] = [point[0] - s.x, point[1] - 1.22, point[2] - s.z]
  let yaw = Math.atan2(dx, dz) - s.facing
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  const deg = 180 / Math.PI
  return {
    yaw: Math.max(-72, Math.min(72, yaw * deg)),
    pitch: -Math.atan2(dy, Math.hypot(dx, dz)) * deg,
  }
}

const faceOf = (seat: number, up = 0): Spot =>
  seat === HERO
    ? [HERO_AT.x, 1.22 + up * RISE, HERO_AT.z]
    : [SEATS[seat]?.x ?? 0, 1.2 + up * RISE, SEATS[seat]?.z ?? 0]

/** Who has gone all in, and when each of them was on their feet. */
const standing = (hand: readonly Act[]) =>
  new Map(
    hand.flatMap((act) =>
      act.kind === 'allin' ? [[act.seat, standsFor(act.seat, hand)] as const] : [],
    ),
  )
/** How far out of its chair each place is at a moment, 0 to 1. */
export function risenAt(hand: readonly Act[]): (place: number, t: number) => number {
  const stands = standing(hand)
  return (place, t) => risen(stands.get(place) ?? [], t)
}
/** Up, or on the way up, at a moment. */
const upAt = (stands: readonly Stand[] = [], t: number) =>
  stands.some(({ up, down }) => t >= up && t < down) ? 1 : 0

/** Past the glass, over the head of whoever sits there. */
const OUTSIDE: readonly Spot[] = [
  [-1.6, 1.5, -4],
  [1.6, 1.5, -4],
]

/** Everybody watches the action, each a beat later than the last and not always the same part of it. */
export function looksFor(seat: number, hand: readonly Act[]): Look[] {
  const looks: Look[] = [{ at: -1, ...angleTo(seat, [0, 0.9, 0]) }]
  const stands = standing(hand)
  // From where their own eyes are: somebody standing looks down at the cards, and at the seated.
  const add = (at: number, [x, y, z]: Spot) =>
    looks.push({ at, ...angleTo(seat, [x, y - upAt(stands.get(seat), at) * RISE, z]) })
  const face = (at: number, whose: number) => add(at, faceOf(whose, upAt(stands.get(whose), at)))
  // What was only ever going to happen if nothing else did: gone the moment the table moves on.
  const acted = hand.flatMap((act) => (act.kind === 'mood' || act.kind === 'look' ? [] : [act.at]))
  const idle = (since: number, at: number) =>
    !acted.some((moment) => moment > since && moment <= at)
  // Whoever last put chips in, as everybody saw.
  const lastIn = (before: number) =>
    hand.findLast((act) => (act.kind === 'bet' || act.kind === 'allin') && act.at < before)
  // Somebody gets up, and most of the table looks up with them; and down again after.
  for (const [who, times] of stands)
    for (const { up, down } of times) {
      if (who === seat || chance(seat * 5.1 + 2, Math.round(up * 10)) > 0.8) continue
      const late = 0.3 + chance(seat * 2.3 + 7, Math.round(up)) * 0.4
      face(up + late, who)
      if (Number.isFinite(down)) face(down + late, who)
    }
  for (const act of hand) {
    // Nobody stares at somebody reading their cards.
    if (act.kind === 'look') continue
    const late = 0.12 + ((seat * 37 + Math.floor(act.at * 10)) % 10) * 0.045
    if (act.kind === 'board') {
      // The card as it lands, and then, for some, whoever has been doing the betting.
      add(act.at + late, BOARD[act.from + act.count - 1] ?? [0, FELT, 0])
      const rival = lastIn(act.at)
      const at = act.at + late + 1.7 + chance(seat * 4.3 + 5, Math.round(act.at * 10)) * 0.9
      if (rival !== undefined && 'seat' in rival && rival.seat !== seat && idle(act.at, at))
        if (chance(seat * 6.1 + 3, Math.round(act.at * 10)) < 0.55) face(at, rival.seat)
    } else if (act.kind === 'gather') add(act.at + late, POT)
    else if (act.kind === 'deal')
      add(act.at + late, fromSeat(seat, PLACE.cards.x, FELT, PLACE.cards.z))
    else if (act.kind === 'reveal') add(act.at + late + 0.4, fromSeat(act.seat, 0, FELT, 0.75))
    else if (act.kind === 'mood') {
      if (act.to === undefined) continue
      if (act.seat === seat) face(act.at + 0.1, act.to)
      else if (act.to === seat) face(act.at + late * 0.5, act.seat)
      else if (act.gesture === 'laugh' || act.gesture === 'chat')
        face(act.at + late + 0.2, act.seat)
    } else if (act.seat !== seat) {
      // Nobody at a table all looks at the same thing: some watch the chips, some the player, and
      // now and then somebody looks down at what they are holding instead.
      const mind = chance(seat * 3.7 + 1, Math.round(act.at * 10))
      if (act.kind === 'bet' || act.kind === 'allin') {
        if (mind < 0.6 || act.kind === 'allin')
          add(act.at + late + 0.25, fromSeat(act.seat, PLACE.bet.x, FELT, PLACE.bet.z))
        if (mind > 0.25) face(contact(act).release + 0.35 + late, act.seat)
      } else if (act.kind === 'turn' && mind > 0.82)
        add(act.at + late, fromSeat(seat, PLACE.cards.x, FELT, PLACE.cards.z))
      else if (act.kind !== 'turn' || mind > 0.12) face(act.at + late, act.seat)
    } else if (act.kind === 'turn') {
      // Their own decision: the pot or the board, then whoever they would be up against, and back.
      const odd = (seat + Math.floor(act.at)) % 2
      add(act.at, odd ? POT : [0, FELT, 0])
      const rival = lastIn(act.at)
      for (const [i, wait] of [2.4, 4.6, 8.2, 10.8].entries()) {
        const at = act.at + wait + chance(seat * 3.1 + i, Math.round(act.at * 10)) * 0.8
        if (!idle(act.at, at)) break
        if (i % 2 === 0 && rival !== undefined && 'seat' in rival && rival.seat !== seat)
          face(at, rival.seat)
        else add(at, i > 1 === (odd === 1) ? POT : [0, FELT, 0])
      }
    } else if (act.kind === 'bet' || act.kind === 'allin')
      // Then to whoever acts next: the chair on the left, and from the last chair, the viewer.
      face(contact(act).release + 0.3, seat + 1 < SEATS.length ? seat + 1 : HERO)
    // Somebody takes their time, and nobody stares at them for all of it: the pot, the board or the
    // night outside for a couple of seconds, and back to see if they have made up their mind.
    if (act.kind === 'turn' && act.seat !== seat)
      for (let k = 0; k < 4; k++) {
        const luck = (n: number) => chance(seat * 7.7 + n, Math.round(act.at * 10) + k)
        const at = act.at + 3.2 + k * 5.2 + luck(1) * 2
        if (!idle(act.at, at)) break
        const where = luck(2)
        const out = OUTSIDE[luck(3) < 0.5 ? 0 : 1]
        if (where < 0.4) add(at, POT)
        else if (where < 0.75 || out === undefined) add(at, [0, FELT, 0])
        else add(at, out)
        const back = at + 1.5 + luck(4) * 1.1
        if (idle(act.at, back)) face(back, act.seat)
      }
  }
  return looks.sort((a, b) => a.at - b.at)
}

/**
 * What the table says to itself between the cards.
 *
 * Only what everybody saw goes in: who folded, who won, how big it was. Nobody reacts to a
 * card they have not been shown, so nothing here can tell the viewer more than the felt does.
 */
export function banter(acts: readonly Act[]): Act[] {
  const PLAYERS = SEATS.length
  const out: Act[] = []
  const busy = new Map<number, number>()
  const free = (seat: number, at: number, length: number) => {
    if ((busy.get(seat) ?? Number.NEGATIVE_INFINITY) > at) return false
    busy.set(seat, at + length)
    return true
  }
  const hands = acts.filter((act) => act.kind === 'deal')
  // Nothing during a deal and the peeks that follow it: everybody is busy with their own cards.
  const quiet = (at: number) => hands.some((deal) => at > deal.at - 0.5 && at < deal.at + 4.5)
  const pick = (n: number, k: number) => Math.floor(chance(n * 7.13, k) * PLAYERS)
  const say = (at: number, seat: number, to: number, gesture: GestureName, reply: GestureName) => {
    if (seat === to || seat >= PLAYERS || to >= PLAYERS || quiet(at) || quiet(at + 3)) return
    if (!free(seat, at, gestureLength(gesture)) || !free(to, at + 0.35, gestureLength(reply)))
      return
    out.push(
      { at, kind: 'mood', seat, gesture, to },
      { at: at + 0.35, kind: 'mood', seat: to, gesture: reply, to: seat },
    )
  }
  for (const act of acts) {
    if ('seat' in act && act.kind !== 'mood')
      busy.set(act.seat, Math.max(busy.get(act.seat) ?? 0, act.at + actLength(act)))
    const n = Math.round(act.at * 10)
    if (act.kind === 'fold' && act.seat < PLAYERS && chance(n, 1) < 0.28) {
      const near = (act.seat + (chance(n, 2) < 0.5 ? 1 : PLAYERS - 1)) % PLAYERS
      say(act.at + 2.6, act.seat, near, 'chat', 'listen')
    } else if (act.kind === 'allin') {
      // Everything in the middle: whoever sits either side of it leans in to see. At a full table
      // those two are giving way to it, and it is the next pair along who lean.
      const along = LAYOUT.others > 6 ? 2 : 1
      for (const [i, step] of [along, PLAYERS - along].entries()) {
        const near = act.seat < PLAYERS ? (act.seat + step) % PLAYERS : i * (PLAYERS - 1)
        const at = act.at + 1.5 + 0.35 * i + 0.4 * chance(n, 7 + i)
        if (near !== act.seat && free(near, at, gestureLength('watch')))
          out.push({ at, kind: 'mood', seat: near, gesture: 'watch' })
      }
    } else if (act.kind === 'win' && act.seat < PLAYERS) {
      // A big pot gets a laugh from one side of the table and a wince from the other.
      const a = (act.seat + 1 + pick(n, 3)) % PLAYERS
      const b = (a + 2) % PLAYERS
      const at = act.at + (act.big ? 3.4 : 2.2)
      if (a !== act.seat && free(a, at, gestureLength('scoff')))
        out.push({ at, kind: 'mood', seat: a, gesture: act.big ? 'nod' : 'scoff', to: act.seat })
      if (act.big && b !== act.seat && free(b, at + 0.3, gestureLength('wince')))
        out.push({ at: at + 0.3, kind: 'mood', seat: b, gesture: 'wince', to: act.seat })
      if (!act.big && chance(n, 4) < 0.6) say(act.at + 5.2, pick(n, 5), pick(n, 6), 'chat', 'laugh')
    }
  }
  return out
}

export const actLength = (act: Act): number =>
  'seat' in act && act.kind !== 'turn'
    ? act.kind === 'look'
      ? act.until - act.at + 0.9
      : act.kind === 'mood'
        ? gestureLength(act.gesture)
        : act.kind === 'win'
          ? 6
          : gestureLength(act.kind === 'bet' && act.big ? 'betBig' : act.kind)
    : 1
