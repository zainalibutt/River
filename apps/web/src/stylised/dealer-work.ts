/**
 * Everything the conductor does with his hands, and where the pack is while he does it.
 *
 * Each piece of work is a timeline for two hands and fifty-two cards, begun by something the table has
 * been told and never by something it has not. Whatever is in his hands is placed by the hand that has
 * it, so a card leaves from the fingers because that is where it was. When the table asks for the next
 * thing before he is done, the one runs into the other over a third of a second.
 *
 * Places are in his own frame: across to his left, up, and out over the table.
 */

import {
  add,
  between,
  blend,
  CARRY,
  CLOSING,
  channelsOf,
  DEALING,
  DEALT_LOW,
  EASE,
  EASED,
  ENDS,
  type Frame,
  facing,
  frameOf,
  type Grip,
  type Hold,
  inverse,
  JOINTS,
  LETTING,
  mirrored,
  OFFERED,
  opened,
  PINCH,
  PUSHED,
  RESTING,
  RIFFLE,
  SCOOP,
  SCOOPED,
  type Side,
  thumbOut,
  times,
  turn,
  turned,
  type V3,
  within,
} from './dealer-hands'
import type { Keys, Pose } from './motion'
import { FELT } from './rig'

export const PACK = 52
/** A card as the pack is made of it: half its length and width, and how thick it is. */
export const HALF = { l: 0.0489, w: 0.035 }
export const THICK = 0.00035
/** Rows of points along a card, and the numbers it takes to say where one is: those and its side. */
export const ROWS = 9
export const EACH = ROWS * 3 + 3

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}
const span = (t: number, from: number, to: number) => ease((t - from) / (to - from))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const luck = (n: number, k: number) => {
  const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453
  return x - Math.floor(x)
}

// ---------------------------------------------------------------------------------------------
// Two hands on a timeline.

/** The holds whose thumb is on the top of something and not at its side. */
const OVER = new Set<Grip>([PINCH.grip, SCOOP.grip, EASE.grip])
const RELAXED: Grip = [0, 16, 20, 12, 0, 18, 22, 13, 0, 21, 25, 14, 0, 24, 28, 14, 0, 8, 0, 0, 8, 8]
/** Six for where it is, then the shape of it, then how far the shape is his work's and not his own. */
const WIDE = 6 + JOINTS + 1
type Row = readonly [t: number, values: readonly number[]]

/** One hand's work: keys it passes through without ever going beyond one on the way to the next. */
class Track {
  private readonly rows: Row[] = []
  constructor(readonly side: Side) {}

  private put(t: number, values: number[]): this {
    const last = this.rows.at(-1)
    if (last !== undefined) {
      // Asked to be in two places at once, it stays where it was sent first.
      if (t <= last[0] + 1e-3) return this
      // The short way round from where it was.
      const [was, now] = [last[1][3] ?? 0, values[3] ?? 0]
      values[3] = now - 360 * Math.round((now - was) / 360)
    }
    this.rows.push([t, values])
    return this
  }
  /** Where a hold puts it on a thing that lies there. */
  on(t: number, thing: Frame, held: Hold, by: V3 = [0, 0, 0], loose = 0): this {
    const { at, grip } = held
    const { p, q } = times(thing, at)
    return this.at(
      t,
      { p: add(p, by), q },
      loose === 0 ? grip : opened(grip, loose, OVER.has(grip)),
    )
  }
  at(t: number, frame: Frame, grip: Grip): this {
    return this.put(t, [...channelsOf(this.side, frame), ...grip, 1])
  }
  rest(t: number): this {
    return this.put(t, [0, 0, 0, 0, 0, 0, ...RELAXED, 0])
  }
  get end(): number {
    return this.rows.at(-1)?.[0] ?? 0
  }

  value(t: number): number[] {
    const { rows } = this
    const last = rows.length - 1
    let i = 0
    let j = last
    while (j - i > 1) {
      const m = (i + j) >> 1
      if ((rows[m]?.[0] ?? 0) <= t) i = m
      else j = m
    }
    const [a, b] = [rows[i], rows[j]]
    if (a === undefined || b === undefined) return new Array(WIDE).fill(0)
    if (t <= a[0]) return [...a[1]]
    if (t >= b[0]) return [...b[1]]
    const long = b[0] - a[0]
    const k = (t - a[0]) / long
    const [before, after] = [rows[i - 1], rows[j + 1]]
    return a[1].map((from, n) => {
      const to = b[1][n] ?? 0
      const slope = (to - from) / long
      const m0 = tangent(before, a, n, slope)
      const m1 = tangent(after, b, n, slope)
      const [k2, k3] = [k * k, k * k * k]
      return (
        (2 * k3 - 3 * k2 + 1) * from +
        (k3 - 2 * k2 + k) * long * m0 +
        (3 * k2 - 2 * k3) * to +
        (k3 - k2) * long * m1
      )
    })
  }
  frame(t: number): Frame {
    return frameOf(this.side, this.value(t))
  }
}
/** The slope through a key, from the slopes either side: none where it turns back, as in any easy movement. */
function tangent(next: Row | undefined, key: Row, n: number, slope: number): number {
  if (next === undefined) return 0
  const other = ((next[1][n] ?? 0) - (key[1][n] ?? 0)) / (next[0] - key[0])
  return slope * other <= 0 ? 0 : (2 * slope * other) / (slope + other)
}

// ---------------------------------------------------------------------------------------------
// Fifty-two cards, each a strip of points.

/** Where every card of the pack is, the bottom one first. */
export type Cards = Float32Array
const vacant = (): Cards => new Float32Array(PACK * EACH)

/** One card, given by the line down its middle in some frame: how far aside, up and along each point is. */
function bend(out: Cards, i: number, frame: Frame, line: (row: number) => V3, askew = 0): void {
  const base = i * EACH
  for (let row = 0; row < ROWS; row++) {
    const [x, y, z] = within(frame, line(row))
    out[base + row * 3] = x
    out[base + row * 3 + 1] = y
    out[base + row * 3 + 2] = z
  }
  const [x, y, z] = turned(frame.q, [Math.cos(askew), 0, -Math.sin(askew)])
  out[base + ROWS * 3] = x
  out[base + ROWS * 3 + 1] = y
  out[base + ROWS * 3 + 2] = z
}
const along = (row: number) => ((2 * row) / (ROWS - 1) - 1) * HALF.l
/** Cards lying square on each other, or as near as `mess` says; `up` is how many are under the first. */
function pile(
  out: Cards,
  from: number,
  to: number,
  frame: Frame,
  up = 0,
  mess = 0.0004,
  by: V3 = [0, 0, 0],
): void {
  for (let i = from; i < to; i++) {
    const x = by[0] + (luck(i, 1) - 0.5) * 2 * mess
    const z = by[2] + (luck(i, 2) - 0.5) * 2 * mess
    const askew = (luck(i, 3) - 0.5) * mess * 14
    const y = by[1] + (i - from + up) * THICK
    bend(out, i, frame, (row) => [x + along(row) * askew, y, z + along(row)], askew)
  }
}

// ---------------------------------------------------------------------------------------------
// Where things lie. A pack is placed by the middle of its underside.

const ON = FELT + 0.0004
/** The little lacquered stand the pack lives on, which is what lets fingers get under its cards. */
export const STAND = { w: 0.026, l: 0.04, h: 0.011 }
/** Between one thing and the next: by his left hand, turned a little to him. */
export const RESTS_AT: Frame = { p: [0.135, FELT + STAND.h + 0.0003, 0.6], q: facing(34) }
/** Changing hands, and then held to deal from. */
const GIVEN: Frame = { p: [0.066, 0.868, 0.6], q: facing(30, 3) }
const HELD: Frame = { p: [0.066, 0.846, 0.585], q: facing(17, 6) }
/** Where he shuffles: straight in front of him, the pack along the rail. */
const LIES = facing(90)
const S: V3 = [-0.05, ON, 0.615]
/** The holds found on something lying along the rail, for a pack of any thickness on the same felt. */
const FULL = 0.0091
const standing = ({ at, grip }: Hold, half: number): Hold => ({
  at: { p: [at.p[0], at.p[1] + half, at.p[2]], q: at.q },
  grip,
})
const lying = (hold: Hold, half: number): Hold => {
  const { at, grip } = standing(hold, half)
  return { at: times({ p: [0, 0, 0], q: facing(-90) }, at), grip }
}
const [deals, dealsLow, offers] = [
  standing(DEALING, FULL),
  standing(DEALT_LOW, 0.0058),
  standing(OFFERED, FULL),
]
const carries = lying(CARRY, FULL)
/** Those two are kept in the frame of a thing along the rail, since the left is the right's mirror there. */
const ends = { r: standing(ENDS, FULL), l: mirrored(standing(ENDS, FULL)) }
const riffles = { r: standing(RIFFLE, 0.0046), l: mirrored(standing(RIFFLE, 0.0046)) }
const steadies = mirrored(standing(RESTING, 0.0008))
const rests = standing(RESTING, 0.0008)

const unpinch = inverse(PINCH.at)
const uncarry = inverse(carries.at)
const undeal = inverse(deals.at)
/** The corner that is between his finger and thumb: a card that grows as it goes grows from there. */
const CORNER: V3 = [-0.026, 0, 0.038]
/** The card in his fingers when his hand is here. */
const inFingers = (hand: Frame, size = 1): Frame => {
  const card = times(hand, unpinch)
  return { p: within(card, [CORNER[0] * (1 - size), 0, CORNER[2] * (1 - size)]), q: card.q }
}
/** The top card of so many, pushed over for him to take. */
const topOf = (pack: Frame, count: number, pushed = 1): Frame => ({
  p: within(pack, [PUSHED[0] * pushed, (count - 1) * THICK + 0.0005, PUSHED[2] * pushed]),
  q: pack.q,
})

/** The same off the pack in his hand, where it rides up over the fingertips round the edge of it. */
const RIDES = { nod: 2.2, tip: 3.6 }
const ridden = (pack: Frame, count: number, pushed = 1): Frame => {
  const { p, q } = topOf(pack, count, pushed)
  const [nod, tip] = [RIDES.nod * pushed, RIDES.tip * pushed]
  const up = (HALF.l * nod + HALF.w * tip) * (Math.PI / 180)
  return { p: add(p, turned(q, [0, up, 0])), q: turn(q, facing(0, -nod, -tip)) }
}

interface Moves {
  value: (t: number) => number[]
  frame: (t: number) => Frame
}
export interface Work {
  /** How long it takes, from what asked for it. */
  length: number
  r: Moves
  l: Moves
  body: Keys
  /** Where the pack is; answers how many cards of it there are. */
  pack: (t: number, out: Cards) => number
}

/** His own measurements: how long an arm is, and where a shoulder is and how far above what it leans from. */
const REACH = { arm: 0.538, x: 0.18, y: 1.018, z: -0.004, trunk: 0.48 }
/** How far he has to lean for a wrist to be there, in degrees. */
function leanFor(side: Side, [x, y, z]: V3): number {
  const across = x + (side === 'r' ? REACH.x : -REACH.x)
  const flat = REACH.arm ** 2 - across ** 2 - (REACH.y - y) ** 2
  const forward = z - Math.sqrt(Math.max(0, flat)) - REACH.z
  return (Math.asin(Math.min(0.42, Math.max(0, forward / REACH.trunk))) * 180) / Math.PI
}
/** What his manner makes of a lean asked of him, and how far forward he sits without being asked. */
const LEANS = { share: 0.56, already: 3 }
/**
 * The same work with his back in it: forward as far as his hands have to go and no further, and ahead of
 * them, so that he leans once into a deal and not at every card.
 */
export function reaching(work: Work): Work {
  const step = 0.05
  const n = Math.ceil(work.length / step)
  const wants = Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.min(work.length, i * step)
    return Math.max(leanFor('r', work.r.frame(t).p), leanFor('l', work.l.frame(t).p))
  })
  const near = (from: readonly number[], i: number, wide: number) =>
    from.slice(Math.max(0, i - wide), i + wide + 1)
  const most = wants.map((_, i) => Math.max(...near(wants, i, 5)))
  const eased = most.map((_, i) => {
    const some = near(most, i, 4)
    return some.reduce((a, b) => a + b, 0) / some.length
  })
  const body: Keys = eased.map((want, i) => {
    const t = Math.min(work.length, i * step)
    const pose = posed(work.body, t)
    // Up out of his own rest, and back down into it.
    const ends = span(t, 0, 0.3) * (1 - span(t, work.length - 0.4, work.length))
    const asked = Math.max(pose.lean ?? 0, (want - LEANS.already) / LEANS.share) * ends
    // The head does not go down with the back: he looks where he looked.
    const head = (pose.hp ?? 0) - 0.55 * Math.max(0, asked - (pose.lean ?? 0))
    return [t, { ...pose, lean: asked, hp: head }] as const
  }) as Keys
  return { ...work, body }
}

// ---------------------------------------------------------------------------------------------
// The deal.

/** From the act to the first card's leaving his fingers: the pack taken up off the felt and into the other hand. */
export const READY = 1
const [TAKEN, GAVE] = [0.32, 0.68]
/** How long before a card leaves he takes hold of it, as a share of the time to the next. */
const DRAWN = 0.475

/** One card's throw: when it leaves, and which way from him it is meant to go. */
export interface Throw {
  at: number
  to: readonly [x: number, z: number]
}
/** Where a card is at the moment it leaves, thrown that way. */
export function thrown([x, z]: Throw['to']): Frame {
  const away = Math.hypot(x, z) || 1
  const [side, ahead] = [x / away, z / away]
  const left = Math.max(0, side)
  // Across himself it goes in front of the pack and not over it.
  return {
    p: [-0.046 + side * 0.03 + left * 0.028, 0.824, 0.632 + ahead * 0.02 + left * 0.02],
    q: facing(10 + side * 21, 3, -4 * side),
  }
}

/** The pack up off the felt and into the left hand. */
function takeUp(r: Track, l: Track): void {
  r.rest(0)
    .on(0.22, RESTS_AT, carries, [0, 0.035, 0], 1)
    .on(TAKEN - 0.03, RESTS_AT, carries)
    .on(TAKEN + 0.02, RESTS_AT, carries)
    .on(TAKEN + 0.2, GIVEN, carries, [0, 0.022, 0])
    .on(GAVE - 0.04, GIVEN, carries)
    .on(GAVE + 0.02, GIVEN, carries)
    .on(GAVE + 0.08, GIVEN, carries, [-0.012, 0.03, 0], 1.6)
  // Turned over well to the side of it, and slid in underneath once it is off the felt.
  l.rest(0)
    .on(TAKEN + 0.02, GIVEN, offers, [0.125, 0.012, -0.055])
    .on(TAKEN + 0.18, GIVEN, offers, [0.08, -0.022, -0.035])
    .on(GAVE - 0.12, GIVEN, offers, [0.016, -0.03, -0.006])
    .on(GAVE - 0.03, GIVEN, { at: offers.at, grip: CLOSING[0] ?? offers.grip }, [0, -0.018, 0])
    .on(GAVE + 0.02, GIVEN, { at: offers.at, grip: CLOSING[1] ?? offers.grip }, [0, -0.012, 0])
    .on(GAVE + 0.07, GIVEN, { at: deals.at, grip: CLOSING[2] ?? deals.grip }, [0, -0.001, 0])
    .on(GAVE + 0.13, GIVEN, deals)
    .on(GAVE + 0.26, HELD, deals)
}
/** And back down on it, starting from then. Answers when both hands are his own again. */
const PUT = 0.68
function putDown(r: Track, l: Track, from: number, low: Hold): void {
  r.on(from + 0.24, GIVEN, carries, [-0.012, 0.035, 0], 1.6)
    .on(from + 0.32, GIVEN, carries)
    .on(from + 0.36, GIVEN, carries)
    .on(from + 0.47, GIVEN, carries, [0, 0.022, 0])
    .on(from + PUT, RESTS_AT, carries)
    .on(from + PUT + 0.05, RESTS_AT, carries)
    .on(from + PUT + 0.14, RESTS_AT, carries, [-0.01, 0.045, 0], 1.3)
    .rest(from + PUT + 0.55)
  l.on(from + 0.06, HELD, low)
    .on(from + 0.22, GIVEN, low)
    .on(from + 0.28, GIVEN, low)
    .on(from + 0.33, GIVEN, { at: low.at, grip: LETTING[0] ?? low.grip }, [0, -0.004, 0])
    .on(from + 0.38, GIVEN, { at: offers.at, grip: LETTING[1] ?? offers.grip }, [0, -0.02, 0])
    .on(from + 0.45, GIVEN, offers, [0.038, -0.054, -0.006])
    .on(from + 0.55, GIVEN, offers, [0.11, 0.004, -0.05])
    .rest(from + PUT + 0.4)
}

export function dealing(throws: readonly Throw[], every: number): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  takeUp(r, l)
  const n = throws.length
  const low = (gone: number): Hold => ({
    at: deals.at,
    grip: blend(deals.grip, dealsLow.grip, Math.min(1, gone / 19)),
  })
  const body: [number, Partial<Pose>][] = [
    [0, {}],
    [0.3, { lean: 4, hp: 8, gp: 8 }],
    [READY - 0.12, { lean: 3, hp: 8, gp: 9 }],
  ]
  const ways = throws.map(({ to: [x, z] }) => {
    const away = Math.hypot(x, z) || 1
    return [x / away, z / away] as const
  })
  // The pack goes a little to meet the hand that takes from it, and turns a little the way the card will go.
  const meets = (i: number): Frame => ({
    p: add(HELD.p, [-0.005, 0.002 * luck(i, 21), 0.003]),
    q: turn(HELD.q, facing(4 * (ways[i]?.[0] ?? 0))),
  })
  const looks = (i: number): Partial<Pose> => ({
    hy: (ways[i]?.[0] ?? 0) * 34,
    gy: (ways[i]?.[0] ?? 0) * 20,
    hp: 3 - 3 * (ways[i]?.[1] ?? 0),
    gp: 6 - 4 * (ways[i]?.[1] ?? 0),
  })
  const leans = (i: number): Partial<Pose> => ({
    lean: 3 + (ways[i]?.[1] ?? 0) * 2,
    // Not so far that the hand he throws with is left behind.
    twist: (ways[i]?.[0] ?? 0) * ((ways[i]?.[0] ?? 0) > 0 ? 13 : 5),
  })
  throws.forEach(({ at, to }, i) => {
    const pack = meets(i)
    const top = ridden(pack, PACK - i)
    const [side, ahead] = ways[i] ?? [0, 1]
    // No two are sent off quite alike.
    const free = 0.8 + 0.4 * luck(i, 22)
    const leaves = thrown(to)
    if (i === 0) r.on(at - every * DRAWN - 0.07, top, PINCH, [-0.016, 0.02, 0.008], 1.3)
    r.on(at - every * DRAWN, top, PINCH)
      // Off the pack and over the fingertips round it before it goes down and away.
      .on(
        at - every * 0.33,
        { p: add(top.p, [-0.034, 0.016, 0.028]), q: turn(facing(side * 14), pack.q) },
        PINCH,
      )
      .on(at, leaves, PINCH)
      // The flick goes on after the card has gone.
      .on(
        at + every * 0.1,
        {
          p: add(leaves.p, [side * 0.014 * free, 0.012 * free, ahead * 0.012 * free]),
          q: turn(facing(side * 5 * free), leaves.q),
        },
        PINCH,
        [0, 0, 0],
        1.3,
      )
    // The thumb brings the next one over as the hand comes back for it.
    l.on(at - every * DRAWN, pack, low(i))
      // And gives as it goes.
      .on(at, HELD, low(i), [0.004, -0.003 * free, -0.002])
    // His eyes are there first, then the hand, and his shoulders last of all.
    body.push(
      [at - every * 0.4, { ...looks(i), ...leans(Math.max(0, i - 1)), shrug: 0 }],
      [at + every * 0.15, { ...looks(i), ...leans(i), shrug: 1.4 * free }],
    )
  })
  const last = throws.at(-1)?.at ?? READY
  if (n > 0) l.on(last + 0.02, HELD, low(n))
  putDown(r, l, last + 0.08, low(n))
  const down = last + 0.08
  body.push(
    [down + 0.3, { lean: 3, hp: 9, gp: 10 }],
    [down + PUT, { lean: 4, hp: 10, gp: 10 }],
    [down + PUT + 0.6, {}],
  )
  const taken = throws.map(({ at }) => at - every * DRAWN)
  return {
    length: Math.max(r.end, l.end),
    r,
    l,
    body,
    pack: (t, out) => {
      const gone = taken.filter((at) => t >= at).length
      const count = PACK - gone
      let frame = RESTS_AT
      if (t > TAKEN && t < GAVE) frame = times(r.frame(t), uncarry)
      else if (t >= GAVE && t < down + 0.34) frame = times(l.frame(t), undeal)
      else if (t >= down + 0.34 && t < down + PUT) frame = times(r.frame(t), uncarry)
      pile(out, 0, count, frame)
      const next = taken[gone]
      if (next !== undefined && t >= GAVE) {
        const over = span(t, Math.max(GAVE + 0.1, next - every * 0.5), next - every * 0.08)
        if (over > 0) {
          const top = ridden(frame, count, over)
          pile(out, count - 1, count, top)
        }
      }
      return count
    },
  }
}
/** The card in his right hand while he has it, before it is let go. */
export function dealtInHand(work: Work, at: number, every: number, t: number): Frame | null {
  return t < at - every * DRAWN || t >= at ? null : inFingers(work.r.frame(t))
}

// ---------------------------------------------------------------------------------------------
// The streets, dealt off the pack where it stands with the left hand's fingertips to hold it there.

/** How long a card takes from the pack to the felt in front of him. */
export const LAY = 0.18
export const BURNED = { takes: 0.42, laid: 0.64 }
/** Cards put down to be turned are nearer the size the board is read at. */
export const TURNED = 1.3
const WIDE_AS = HALF.w * TURNED
/** The left edge of what he is about to turn over, which it turns about. */
const HINGE: V3 = [0.005, FELT + 0.001, 0.69]
/** What he turns, that far over: lying on its face at 180. */
export const turning = (degrees: number): Frame => {
  const q = facing(0, 0, -degrees)
  return { p: add(HINGE, turned(q, [-WIDE_AS, 0, 0])), q }
}
const PUT_AT = turning(0).p
/** Set down on its far edge first, since there is a finger under the near one. */
const setting = (edge: V3, half: number, tilt = 22): Frame => {
  const q = facing(0, 0, -tilt)
  return { p: add(edge, turned(q, [-half, 0, 0])), q }
}

export interface Street {
  /** When each card is taken off the pack. */
  takes: readonly number[]
  turn: number
  turned: number
  out: number
  done: number
  /** A finger is left on it before it is turned. */
  waits: boolean
  /** Three of them are spread as they go. */
  spreads: boolean
}

/** How far over they are, in degrees. */
export const overAt = (street: Pick<Street, 'turn' | 'turned'>, t: number): number =>
  180 * span(t, street.turn, street.turned)

export function street(at: Street, muck: V3, count: number): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  const pack = RESTS_AT
  const takes = [BURNED.takes, ...at.takes]
  // The left hand: fingertips on the pack, drawing the top card over for each he takes.
  const top = (n: number): Frame => ({
    p: within(pack, [0.012, n * THICK, -0.014]),
    q: turn(pack.q, facing(-26)),
  })
  l.rest(0)
  takes.forEach((take, i) => {
    const here = top(count - i)
    const over = turned(pack.q, PUSHED)
    if (i === 0) l.on(take - 0.21, here, steadies, [0.01, 0.03, -0.015])
    l.on(take - 0.13, here, steadies)
      .on(take - 0.03, here, steadies, over)
      .on(take + 0.05, here, steadies, add(over, [0, 0.008, 0]))
  })
  const free = (takes.at(-1) ?? 0) + 0.05
  l.on(free + 0.08, top(count - takes.length), steadies, [0.016, 0.034, -0.03]).rest(free + 0.6)

  r.rest(0)
  const muckEdge: V3 = [muck[0] + HALF.w, muck[1], muck[2]]
  const pileEdge: V3 = [HINGE[0], HINGE[1], HINGE[2]]
  takes.forEach((take, i) => {
    const card = topOf(pack, count - i)
    const lands = i === 0 ? BURNED.laid : take + LAY
    const set = i === 0 ? setting(muckEdge, HALF.w) : grown(setting(pileEdge, WIDE_AS, 18), TURNED)
    if (i === 0) r.on(take - 0.1, card, PINCH, [-0.02, 0.012, 0.01], 1)
    r.on(take - 0.03, card, PINCH, [0, 0.002, 0], 0.4)
      .on(take, card, PINCH)
      .on(lands, set, PINCH)
      .on(lands + 0.04, set, PINCH, [-0.022, 0.006, 0.004], 1.4)
  })
  const laid = (at.takes.at(-1) ?? 0) + LAY
  const body: [number, Partial<Pose>][] = [
    [0, {}],
    [BURNED.takes - 0.1, { lean: 4, hp: 10, gp: 10, hy: 12, twist: 3 }],
    // His eyes are where the card is going before it is.
    [BURNED.laid - 0.1, { lean: 4, hp: 11, gp: 10, hy: -20, gy: -8, twist: -2 }],
    [BURNED.laid + 0.06, { lean: 4, hp: 10, gp: 9, hy: -16, gy: -4, twist: -8, shrug: 1 }],
  ]
  at.takes.forEach((take, i) => {
    body.push(
      [take - 0.05, { lean: 5, hp: 11, gp: 11, hy: 12 - 2 * i, gy: 3, twist: 4 }],
      [take + LAY * 0.8, { lean: 6, hp: 12, gp: 12, hy: -4, gy: -3, twist: -4 }],
    )
  })
  body.push([laid + 0.08, { lean: 6, hp: 12, gp: 12, hy: -3, twist: -3 }])
  // The hold was found with that edge at the origin.
  const tilted = facing(0, 0, -SCOOPED)
  const scoop = times(inverse({ p: turned(tilted, [-WIDE_AS, 0, 0]), q: tilted }), SCOOP.at)
  const barely = facing(0, 0, -EASED)
  const ease1 = times(inverse({ p: turned(barely, [-WIDE_AS, 0, 0]), q: barely }), EASE.at)
  if (at.waits) {
    // The finger stays on it. He looks round the table once, and back down.
    const lying: Frame = { p: add(PUT_AT, [0.004, 0.0012, 0.01]), q: facing(8) }
    r.on(laid + 0.18, lying, rests, [0, 0.012, 0])
      .on(laid + 0.26, lying, rests)
      .on(at.turn - 0.26, lying, rests)
      .on(at.turn - 0.16, lying, rests, [-0.05, 0.035, 0])
    body.push(
      [laid + 0.32, { lean: 5, hp: 0, gp: -2, hy: 22, gy: 8 }],
      [at.turn - 0.3, { lean: 5, hp: -1, gp: -2, hy: -20, gy: -8 }],
    )
  }
  const hand = (degrees: number): Frame => times(turning(degrees), scoop)
  /** When they have come that far over. */
  const when = (degrees: number) => {
    let [a, b] = [at.turn, at.turned]
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2
      if (overAt(at, m) < degrees) a = m
      else b = m
    }
    return a
  }
  const holds: Hold = { at: { p: [0, 0, 0], q: [0, 0, 0, 1] }, grip: SCOOP.grip }
  r.on(
    at.turn - 0.05,
    times(turning(EASED), ease1),
    { ...holds, grip: EASE.grip },
    [-0.03, 0.004, 0],
    0.5,
  ).on(when(EASED), times(turning(EASED), ease1), { ...holds, grip: EASE.grip })
  for (const degrees of [40, 48, 56, 64, 72, 80, 92, 104]) r.on(when(degrees), hand(degrees), holds)
  const open: Frame = { p: add(turning(180).p, [0, 0.0012, 0.006]), q: facing(-4) }
  r.on(when(150), hand(112), holds, [0.012, 0.02, -0.004], 1.2).on(
    at.turned + 0.05,
    open,
    rests,
    [-0.004, 0.006, 0],
  )
  body.push(
    [at.turn, { lean: 7, hp: 13, gp: 13, hy: -4, twist: -5 }],
    [at.turned, { lean: 8, hp: 13, gp: 13, hy: 3, twist: 3, shrug: 1 }],
  )
  // Sent on their way with the fingertips, and those with them as far as an arm goes.
  const goes = at.out + 0.06
  r.on(goes, open, rests, [0, 0.003, 0.01]).on(at.out + 0.26, open, rests, [
    at.spreads ? -0.05 : 0.005,
    0.012,
    0.13,
  ])
  if (at.spreads) r.on(at.out + 0.4, open, rests, [0.05, 0.016, 0.13])
  body.push(
    [at.out + 0.3, { lean: 14, hp: 10, gp: 9, twist: at.spreads ? -2 : 2 }],
    // And up, to see who it is to.
    [at.done - 0.1, { lean: 7, hp: 2, gp: -1, hy: 8 }],
    [at.done + 0.25, { lean: 3, hp: -1, gp: -2, hy: -9 }],
    [at.done + 0.6, {}],
  )
  r.rest(at.done + 0.35)
  return {
    length: at.done + 0.6,
    r,
    l,
    body,
    pack: (t, out) => {
      const gone = takes.filter((take) => t >= take).length
      const left = count - gone
      pile(out, 0, left, pack)
      const next = takes[gone]
      const over = next === undefined ? 0 : span(t, next - 0.13, next - 0.03)
      if (over > 0) pile(out, left - 1, left, topOf(pack, left, over))
      return left
    },
  }
}
/** Where a card this much bigger must be held for its middle to be there. */
const grown = (card: Frame, size: number): Frame => ({
  p: within(card, [CORNER[0] * (size - 1), 0, CORNER[2] * (size - 1)]),
  q: card.q,
})
/** A card from the pack to the felt, in his fingers all the way, or null once it is out of them. */
export function carriedAt(
  work: Work,
  take: number,
  laid: number,
  size: number,
  t: number,
): { frame: Frame; size: number } | null {
  if (t < take || t >= laid) return null
  const now = lerp(1, size, span(t, take + 0.03, laid))
  return { frame: inFingers(work.r.frame(t), now), size: now }
}

// ---------------------------------------------------------------------------------------------
// Between hands.

/** The cards on the table are drawn in to where he shuffles: when they start, are there, and he is done. */
export const DRAWS = { from: 0.3, in: 0.86, length: 1.55 }
/** The same when some were shown: those are turned down where they lie first, and there are more to bring. */
export const GATHERS = { from: 0.42, in: 1.2, length: 1.89 }
/** Where one of them comes to lie, so many up, in his own frame. */
export const gatheredTo = (n: number): Frame => ({
  p: [S[0] + (luck(n, 7) - 0.5) * 0.004, S[1] + n * THICK, S[2] + (luck(n, 8) - 0.5) * 0.004],
  q: turn(facing((luck(n, 9) - 0.5) * 5), LIES),
})
export function gathering(left: number): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  const mid = flat(...S)
  for (const [track, side] of [
    [r, 'r'],
    [l, 'l'],
  ] as const) {
    const m = side === 'r' ? -1 : 1
    const far = flat(S[0] + m * 0.15, S[1], S[2] + 0.09, m * 14)
    track
      .rest(0)
      .on(0.13, far, ends[side], [m * 0.03, side === 'l' ? 0.07 : 0.055, -0.07], 1)
      // Over the pack where it stands, with the left.
      .on(
        GATHERS.from - 0.04,
        far,
        ends[side],
        [m * 0.01, side === 'l' ? 0.034 : 0.012, 0.012],
        0.8,
      )
      .on(
        GATHERS.from + 0.06,
        far,
        ends[side],
        [0, side === 'l' ? 0.016 : 0.006, side === 'l' ? 0.012 : 0],
        0.4,
      )
      .on(GATHERS.in, mid, ends[side], [m * 0.004, 0.002, 0], 0.2)
      .on(GATHERS.in + 0.08, mid, ends[side])
      .on(GATHERS.in + 0.16, mid, ends[side], [m * 0.02, 0.014, 0], 0.7)
      .on(GATHERS.in + 0.3, mid, ends[side], [m * 0.07, 0.06, -0.06], 1)
      .rest(GATHERS.length)
  }
  return {
    length: GATHERS.length,
    r,
    l,
    body: [
      [0, {}],
      [GATHERS.from, { lean: 12, hp: 11, gp: 10 }],
      [GATHERS.in, { lean: 5, hp: 12, gp: 12 }],
      [GATHERS.length, {}],
    ],
    pack: (t, out) => {
      pile(out, 0, left, RESTS_AT)
      if (t < GATHERS.in) return left
      heaped(out, left)
      return PACK
    },
  }
}
/** Where one comes to lie when they go straight back on what is left of the pack. */
export const cappedTo = (n: number, left: number): Frame => ({
  p: within(RESTS_AT, [(luck(n, 7) - 0.5) * 0.003, (left + n) * THICK, (luck(n, 8) - 0.5) * 0.003]),
  q: turn(RESTS_AT.q, facing((luck(n, 9) - 0.5) * 4)),
})
/** Nobody having shown, there is little to pick up and the next hand is close: they go straight back on it. */
export function capping(left: number): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  const far = flat(S[0] - 0.15, S[1], S[2] + 0.09, -14)
  const over = (count: number): Frame => ({
    p: within(RESTS_AT, [0, count * THICK, 0]),
    q: RESTS_AT.q,
  })
  r.rest(0)
    .on(0.13, far, ends.r, [-0.03, 0.055, -0.07], 1)
    .on(DRAWS.from - 0.04, far, ends.r, [-0.01, 0.012, 0.012], 0.8)
    .on(DRAWS.from + 0.06, far, ends.r, [0, 0.006, 0], 0.4)
    .on(DRAWS.in - 0.16, RESTS_AT, carries, [-0.05, 0.05, 0], 1.6)
    .on(DRAWS.in - 0.02, RESTS_AT, carries, [-0.008, 0.024, 0], 1.2)
    // Squared by their long sides, and once more for luck.
    .on(DRAWS.in + 0.1, RESTS_AT, carries)
    .on(DRAWS.in + 0.17, RESTS_AT, carries, [-0.003, 0.008, 0], 0.5)
    .on(DRAWS.in + 0.25, RESTS_AT, carries)
    .on(DRAWS.in + 0.39, RESTS_AT, carries, [-0.01, 0.045, 0], 1.3)
    .rest(DRAWS.length + 0.25)
  // The other hand is out of the way until they are down.
  l.rest(0)
    .on(0.3, over(left), steadies, [0.07, 0.045, -0.06], 1)
    .on(DRAWS.in + 0.4, over(PACK), steadies, [0.075, 0.045, -0.06], 1)
    .rest(DRAWS.length + 0.2)
  return {
    length: DRAWS.length + 0.25,
    r,
    l,
    body: [
      [0, {}],
      [DRAWS.from, { lean: 9, hp: 10, gp: 10, hy: -9, twist: -5 }],
      [DRAWS.in, { lean: 5, hp: 11, gp: 12, hy: 9, twist: 3 }],
      [DRAWS.in + 0.3, { lean: 3, hp: 8, gp: 9, hy: 6, twist: 2 }],
      [DRAWS.length + 0.25, {}],
    ],
    pack: (t, out) => {
      pile(out, 0, left, RESTS_AT)
      if (t < DRAWS.in) return left
      const square = 1 - span(t, DRAWS.in + 0.02, DRAWS.in + 0.24)
      for (let i = left; i < PACK; i++) {
        const lies = cappedTo(i - left, left)
        const askew = (luck(i, 3) - 0.5) * 0.0056
        const [x, z] = [(luck(i, 1) - 0.5) * 0.0008, (luck(i, 2) - 0.5) * 0.0008]
        const neat: Frame = {
          p: within(RESTS_AT, [x, i * THICK, z]),
          q: turn(RESTS_AT.q, facing((askew * 180) / Math.PI)),
        }
        const at = between(neat, lies, square)
        bend(out, i, at, (row) => [0, 0, along(row)])
      }
      return PACK
    },
  }
}
/** What has been drawn in, on the felt in front of him. */
function heaped(out: Cards, left: number): void {
  for (let i = left; i < PACK; i++) bend(out, i, gatheredTo(i - left), (row) => [0, 0, along(row)])
}

// ---------------------------------------------------------------------------------------------
// The shuffle.

const HALFWAY = PACK / 2
/** How far the inner ends of two halves lie over each other before they are pushed together. */
const LAP = 0.018
/** How high the thumbs lift them. */
const LIFTS = 0.032
const AFOOT = 0.0055
/** The way each half is turned, so that the corners by his thumbs are the ones that meet. */
const TOED = 7

/** What a sheet of card does when its ends are brought together: flat at both ends, and up in the middle. */
function arched(
  along: number,
  whole: number,
  steep: number,
): readonly [x: number, y: number, a: number] {
  // From the left end to there, a sixteenth at a time.
  const steps = 16
  const far = along / whole
  let [x, y] = [0, 0]
  for (let i = 0; i < steps; i++) {
    const a = steep * Math.sin(2 * Math.PI * ((i + 0.5) / steps) * far)
    x += (Math.cos(a) * along) / steps
    y += (Math.sin(a) * along) / steps
  }
  return [x, y, steep * Math.sin(2 * Math.PI * far)]
}
/** How much shorter it stands than it lies: how far apart its ends are, for a length of one. */
const drawnIn = (steep: number) => arched(1, 1, steep)[0]
const STEEP = 0.76

/** The times of it, from the first movement. */
const T = {
  takes: 0.32, there: 0.6, shifts: 0.78, splits: 1, lifts: [1.12, 1.26], drops: [1.28, 1.88],
  meets: [1.96, 2.12], bends: [2.12, 2.34], falls: [2.38, 2.84], square: 2.88, taps: 3.04,
  strips: 3.2, each: 0.23, stripped: 4.45, cuts: 4.59, cut: 5.12, carries: 5.36, back: 5.64,
} as const // biome-ignore format: a run of times
const STRIPS = [0, 11, 21, 32, 42, PACK] as const

/** Along the rail, that far across, its middle there. */
const flat = (x: number, y: number, z: number, yaw = 0): Frame => ({ p: [x, y, z], q: facing(yaw) })
const stood = (frame: Frame): Frame => ({ p: frame.p, q: turn(frame.q, LIES) })

/** With this many of the cards in front of him already, which the rest are put down on. */
export function shuffling(got = 0): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  const mid = flat(...S)
  // How far apart the outer ends are: two halves, then pushed together until they are one.
  const APART = 4 * HALF.l - LAP
  const [CLOSE, BENT, ONE] = [0.152, 0.152 * drawnIn(STEEP), 2 * HALF.l]
  const outer = (side: Side, wide: number, by: V3 = [0, 0, 0]): Frame => {
    const m = side === 'r' ? -1 : 1
    return flat(S[0] + m * (wide / 2 - HALF.l) + by[0], S[1] + by[1], S[2] + by[2])
  }
  const packet = (side: Side): Frame => {
    const m = side === 'r' ? -1 : 1
    return flat(S[0] + m * (HALF.l - LAP / 2), S[1], S[2], m * TOED)
  }
  const onGot = stood({ ...mid, p: add(mid.p, [0, got * THICK, 0]) })
  r.rest(0)
    .on(T.takes - 0.1, RESTS_AT, carries, [0, 0.035, 0], 1)
    .on(T.takes - 0.02, RESTS_AT, carries)
    .on(T.takes + 0.02, RESTS_AT, carries)
    .on(T.takes + 0.09, RESTS_AT, carries, [-0.012, 0.024, 0])
    .on(T.there, onGot, carries)
    .on(T.there + 0.03, onGot, carries)
    .on(T.there + 0.09, mid, ends.r, [-0.02, 0.03, -0.004], 1)
    .on(T.shifts, mid, ends.r)
    .on((T.shifts + T.splits) / 2, flat(-0.07, S[1] + 0.022, S[2], -3), ends.r)
    .on(T.splits, packet('r'), ends.r)
  if (got > 0) l.on(0, mid, ends.l, [0.012, 0.006, 0], 0.5)
  else l.rest(0).rest(0.24).on(0.42, mid, ends.l, [0.08, 0.07, -0.05], 1)
  l.on(T.there, mid, ends.l, [0.05, 0.03, -0.01], 1)
    .on(T.shifts - 0.03, mid, ends.l)
    .on(T.shifts, mid, ends.l)
    .on(T.splits, packet('l'), ends.l)
  for (const [track, side] of [
    [r, 'r'],
    [l, 'l'],
  ] as const) {
    const m = side === 'r' ? -1 : 1
    const out: Hold = { at: riffles[side].at, grip: thumbOut(riffles[side].grip) }
    track
      // The thumbs come in under the corners as they lift them, and out as the last of them fall.
      .on(T.lifts[0], packet(side), out, [0, 0.007, 0])
      .on(T.lifts[1], packet(side), riffles[side])
      .on(T.drops[0], packet(side), riffles[side])
      .on(T.drops[0] + 0.12, packet(side), riffles[side], [0, 0, -0.0045])
      .on(T.drops[1] - 0.1, packet(side), riffles[side], [0, 0, -0.0045])
      .on(T.drops[1] + 0.02, packet(side), out, [0, 0.008, -0.004])
      .on(T.meets[0], packet(side), ends[side])
      .on(T.meets[1], outer(side, CLOSE), ends[side])
      .on(T.bends[1], outer(side, BENT), ends[side], [m * 0.007, 0.005, 0])
      .on(T.falls[0], outer(side, BENT), ends[side], [m * 0.007, 0.005, 0])
      .on(T.falls[1], outer(side, ONE), ends[side])
      // Off it and against it again.
      .on(T.square + 0.06, outer(side, ONE, [m * 0.012, 0.002, 0]), ends[side], [0, 0, 0], 0.4)
      .on(T.taps, outer(side, ONE), ends[side])
  }
  // Stripped: the right hand lifts it all and the left takes the top off it, a few at a time.
  const [UP, DOWN] = [flat(-0.07, S[1] + 0.034, S[2]), flat(0.036, S[1], S[2])]
  r.on(T.strips - 0.06, mid, ends.r).on(T.strips + 0.04, UP, ends.r)
  l.on(T.strips - 0.12, mid, ends.l).on(T.strips - 0.04, mid, ends.l, [0.024, 0.012, 0], 0.5)
  const handful = STRIPS.length - 2
  const stripAt = (n: number) => T.strips + 0.08 + n * T.each
  const [STOOD, LAID] = [
    (n: number): Frame => ({ ...UP, p: add(UP.p, [0, (STRIPS[handful - n] ?? 0) * THICK, 0]) }),
    (n: number): Frame => ({
      ...DOWN,
      p: add(DOWN.p, [0, (PACK - (STRIPS[handful + 1 - n] ?? 0)) * THICK, 0]),
    }),
  ]
  for (let n = 0; n < handful; n++)
    l.on(stripAt(n), STOOD(n), ends.l)
      .on(stripAt(n) + T.each * 0.24, STOOD(n), ends.l, [0.03, 0.012, 0])
      .on(stripAt(n) + T.each * 0.56, LAID(n), ends.l)
      .on(stripAt(n) + T.each * 0.76, LAID(n), ends.l, [0.014, 0.026, 0], 1)
  const lastDown = stripAt(handful) + 0.1
  const heap: Frame = { ...DOWN, p: add(DOWN.p, [0, (PACK - (STRIPS[1] ?? 0)) * THICK, 0]) }
  r.on(stripAt(handful) - 0.03, UP, ends.r)
    .on(lastDown, heap, ends.r)
    .on(lastDown + 0.06, heap, ends.r, [-0.012, 0.012, 0], 0.7)
    .on(T.stripped - 0.02, DOWN, ends.r)
    .on(T.stripped + 0.08, DOWN, ends.r)
  l.on(lastDown + 0.04, DOWN, ends.l, [0.014, 0.006, 0], 0.7).on(T.stripped - 0.02, DOWN, ends.l)
  // Cut: the top half off and in front, and what it left on top of it.
  const [FRONT, OVER] = [flat(-0.06, S[1], S[2] + 0.09), HALFWAY * THICK]
  const half: Frame = { ...DOWN, p: add(DOWN.p, [0, OVER, 0]) }
  const onTop: Frame = { ...FRONT, p: add(FRONT.p, [0, OVER, 0]) }
  const [c0, c1] = [T.cuts, T.cut]
  const c = (k: number) => lerp(c0, c1, k)
  r.on(c0 - 0.04, half, ends.r)
    .on(c(0.16), half, ends.r, [-0.03, 0.022, 0.03])
    .on(c(0.36), FRONT, ends.r)
    .on(c(0.46), FRONT, ends.r, [-0.014, 0.024, -0.02], 0.8)
    .on(c(0.6), DOWN, ends.r)
    .on(c(0.65), DOWN, ends.r)
    .on(c(0.8), DOWN, ends.r, [-0.045, 0.034, 0.04])
    .on(c1, onTop, ends.r)
    .on(c1 + 0.03, onTop, ends.r)
  l.on(T.stripped + 0.1, DOWN, ends.l, [0.03, 0.03, -0.02], 0.8)
    .on(T.stripped + 0.22, DOWN, ends.l, [0.08, 0.065, -0.06], 1)
    .rest(T.cut + 0.1)
  // Picked up whole and put back where it lives.
  r.on((c1 + T.carries) / 2, stood(FRONT), carries, [0, 0.038, -0.008], 1.2)
    .on(T.carries - 0.03, stood(FRONT), carries)
    .on(T.carries, stood(FRONT), carries)
    .on(T.back - 0.07, RESTS_AT, carries, [-0.012, 0.022, 0])
    .on(T.back, RESTS_AT, carries)
    .on(T.back + 0.04, RESTS_AT, carries)
    .on(T.back + 0.14, RESTS_AT, carries, [-0.01, 0.045, 0], 1.3)
    .rest(T.back + 0.6)
  const body: [number, Partial<Pose>][] = [
    [0, {}],
    [T.takes, { lean: 4, hp: 9, gp: 9, hy: 5 }],
    [T.splits, { lean: 5, hp: 12, gp: 12 }],
    [T.drops[1], { lean: 6, hp: 14, gp: 13 }],
    [T.bends[1], { lean: 5, hp: 13, gp: 12, shrug: 2 }],
    [T.square, { lean: 4, hp: 10, gp: 10 }],
    // The strip he can do without looking.
    [T.strips + 0.25, { lean: 4, hp: 2, gp: -1, hy: 18, gy: 6, twist: 3 }],
    [T.stripped - 0.15, { lean: 4, hp: 2, gp: -1, hy: -18, gy: -6, twist: -3 }],
    [T.cuts + 0.1, { lean: 6, hp: 11, gp: 11, hy: 2 }],
    [T.cut, { lean: 7, hp: 11, gp: 11, hy: -4, twist: -4 }],
    [T.back, { lean: 4, hp: 9, gp: 9, hy: 5 }],
    [T.back + 0.7, {}],
  ]

  /** Two halves on their way into each other, or one bent pack on its way flat. */
  const together = (t: number, out: Cards) => {
    const shut = span(t, T.meets[0], T.meets[1])
    const wide =
      t < T.meets[1]
        ? lerp(APART, CLOSE, shut)
        : t < T.bends[1]
          ? lerp(CLOSE, BENT, span(t, T.meets[1], T.bends[1]))
          : lerp(BENT, ONE, span(t, T.falls[0], T.falls[1]))
    const rise = 1 - span(t, T.lifts[0], T.lifts[1])
    const dropping = T.drops[1] - T.drops[0]
    for (let i = 0; i < PACK; i++) {
      // The lower half is the left hand's. Each card's place in the pile it makes: turn and turn about.
      const left = i < HALFWAY
      const own = left ? i : i - HALFWAY
      const place = own * 2 + (left ? 0 : 1)
      const s = left ? 1 : -1
      if (t < T.meets[0]) {
        const falls = T.drops[0] + (place / PACK) * dropping
        const up =
          LIFTS *
          (1 - rise) *
          (1 - 0.12 * span(t, T.drops[0], falls)) *
          (1 - span(t, falls, falls + 0.06))
        const down = span(t, falls, falls + 0.06)
        const frame = packet(left ? 'l' : 'r')
        // From the outer end in: the card keeps its length however it is bent.
        let [x, y] = [-HALF.l, 0]
        const line: V3[] = []
        for (let row = 0; row < ROWS; row++) {
          if (row > 0) {
            const step = (2 * HALF.l) / (ROWS - 1)
            const near = Math.max(0, along(row) + AFOOT) / (HALF.l + AFOOT)
            const before = Math.max(0, along(row - 1) + AFOOT) / (HALF.l + AFOOT)
            const dy = up * (near ** 2 - before ** 2)
            y += dy
            x += Math.sqrt(Math.max(0, step * step - dy * dy))
          }
          // Its inner end lies on what fell before it, its outer end still on its own half.
          const in01 = Math.max(0, (row / (ROWS - 1) - 0.45) / 0.55)
          line.push([-s * x, y + lerp(own, place, down * ease(in01)) * THICK, 0])
        }
        bend(out, i, frame, (row) => line[row] ?? [0, 0, 0])
        aside(out, i, frame)
        continue
      }
      const falls = T.falls[0] + (place / PACK) * (T.falls[1] - T.falls[0] - 0.12)
      const steep = STEEP * span(t, T.meets[1], T.bends[1]) * (1 - ease((t - falls) / 0.12))
      const whole = wide / drawnIn(steep)
      const toe = (shut - 1) * TOED * s
      const frame = flat(...S, 0)
      const loose = (luck(i, 5) - 0.5) * 0.0016 * (1 - span(t, T.falls[0], T.falls[1]))
      bend(out, i, frame, (row) => {
        // Measured from the left hand's end, which is across to his left.
        const far = left ? HALF.l - along(row) : whole - HALF.l - along(row)
        const [x, y, a] = arched(far, whole, steep)
        const lie = lerp(lerp(own, place, ease(left ? 1 - row / 8 : row / 8)), place, shut) * THICK
        const askew = (toe * Math.PI) / 180
        const across = along(row) * askew
        return [wide / 2 - x + lie * Math.sin(a), y + lie * Math.cos(a), loose + across]
      })
      aside(out, i, frame)
    }
  }
  /** A card along the rail has its side toward him. */
  const aside = (out: Cards, i: number, frame: Frame) => {
    const [x, y, z] = turned(frame.q, [0, 0, -1])
    const base = i * EACH + ROWS * 3
    out[base] = x
    out[base + 1] = y
    out[base + 2] = z
  }
  const unEnd = { r: inverse(ends.r.at), l: inverse(ends.l.at) }
  const held = (side: Side, t: number): Frame =>
    stood(times((side === 'r' ? r : l).frame(t), unEnd[side]))
  return {
    length: T.back + 0.75,
    r,
    l,
    body,
    pack: (t, out) => {
      if (t < T.there) {
        pile(out, 0, PACK - got, t < T.takes ? RESTS_AT : times(r.frame(t), uncarry))
        heaped(out, PACK - got)
      } else if (t < T.shifts) pile(out, 0, PACK, stood(mid))
      else if (t < T.splits) {
        pile(out, 0, HALFWAY, held('l', t))
        const top = held('r', t)
        // On the lower half until it is clear of it.
        const clear = 1 - span(t, T.shifts, T.splits)
        pile(out, HALFWAY, PACK, { ...top, p: add(top.p, [0, OVER * clear, 0]) })
      } else if (t < T.falls[1]) together(t, out)
      else if (t < T.strips - 0.06) pile(out, 0, PACK, stood(mid), 0, 0.0006)
      else if (t < T.stripped) {
        for (let n = 0; n <= handful; n++) {
          const [from, to] = [STRIPS[handful - n] ?? 0, STRIPS[handful + 1 - n] ?? 0]
          const [off, lands] =
            n < handful
              ? [stripAt(n), stripAt(n) + T.each * 0.56]
              : [stripAt(handful) - 0.03, lastDown]
          const under = PACK - to
          if (t < off) pile(out, from, to, held('r', t), from)
          else if (t < lands) pile(out, from, to, held(n < handful ? 'l' : 'r', t))
          else
            pile(
              out,
              from,
              to,
              stood(DOWN),
              under,
              lerp(0.0022, 0.0005, span(t, lastDown, T.stripped)),
            )
        }
      } else {
        // What was on top when it was stripped is underneath now; they are all alike, so count them afresh.
        const [first, second] = [
          [HALFWAY, PACK],
          [0, HALFWAY],
        ] as const
        if (t < c0 - 0.04) pile(out, 0, PACK, stood(DOWN))
        else {
          if (t < c(0.36)) pile(out, ...first, held('r', t))
          else if (t < T.carries) pile(out, ...first, stood(FRONT))
          if (t < c(0.65)) pile(out, ...second, stood(DOWN))
          else if (t < c1) pile(out, ...second, held('r', t))
          else if (t < T.carries)
            pile(
              out,
              ...second,
              stood(FRONT),
              HALFWAY,
              lerp(0.0016, 0.0004, span(t, c1, T.carries)),
            )
          if (t >= T.carries) {
            const whole = t < T.back ? times(r.frame(t), uncarry) : RESTS_AT
            pile(out, ...first, whole)
            pile(out, ...second, whole, HALFWAY)
          }
        }
      }
      return PACK
    },
  }
}
export const SHUFFLES = shuffling().length
/** From its first movement to the pack's being whole and square again, if he is stopped there. */
const SQUARED = T.square
/** What there is to hear in a shuffle and when, at his own pace: a riffle, a bridge, and what taps or lands. */
const HEARD = {
  riffle: T.drops as readonly [from: number, to: number],
  bridge: T.falls as readonly [from: number, to: number],
  squares: [T.square, T.taps, T.stripped] as number[],
  strips: Array.from(
    { length: STRIPS.length - 2 },
    (_, n) => T.strips + 0.08 + (n + 0.56) * T.each,
  ),
  cuts: [lerp(T.cuts, T.cut, 0.36), T.cut],
  down: T.back as number,
}
export type Heard = typeof HEARD
/** The same for one that is hurried. */
export const heardAt = (pace = 1): Heard => {
  const at = (t: number) => (t < SQUARED ? t / pace : t - SQUARED + SQUARED / pace)
  const [riffle, bridge] = [HEARD.riffle, HEARD.bridge]
  return {
    riffle: [at(riffle[0]), at(riffle[1])],
    bridge: [at(bridge[0]), at(bridge[1])],
    squares: HEARD.squares.map(at),
    strips: HEARD.strips.map(at),
    cuts: HEARD.cuts.map(at),
    down: at(HEARD.down),
  }
}
/** The same work done that much quicker as far as the first time the pack is square, and as ever from there. */
export function quicker(work: Work, pace: number): Work {
  const turn = SQUARED / pace
  const at = (t: number) => (t < turn ? t * pace : t + SQUARED - turn)
  return {
    length: work.length - SQUARED + turn,
    r: { value: (t) => work.r.value(at(t)), frame: (t) => work.r.frame(at(t)) },
    l: { value: (t) => work.l.value(at(t)), frame: (t) => work.l.frame(at(t)) },
    body: work.body.map(([t, pose]) => [t < SQUARED ? t / pace : t - SQUARED + turn, pose]),
    pack: (t, out) => work.pack(at(t), out),
  }
}

// ---------------------------------------------------------------------------------------------
// What he does with a pack while nobody has asked him for a card.

const ROUND = { hp: -3, gp: -2 } as const
/** A long look round the table with his hands in his lap: one side of it and then the other. */
export function surveying(): Work {
  const still = new Track('r').rest(0).rest(3.1)
  return {
    length: 3.1,
    r: still,
    l: new Track('l').rest(0).rest(3.1),
    body: [
      [0, {}],
      [0.55, { ...ROUND, hy: 26, gy: 10, twist: 3 }],
      [1.15, { ...ROUND, hy: 20, gy: 6, twist: 3, smileR: 0.16 }],
      [1.8, { ...ROUND, hy: -22, gy: -10, twist: -3, smileR: 0.2 }],
      [2.45, { ...ROUND, hy: -26, gy: -7, twist: -3, smileR: 0.1 }],
      [3.1, {}],
    ],
    pack: (_, out) => {
      pile(out, 0, PACK, RESTS_AT)
      return PACK
    },
  }
}

/** The other hand drawn back off the pack while this one is at it. */
const makesWay = (l: Track, from: number, to: number) => {
  const aside: V3 = [0.102, 0.03, -0.066]
  const top: Frame = { p: within(RESTS_AT, [0, FULL, 0]), q: RESTS_AT.q }
  l.rest(0)
    .on(from, top, steadies, aside, 1)
    .on(to, top, steadies, aside, 1)
    .rest(to + 0.6)
}

/** The pack picked up a finger's breadth and let down on its stand twice, to have its edges true. */
export function squaring(): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  r.rest(0)
    .on(0.52, RESTS_AT, carries, [-0.012, 0.05, 0], 1.4)
    .on(0.72, RESTS_AT, carries)
    .on(0.78, RESTS_AT, carries)
    .on(0.96, RESTS_AT, carries, [0, 0.02, 0])
    .on(1.1, RESTS_AT, carries)
    .on(1.22, RESTS_AT, carries, [0, 0.011, 0])
    .on(1.34, RESTS_AT, carries)
    .on(1.5, RESTS_AT, carries, [-0.002, 0.004, 0], 0.4)
    .on(1.72, RESTS_AT, carries, [-0.012, 0.05, 0], 1.3)
    .rest(2.3)
  makesWay(l, 0.34, 1.7)
  return {
    length: 3.7,
    r,
    l,
    body: [
      [0, {}],
      [0.5, { lean: 2, hp: 9, gp: 9, hy: 7 }],
      [1.3, { lean: 2, hp: 10, gp: 10, hy: 7, twist: 2 }],
      // And up, to see whether anybody is ready.
      [1.85, { ...ROUND, hy: -14, gy: -8 }],
      [2.7, { ...ROUND, hy: 14, gy: 8, smileL: 0.14 }],
      [3.7, {}],
    ],
    pack: (t, out) => {
      pile(out, 0, PACK, t > 0.78 && t < 1.34 ? times(r.frame(t), uncarry) : RESTS_AT)
      return PACK
    },
  }
}

/** A slow cut with the one hand: the top half set down in front, the rest on it, and home again. */
export function cutting(): Work {
  const [r, l] = [new Track('r'), new Track('l')]
  const up = (PACK / 2) * THICK
  const raised = (frame: Frame): Frame => ({ p: add(frame.p, [0, up, 0]), q: frame.q })
  const front: Frame = { p: [0.032, ON, 0.652], q: facing(14) }
  const mid = (k: number, lift: number): Frame => {
    const { p, q } = between(RESTS_AT, front, k)
    return { p: add(p, [0, lift, 0]), q }
  }
  r.rest(0)
    .on(0.56, raised(RESTS_AT), carries, [-0.014, 0.045, 0], 1.4)
    .on(0.78, raised(RESTS_AT), carries)
    .on(0.86, raised(RESTS_AT), carries)
    .on(1.14, mid(0.42, 0.036), carries)
    .on(1.44, front, carries)
    .on(1.52, front, carries)
    .on(1.72, mid(0.18, 0.05), carries, [-0.01, 0, 0], 1.4)
    .on(1.98, RESTS_AT, carries)
    .on(2.06, RESTS_AT, carries)
    .on(2.34, mid(0.45, 0.042), carries)
    .on(2.68, raised(front), carries)
    .on(2.76, raised(front), carries)
    // Down round the whole of it, and squared as it is taken.
    .on(2.92, front, carries, [-0.002, 0.004, 0], 0.5)
    .on(3.04, front, carries)
    .on(3.36, mid(0.5, 0.03), carries)
    .on(3.7, RESTS_AT, carries)
    .on(3.78, RESTS_AT, carries)
    .on(3.98, RESTS_AT, carries, [-0.012, 0.048, 0], 1.3)
    .rest(4.55)
  makesWay(l, 0.36, 3.95)
  return {
    length: 4.6,
    r,
    l,
    body: [
      [0, {}],
      [0.6, { lean: 3, hp: 9, gp: 9, hy: 6 }],
      [1.3, { lean: 3, hp: 9, gp: 10, hy: 2, twist: 2 }],
      // The second half of it he can do while he looks at somebody.
      [1.95, { lean: 3, hp: 0, gp: -1, hy: -16, gy: -8, smileR: 0.12 }],
      [2.6, { lean: 3, hp: 1, gp: 0, hy: -12, gy: -5, smileR: 0.2 }],
      [3.1, { lean: 3, hp: 9, gp: 9, hy: 4 }],
      [3.8, { lean: 2, hp: 7, gp: 7, hy: 7 }],
      [4.6, {}],
    ],
    pack: (t, out) => {
      const half = PACK / 2
      const has = times(r.frame(t), uncarry)
      if (t >= 3.04) pile(out, 0, PACK, t < 3.7 ? has : RESTS_AT)
      else {
        // The bottom cards are counted first: they are the ones that stay, and then the ones on top.
        pile(out, 0, half, t < 2.06 ? RESTS_AT : t < 2.68 ? has : raised(front))
        pile(out, half, PACK, t < 0.86 ? raised(RESTS_AT) : t < 1.44 ? has : front)
      }
      return PACK
    },
  }
}

// ---------------------------------------------------------------------------------------------
// One thing after another.

/** How long one thing takes to run into the next. */
const RUNS = 0.34
export interface Stint {
  at: number
  /** What it is, or null when his hands are wanted for something the pose alone does. */
  work: Work | null
  /** How many cards the pack has while nothing is being done with it. */
  left: number
}
export interface Hands {
  r: number[]
  l: number[]
  body: Partial<Pose>
}
const STILL = [0, 0, 0, 0, 0, 0, ...RELAXED, 0]

/** What a run of pose keys comes to at a moment: through every one of them, and never past it. */
export function posed(keys: Keys, t: number): Partial<Pose> {
  const last = keys.length - 1
  const i = Math.min(
    last - 1,
    keys.findLastIndex(([at]) => at <= t),
  )
  const [a, b] = [keys[i], keys[i + 1]]
  if (a === undefined || b === undefined || t >= b[0]) return {}
  const names = new Set<keyof Pose>()
  for (const key of keys.slice(Math.max(0, i - 1), i + 3))
    for (const name of Object.keys(key[1])) names.add(name as keyof Pose)
  const out: Partial<Pose> = {}
  const long = b[0] - a[0]
  const k = (t - a[0]) / long
  for (const name of names) {
    const value = (key: Keys[number]) => key[1][name] ?? 0
    const slope = (value(b) - value(a)) / long
    const through = (end: Keys[number], next: Keys[number] | undefined) => {
      if (next === undefined) return 0
      const other = (value(next) - value(end)) / (next[0] - end[0])
      return slope * other <= 0 ? 0 : (2 * slope * other) / (slope + other)
    }
    const [m0, m1] = [through(a, keys[i - 1]), through(b, keys[i + 2])]
    out[name] =
      value(a) * (1 + 2 * k) * (1 - k) ** 2 +
      value(b) * k * k * (3 - 2 * k) +
      long * k * (1 - k) * (m0 * (1 - k) - m1 * k)
  }
  return out
}
function joined(a: Partial<Pose>, b: Partial<Pose>, k: number): Partial<Pose> {
  const out: Partial<Pose> = {}
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Pose>)
    out[name] = lerp(a[name] ?? 0, b[name] ?? 0, k)
  return out
}

/** Which stint he is on, and how far the one before it has let go. */
function running(stints: readonly Stint[], t: number): readonly [now: number, k: number] {
  const now = stints.findLastIndex(({ at }) => at <= t)
  const since = t - (stints[now]?.at ?? 0)
  const before = stints[now - 1]
  const busy =
    before !== undefined && before.at + (before.work?.length ?? 0) > (stints[now]?.at ?? 0)
  return [now, busy ? ease(since / RUNS) : 1]
}
export function handsAt(stints: readonly Stint[], t: number, upTo = stints.length): Hands {
  const seen = upTo === stints.length ? stints : stints.slice(0, upTo)
  const [now, k] = running(seen, t)
  const stint = seen[now]
  const since = t - (stint?.at ?? 0)
  const work = stint?.work ?? null
  const mine: Hands =
    work === null || since >= work.length
      ? { r: STILL, l: STILL, body: {} }
      : { r: work.r.value(since), l: work.l.value(since), body: posed(work.body, since) }
  if (k >= 1) return mine
  const was = handsAt(seen, t, now)
  const both = (a: readonly number[], b: readonly number[]) =>
    a.map((x, i) => {
      const y = b[i] ?? 0
      return i === 3 ? x + (y - 360 * Math.round((y - x) / 360) - x) * k : lerp(x, y, k)
    })
  return { r: both(was.r, mine.r), l: both(was.l, mine.l), body: joined(was.body, mine.body, k) }
}
const spare = [vacant(), vacant(), vacant()]
/** Where the pack is, into `out`; answers how many cards of it there are. */
export function packAt(
  stints: readonly Stint[],
  t: number,
  out: Cards,
  upTo = stints.length,
  deep = 0,
): number {
  const seen = upTo === stints.length ? stints : stints.slice(0, upTo)
  const [now, k] = running(seen, t)
  const stint = seen[now]
  const work = stint?.work ?? null
  let count = stint?.left ?? PACK
  if (work === null) pile(out, 0, count, RESTS_AT)
  else count = work.pack(Math.min(t - (stint?.at ?? 0), work.length), out)
  const was = spare[deep]
  if (k >= 1 || was === undefined) return count
  const before = packAt(seen, t, was, now, deep + 1)
  for (let i = 0; i < Math.min(count, before) * EACH; i++)
    out[i] = lerp(was[i] ?? 0, out[i] ?? 0, k)
  return count
}
/** Whether any card of it is moving, or is about to have been. */
export function stirring(stints: readonly Stint[], t: number): boolean {
  const stint = stints.findLast(({ at }) => at <= t)
  return stint !== undefined && t - stint.at <= Math.max(RUNS, stint.work?.length ?? 0) + 0.1
}
