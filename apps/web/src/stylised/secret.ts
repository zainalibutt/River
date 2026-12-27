/**
 * The other train.
 *
 * Three quick clicks on the lamp over the table, or the viewer's own midnight, and something draws
 * alongside in the dark. It is weather, not news: when it comes depends on a click or a clock and on
 * nothing about the hand, and everything about it follows from how long ago it was called.
 */

import { type Beat, type Channel, gestureLength, type Keys, type Look, type Pose } from './motion'
import { type Act, DEALER, HERO, HERO_AT, SEATS, type Spot } from './stage'

/** Seconds from being called to the night being as it was. */
export const LENGTH = 28

export interface Ghost {
  /** How far the room's own lights go down for it, 0 to 1. The table lamp never does. */
  dim: number
  /** How much of the lights in the sky there is. */
  sky: number
  /** How much of the train there is. */
  train: number
  /** Where its nose is along the line, metres from the middle of this carriage. */
  front: number
  /** The passenger's hand on their hat, and then how far off the hat is. */
  hand: number
  hat: number
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const between = (t: number, from: number, full: number, going: number, gone: number) =>
  ease((t - from) / (full - from)) * (1 - ease((t - going) / (gone - going)))

/** Metres behind the nose: the coaches, and the window with somebody at it. */
export const ENGINE = 7.4
export const COACH = 8.9
export const PITCH = 2.05
export const FIRST = 1.18
export const PASSENGER = ENGINE + COACH + FIRST + PITCH

/** Where the nose is, and how fast it is going there: up fast from behind, level for a while, away. */
const RUN: readonly (readonly [t: number, at: number, speed: number])[] = [
  [1.6, -12, 5.6],
  [5, 6.2, 3.6],
  [9.4, PASSENGER - 1.0, 1.05],
  [14.6, PASSENGER + 0.9, 0.42],
  [18, PASSENGER + 6, 3.4],
  [23, PASSENGER + 34, 8],
]

export function frontAt(since: number): number {
  const first = RUN[0] as (typeof RUN)[number]
  if (since <= first[0]) return first[1] + (since - first[0]) * first[2]
  for (let i = 1; i < RUN.length; i++) {
    const [a, b] = [RUN[i - 1], RUN[i]] as [(typeof RUN)[number], (typeof RUN)[number]]
    if (since > b[0]) continue
    const d = b[0] - a[0]
    const k = (since - a[0]) / d
    const [k2, k3] = [k * k, k * k * k]
    return (
      (2 * k3 - 3 * k2 + 1) * a[1] +
      (k3 - 2 * k2 + k) * d * a[2] +
      (3 * k2 - 2 * k3) * b[1] +
      (k3 - k2) * d * b[2]
    )
  }
  const last = RUN.at(-1) as (typeof RUN)[number]
  return last[1] + (since - last[0]) * last[2]
}

/** The hat is off while they are level. */
const HAT_AT = 11.6

/** All of it, from the seconds since it was called. `calm` has it fade in alongside and out again, going nowhere. */
export function ghostAt(since: number, calm = false): Ghost | null {
  if (since < 0 || since >= LENGTH) return null
  return {
    dim: between(since, 0.1, 2.2, 21, 27),
    sky: between(since, 0.4, 3.6, 22.5, LENGTH),
    train: calm ? between(since, 3, 8, 17, 23) : between(since, 1.4, 3.4, 21.5, 23.5),
    front: calm ? PASSENGER + (since - 12.5) * 0.05 : frontAt(since),
    hand: between(since, HAT_AT - 1.1, HAT_AT - 0.3, HAT_AT + 2.6, HAT_AT + 3.5),
    hat: between(since, HAT_AT - 0.2, HAT_AT + 0.7, HAT_AT + 1.7, HAT_AT + 2.7),
  }
}

/** 1 while the lights may go down, 0 while the viewer is deciding, and a moment getting from one to the other. */
export function lightsUp(
  decisions: readonly (readonly [from: number, to: number])[],
  t: number,
): number {
  return decisions.reduce(
    (k, [from, to]) => k * (1 - ease((t - from) / 0.7) * (1 - ease((t - to) / 1.5))),
    1,
  )
}

/** Where the other train runs: outside the far windows. */
const LINE = -4.4

/** How far round somebody looks at it, in degrees: chin on the shoulder, for whoever has their back to it. */
const ROUND = 114

/** Degrees round to somewhere along the line outside, from straight ahead of a chair. */
function bearing(from: { x: number; z: number; facing: number }, x: number): number {
  const turn = Math.atan2(x - from.x, LINE - from.z) - from.facing
  return (Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI
}

/**
 * The angle to a point beyond the glass from a chair, further round than anybody looks at the table.
 * Whoever has to look behind them picks a shoulder and keeps to it.
 */
function overShoulder(from: { x: number; z: number; facing: number }, x: number, side: number) {
  let yaw = bearing(from, x)
  if (Math.abs(yaw) > 90 && Math.sign(yaw) !== side) yaw = side * ROUND
  return { yaw: Math.max(-ROUND, Math.min(ROUND, yaw)), pitch: -4 }
}

/** How long somebody's own business keeps them, once they have done it. */
const KEPT = 2.4
/** When a seat is wanted at the table: from being asked until they have answered, and a moment after. */
function wanted(seat: number, acts: readonly Act[]): (readonly [from: number, to: number])[] {
  return acts
    .filter((act) => 'seat' in act && act.seat === seat)
    .map((act, i, own) => {
      const next = own[i + 1]
      if (act.kind === 'turn')
        return [act.at, next === undefined ? Number.POSITIVE_INFINITY : next.at] as const
      return [act.at, (act.kind === 'look' ? act.until : act.at) + KEPT] as const
    })
}

/**
 * Everybody who has nothing to do turns to see it, all the way round if they must, and goes on looking
 * whatever the others do. Somebody the table is waiting for goes on with what they were doing, and looks
 * when they have done it.
 */
export function ghostLooks(
  seat: number,
  acts: readonly Act[],
  looks: readonly Look[],
  start: number,
): Look[] {
  const at = seat === HERO ? HERO_AT : SEATS[seat]
  if (at === undefined) return [...looks]
  const busy = wanted(seat, acts)
  const free = (t: number) => busy.every(([from, to]) => t < from || t >= to)
  // Whoever is facing it sees it first, and the rest turn to see what they are looking at.
  const behind = Math.abs(bearing(at, -1.3)) > 80
  const late = (behind ? 0.5 : 0) + ((seat * 37) % 10) * 0.07
  const side = bearing(at, -1.3) < 0 ? -1 : 1
  const seen = (t: number): Look => {
    const x = Math.min(0, -2.6 + Math.max(0, t - start - 2.9) * 0.4)
    return { at: t, ...overShoulder(at, x, side) }
  }
  const back = start + 17.2 + late * 1.4
  const watching = [2.6, 6.4, 11]
    .map((after) => start + after + late)
    .concat(busy.map(([, to]) => to).filter((to) => to > start + 2.6 + late && to < back - 1.5))
    .filter(free)
  if (watching.length === 0) return [...looks]
  const since = Math.min(...watching)
  const kept = looks.filter((look) => look.at < since || look.at >= back || !free(look.at))
  const was = looks.findLast((look) => look.at <= back) ?? { at: 0, yaw: 0, pitch: 6 }
  // Neither round nor back in one go: a head that turns that far is seen to stop on the way.
  const [first, last] = [seen(since), seen(back)]
  const half = (look: Look, at: number): Look => ({ ...look, at, yaw: look.yaw * 0.5 })
  const round = watching.map((t) => (t === since && behind ? { ...first, at: t + 0.34 } : seen(t)))
  if (behind) round.push(half(first, since))
  if (free(back)) round.push(...(behind ? [half(last, back)] : []), { ...was, at: back + 0.34 })
  return [...kept, ...round].sort((a, b) => a.at - b.at)
}

/** Two fingers to the peak of a cap, a small bow, and down. */
const SALUTE: Keys = [
  [0, {}],
  [
    0.62,
    { rx: 0.02, ry: 0.41, rz: -0.06, rp: 34, rw: 6, rr: 62, rc: 0.22, rg: 0.2, hp: -3, lid: -0.05 },
  ],
  [
    1.0,
    {
      rx: 0.02,
      ry: 0.405,
      rz: -0.06,
      rp: 36,
      rw: 6,
      rr: 62,
      rc: 0.22,
      rg: 0.2,
      hp: 6,
      smileL: 0.3,
    },
  ],
  [
    1.45,
    {
      rx: 0.015,
      ry: 0.41,
      rz: -0.05,
      rp: 34,
      rw: 6,
      rr: 62,
      rc: 0.22,
      rg: 0.2,
      hp: 1,
      smileL: 0.3,
    },
  ],
  [2.3, {}],
]
const SALUTES_AT = 12.5

/** His work is asked of him this long before anybody could have known it was coming. */
const WARNING = 0.4
const LETS_GO = 0.5
const DOWN = SALUTE.at(-1)?.[0] ?? 0

/** As much of it as he had done by then, and his hand on its way back to the table. */
function brokenOff(after: number): Keys {
  const done = SALUTE.filter(([at]) => at < after)
  const [was, next] = [done.at(-1), SALUTE[done.length]]
  if (was === undefined || next === undefined) return SALUTE
  const k = ease((after - was[0]) / (next[0] - was[0]))
  const held: Partial<Pose> = {}
  for (const channel of Object.keys({ ...was[1], ...next[1] }) as Channel[]) {
    const from = was[1][channel] ?? 0
    held[channel] = from + ((next[1][channel] ?? 0) - from) * k
  }
  return [...done, [after, held], [after + LETS_GO, {}]]
}

/** The dealer answers the hat with his cap, unless he has a card to deal; and if one is wanted meanwhile, that is as far as it goes. */
export function salute(beats: readonly Beat[], start: number): Beat[] {
  const at = start + SALUTES_AT
  let ends = DOWN
  for (const beat of beats) {
    const length = beat.keys?.at(-1)?.[0] ?? gestureLength(beat.gesture)
    if (beat.at <= at && beat.at + length + 0.3 > at) return [...beats]
    if (beat.at > at) ends = Math.min(ends, beat.at + WARNING - at)
  }
  const keys = ends < DOWN - LETS_GO ? brokenOff(ends) : SALUTE
  return [...beats, { at, gesture: 'nod' as const, keys }]
}

/** He looks round at the glass too, unless he is in the middle of something. */
export function dealerSees(looks: readonly Look[], start: number): Look[] {
  // It is right behind him, and comes from his right.
  const seen = (at: number, x: number): Look => ({
    at: start + at,
    ...overShoulder(DEALER, x, -1),
  })
  const back = start + 16.6
  const was = looks.findLast((look) => look.at <= back) ?? { at: 0, yaw: 0, pitch: 8 }
  // Cards on the felt he has to look at; who is thinking about what can wait.
  const work = looks.filter((look) => look.at > start + 3.4 && look.at < back && look.pitch > 15)
  const again = work
    .map((look) => look.at + 2.4)
    .filter((at) => at < back - 1.5 && !work.some((look) => look.at < at && look.at > at - 2.3))
  return [
    ...looks.filter((look) => look.at <= start + 3.4 || look.at >= back || look.pitch > 15),
    // Round in two goes, as anybody would.
    { ...seen(3.4, -2.6), yaw: -ROUND / 2 },
    seen(3.8, -2.6),
    ...again.map((at) => seen(at - start, 0)),
    { ...was, at: back },
  ].sort((a, b) => a.at - b.at)
}

/** The lamp, near enough: the glass and the frame round it. */
const LAMP: Spot = [0, 2.1, 0]
const GLASS: Spot = [0.74, 0.17, 0.36]

/** Whether a line of sight goes through the lamp. */
export function hitsLamp(from: Spot, along: Spot): boolean {
  const o = [0, 1, 2].map((i) => ((from[i] ?? 0) - (LAMP[i] ?? 0)) / (GLASS[i] ?? 1))
  const d = [0, 1, 2].map((i) => (along[i] ?? 0) / (GLASS[i] ?? 1))
  const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0)
  const [a, b, c] = [dot(d, d), dot(o, d), dot(o, o) - 1]
  return b * b - a * c >= 0 && -b > 0
}

/** Three presses, the last no more than this after the first. Milliseconds. */
const QUICK = 3000
/** The presses so far, and whether this one makes three. */
export function pressed(
  before: readonly number[],
  at: number,
): { presses: number[]; rung: boolean } {
  const presses = [...before.filter((was) => at - was < QUICK), at]
  return presses.length >= 3 ? { presses: [], rung: true } : { presses, rung: false }
}

/** Milliseconds from a moment to the next midnight where the viewer is. */
export function untilMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()
}
