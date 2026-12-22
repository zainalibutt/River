/**
 * How every card leaves the conductor's hands.
 *
 * Four different jobs, each with its own shape: the two cards everybody is pitched, and then a
 * flop, a turn and a river, each behind a burned card. One set of times says where a card is, what
 * his hands are doing and what it sounds like, so the three can never drift apart.
 */

import type { Beat, Keys, Pose } from './motion'
import { FELT } from './rig'
import {
  type Act,
  BOARD,
  contact,
  DEALER,
  dealOrder,
  fromSeat,
  HERO,
  HERO_AT,
  MUCK,
  PLACE,
  SEATS,
  type Spot,
} from './stage'

/** Every gesture of his starts this long before the act it belongs to. */
export const LEAD = 0.35
/** How long a pitched card is in the air, and how long it slides once it is down. */
export const FLIGHT = 0.45

/** Seconds from one pitched card to the next: brisk, and never so fast at a full table that it blurs. */
export const pitchEvery = (): number => Math.min(0.19, 2.8 / (2 * (SEATS.length + 1)))

/** When a place's first or second card leaves his fingers, from the start of the deal. */
export const pitchedAt = (place: number, round: number): number =>
  (dealOrder(place) + round * (SEATS.length + 1)) * pitchEvery() + (round > 0 ? 0.12 : 0)

/** When somebody has both of theirs, and can look. */
export const servedAt = (deal: number, place: number): number =>
  deal + pitchedAt(place, 1) + FLIGHT + 0.12

export type Street = 'flop' | 'turn' | 'river'
export const streetOf = (from: number): Street =>
  from < 3 ? 'flop' : from === 3 ? 'turn' : 'river'

/** Seconds from the act. */
interface Timing {
  /** The first card is taken off the deck, and each after it. */
  lay: number
  each: number
  /** Turned over, from and to. */
  turn: number
  turned: number
  /** Sent to the middle, each a little after the last, and how long that takes. */
  out: number
  fan: number
  glide: number
  /** The last of it is still. */
  done: number
}

export const BURN = 0.32
export const LAY = 0.24
export const STREET: Readonly<Record<Street, Timing>> = {
  // Three down in a pile, turned over as one, and spread.
  flop: { lay: 0.44, each: 0.2, turn: 1.2, turned: 1.56, out: 1.6, fan: 0.07, glide: 0.52, done: 2.3 },
  // One, turned as it goes: over in a moment.
  turn: { lay: 0.46, each: 0, turn: 0.84, turned: 1.2, out: 0.98, fan: 0, glide: 0.52, done: 1.54 },
  // One, and a finger kept on it. Nobody at the table breathes. Then over, slowly.
  river: { lay: 0.5, each: 0, turn: 1.55, turned: 2.02, out: 1.96, fan: 0, glide: 0.56, done: 2.56 },
} // biome-ignore format: a street a line

/** Where he puts them down before they are turned: in the clear beside the pot, for everybody to see. */
export const front = (): Spot => [0.1, FELT, DEALER.z + 0.76]
/** The top of the deck as he holds it. */
const deck = (): Spot => [0.075, FELT + 0.05, DEALER.z + 0.6]
/** Burned cards go where the folded ones do. */
const burned = (): Spot => MUCK
export const deckTop = deck

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}
const between = (t: number, from: number, to: number) => ease((t - from) / (to - from))
/** Thrown, and slowed by the felt. */
const slid = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3
const mix = (a: Spot, b: Spot, k: number, lift = 0): Spot => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k + Math.sin(Math.PI * k) * lift,
  a[2] + (b[2] - a[2]) * k,
]

/** How long a card that has just come down takes to lie quite flat. */
const SPRING = 0.3
/** The give in a card that has just come down: up in the middle, and less each time. */
const sprung = (since: number) =>
  since <= 0 || since >= SPRING + FLIGHT * 0.28
    ? 0
    : 0.3 * Math.abs(Math.sin(since * 21)) * (1 - since / (SPRING + FLIGHT * 0.28)) ** 2

export interface Dealt {
  at: Spot
  yaw: number
  flip: number
  /** How far it is sprung, its middle above its ends; under nothing, the other way. */
  bow?: number
  /** How far it leans, in radians about the room's own two level axes. */
  tip?: readonly [number, number]
  /** In his fingers: how far along, and where the card would be without them. */
  held?: { k: number; middle: Spot }
}

/** A card pitched to a place: up off the deck, flat and spinning, down short, and a slide home. */
export function pitched(home: Spot, facing: number, since: number): Dealt {
  const k = slid(since / FLIGHT)
  const [from, to] = [deck(), home]
  const far = Math.max(0.01, Math.hypot(to[0] - from[0], to[2] - from[2]))
  // It rides on the air with its leading edge up, and lies down as that runs out from under it.
  const air = Math.sin(Math.PI * Math.min(1, k * 1.04) ** 1.5)
  const nose = 0.2 * air
  return {
    at: mix(from, to, k, 0.03 * (1 - k) + 0.022 * air),
    // Two turns in the air, dying away with the slide.
    yaw: facing + (1 - k) * -9,
    flip: 0,
    ...(k < 1 || since < FLIGHT + SPRING ? { bow: 0.8 * air + sprung(since - FLIGHT * 0.72) } : {}),
    ...(nose > 0.001
      ? { tip: [(-nose * (to[2] - from[2])) / far, (nose * (to[0] - from[0])) / far] }
      : {}),
  }
}

/** A board card from the deck to its place, or null while it is still in the deck. */
export function boarded(act: Extract<Act, { kind: 'board' }>, i: number, t: number): Dealt | null {
  const s = STREET[streetOf(act.from)]
  const n = i - act.from
  const since = t - act.at
  const leaves = s.lay + n * s.each
  if (since < leaves) return null
  const flip = between(since, s.turn, s.turned)
  // Turned over as one, the card on the bottom comes out on top.
  const up = FELT + 0.0008 + (n * (1 - flip) + (act.count - 1 - n) * flip) * 0.0013
  const [fx, , fz] = front()
  const pile: Spot = [fx + n * 0.004 * (1 - flip), up, fz + n * 0.002]
  const laid = (since - leaves) / LAY
  if (laid < 1)
    return {
      at: mix(deck(), pile, ease(laid), 0.012),
      yaw: (1 - ease(laid)) * -0.5 + n * 0.02,
      flip: 0,
      held: { k: laid, middle: mix(deck(), pile, ease(laid), 0.012) },
    }
  const out = (since - s.out - n * s.fan) / s.glide
  if (out <= 0)
    return {
      at: pile,
      yaw: n * 0.02 * (1 - flip),
      flip,
      // Bent a little by the fingers that turn it, and it snaps flat.
      ...(flip > 0 && flip < 1 ? { bow: 0.7 * Math.sin(Math.PI * flip) } : {}),
      ...(since > s.turn && since < s.turned
        ? { held: { k: (since - s.turn) / (s.turned - s.turn), middle: pile } }
        : {}),
    }
  const home = BOARD[i] ?? pile
  const k = slid(out)
  const air = Math.sin(Math.PI * k)
  const [, y, z] = mix(pile, [home[0], FELT + 0.0008, home[2]], k, 0.05)
  // The pot stands between him and the first of them: those come down past it, and then across.
  const past = pile[0] - home[0]
  const across = past > 0.15 ? ease(out) ** (past > 0.3 ? 1.4 : 1.1) : k
  const settling = sprung((out - 0.8) * s.glide)
  return {
    at: [pile[0] + (home[0] - pile[0]) * across, y, z],
    yaw: air * (home[0] - pile[0]) * 1.1,
    flip,
    // Its far edge up as it glides, so the lamp runs down its face as it comes to lie flat.
    ...(k < 1
      ? { tip: [-0.3 * air, 0.22 * air * (home[0] - pile[0])], bow: 0.55 * air + settling }
      : settling > 0
        ? { bow: settling }
        : {}),
  }
}

/** How many of the board's cards are face up on the felt. */
export const boardUp = (hand: readonly Act[], t: number): number =>
  hand.reduce(
    (up, act) =>
      act.kind === 'board' && t >= act.at + STREET[streetOf(act.from)].turned
        ? act.from + act.count
        : up,
    0,
  )

/** The card burned before a street, or null before it is. */
export function burnedAt(hand: readonly Act[], nth: number, t: number): Dealt | null {
  const act = hand.filter((a) => a.kind === 'board')[nth]
  if (act === undefined || t < act.at) return null
  const k = Math.min(1, (t - act.at) / BURN)
  const [x, y, z] = burned()
  const under = hand.filter((a) => a.kind === 'fold' && a.at < act.at).length * 2 + nth
  const home: Spot = [x + nth * 0.012, y + 0.001 + under * 0.0013, z + nth * 0.004]
  const at = mix(deck(), home, ease(k), 0.015)
  return {
    at,
    yaw: 0.25 + nth * 0.05,
    flip: 0,
    ...(k < 1 ? { held: { k, middle: at } } : {}),
  }
}

// His hands. A place on the felt, in the offsets a pose is made of: between the thumb and the first
// finger of the right hand, measured on his own resting skeleton.
const PINCH = { x: -0.11, z: 0.56 }
const at = ([x, y, z]: Spot, up: number, more: Partial<Pose> = {}): Partial<Pose> => ({
  rx: x - DEALER.x - PINCH.x,
  ry: y - FELT + up,
  rz: z - DEALER.z - PINCH.z,
  ...more,
})

/** The deck held low in the left hand, the right taking from it. */
export const HELD_DECK = { lx: -0.07, ly: 0.01, lz: 0.12, lr: -55, lp: 8, lc: 0.35, lg: 0.6 }
const over = (more: Partial<Pose> = {}): Partial<Pose> => ({
  ...HELD_DECK,
  ...at([deck()[0], FELT, deck()[2]], 0.03, { rp: 6, rg: 0.85, hp: 9, gp: 10, ...more }),
})

type Timeline = [number, Partial<Pose>][]

/** Two rounds, each card with its own throw: the wrist goes to the chair it is meant for, and the eyes first. */
export function dealKeys(places: readonly number[]): Keys {
  const keys: Timeline = [
    [0, {}],
    [LEAD - 0.08, over({ hp: 6 })],
  ]
  const every = pitchEvery()
  const thrown = places
    .flatMap((place) => [0, 1].map((round) => ({ place, at: LEAD + pitchedAt(place, round) })))
    .sort((a, b) => a.at - b.at)
  for (const { place, at: when } of thrown) {
    const [x, , z] = fromSeat(place, PLACE.cards.x, FELT, PLACE.cards.z)
    const [dx, dz] = [x - deck()[0], z - deck()[2]]
    const far = Math.hypot(dx, dz)
    const [side, ahead] = [dx / far, dz / far]
    keys.push([when, over({ twist: side * 3 })])
    keys.push([
      when + every * 0.42,
      {
        ...HELD_DECK,
        rx: deck()[0] - PINCH.x + side * 0.09,
        ry: 0.035,
        rz: deck()[2] - DEALER.z - PINCH.z + 0.02 + Math.max(0, ahead) * 0.05,
        rp: -14,
        rw: side * 34,
        rr: -12,
        rg: 0.1,
        rc: 0.05,
        hp: 5,
        gp: 5,
        hy: side * 16,
        gy: side * 20,
        twist: side * 3,
        lean: 0,
      },
    ])
  }
  const end = thrown.at(-1)?.at ?? LEAD
  // The deck squared on the felt, and a look round at who has what.
  keys.push(
    [
      end + 0.34,
      { ...HELD_DECK, ly: -0.004, rx: 0.13, ry: 0.012, rz: 0.08, rg: 0.6, hp: 7, gp: 8 },
    ],
    [end + 0.5, { ...HELD_DECK, ly: 0.012, rx: 0.13, ry: 0.03, rz: 0.08, rg: 0.6, hp: 2 }],
    [end + 1.1, {}],
  )
  return keys
}

/** Burn one, then whichever street it is. */
export function streetKeys(act: Extract<Act, { kind: 'board' }>): Keys {
  const street = streetOf(act.from)
  const s = STREET[street]
  const [f, b] = [front(), burned()]
  const keys: Timeline = [
    [0, {}],
    [LEAD - 0.06, over()],
    [LEAD + 0.02, over({ ry: 0.02 })],
    [LEAD + BURN, { ...HELD_DECK, ...at(b, 0.012, { rp: 6, rg: 0.5, hp: 9, hy: -10, gy: -14, gp: 10 }) }],
  ]
  for (let n = 0; n < act.count; n++) {
    const from = LEAD + s.lay + n * s.each
    keys.push(
      [from - 0.02, over()],
      [from + LAY * 0.92, { ...HELD_DECK, ...at(f, 0.012, { rp: 8, rg: 0.6, hp: 11, gp: 12, lean: 4 }) }],
    )
  }
  const turn = LEAD + s.turn
  const turned = LEAD + s.turned
  if (street === 'river') {
    // The finger stays on it. He looks round the table once, and back down.
    const rest = at(f, 0.004, { rp: 10, rg: 0.35, rc: 0.28 })
    keys.push(
      [turn - 0.66, { ...HELD_DECK, ...rest, hp: 0, gp: -2, lean: 5 }],
      [turn - 0.32, { ...HELD_DECK, ...rest, hp: 1, gp: 0, lean: 5 }],
    )
  }
  keys.push(
    [turn, { ...HELD_DECK, ...at(f, 0.008, { rp: 4, rg: 0.9, rr: -14, hp: 12, gp: 14, lean: 6 }) }],
    [(turn + turned) / 2, { ...HELD_DECK, ...at(f, 0.075, { rp: -6, rg: 0.9, rr: 38, hp: 12, gp: 14, lean: 6 }) }],
    [turned, { ...HELD_DECK, ...at(f, 0.012, { rp: 2, rg: 0.45, rr: 10, hp: 12, gp: 14, lean: 7 }) }],
  )
  const out = LEAD + s.out
  const reach: Spot = [f[0], FELT, f[2] + 0.17]
  if (street === 'flop')
    // A flat palm across the three of them: out with the first, and along with the rest.
    keys.push(
      [out + 0.16, { ...HELD_DECK, ...at([f[0] - 0.24, FELT, reach[2] - 0.02], 0.016, { rp: 2, rw: -20, rc: 0.08, hp: 12, gp: 12, lean: 15, twist: -6 }) }],
      [out + 0.42, { ...HELD_DECK, ...at([f[0] - 0.03, FELT, reach[2]], 0.018, { rp: 0, rw: 8, rc: 0.06, hp: 11, gp: 11, lean: 16, twist: 2 }) }],
    )
  else
    keys.push([out + 0.26, { ...HELD_DECK, ...at(reach, 0.016, { rp: -4, rc: 0.08, hp: 11, gp: 11, lean: 13 }) }])
  const end = LEAD + s.done
  keys.push([end, { rx: 0.05, ry: 0.03, rz: 0.12, lx: -0.05, ly: 0.02, lz: 0.05, lean: 4, hp: 5 }], [end + 0.55, {}])
  // A quick street can ask for two things at one moment: the later one is what he does.
  return keys.filter(([when], i) => i === 0 || when > (keys[i - 1]?.[0] ?? 0) + 1e-4)
} // biome-ignore format: a key a line

/** What the conductor does: deal, turn the board, draw the bets in, pay the pot, shuffle while nobody is playing. */
export function dealerBeats(hand: readonly Act[]): Beat[] {
  const beats: Beat[] = []
  let last = Number.NEGATIVE_INFINITY
  const beside = (side: number) =>
    SEATS.filter((seat) => seat.x * side > 0).sort((a, b) => a.x * side - b.x * side)[0]?.index
  for (const act of hand) {
    if ((act.kind === 'bet' || act.kind === 'allin') && act.seat !== HERO) {
      const side = act.seat === beside(1) ? 'yieldL' : act.seat === beside(-1) ? 'yieldR' : null
      // For an all-in he keeps out of the way until they are up as well.
      if (side !== null)
        for (const wait of act.kind === 'allin' ? [-0.45, 1.3] : [-0.45])
          beats.push({ at: contact(act).grip + wait, gesture: side })
    }
    if (act.kind === 'win' && act.seat !== HERO) {
      // Two arms out for a pot need the room as well.
      const side = act.seat === beside(1) ? 'yieldL' : act.seat === beside(-1) ? 'yieldR' : null
      // And to sit back down first, for whoever has been cheering on their feet.
      if (side !== null)
        for (const wait of act.big ? [1.7, 3.3] : [0.3])
          beats.push({ at: act.at + wait, gesture: side })
    }
    if (act.kind === 'deal') {
      if (act.at - last > 7) beats.push({ at: act.at - 4.2, gesture: 'shuffle' })
      const places = act.places ?? [...SEATS.map((seat) => seat.index), HERO]
      if (places.length > 0)
        beats.push({ at: act.at - LEAD, gesture: 'deal', keys: dealKeys(places) })
    } else if (act.kind === 'board')
      beats.push({ at: act.at - LEAD, gesture: 'burn', keys: streetKeys(act) })
    else if (act.kind === 'gather') beats.push({ at: act.at - 0.35, gesture: 'sweep' })
    else if (act.kind === 'win') {
      const { grip } = contact(act)
      const x = act.seat === HERO ? HERO_AT.x : (SEATS[act.seat]?.x ?? 0)
      beats.push({ at: grip - 0.5, gesture: x < 0 ? 'pushL' : 'pushR' })
    }
    last = Math.max(last, act.at)
  }
  return beats
}
