/**
 * People coming to the table, and leaving it.
 *
 * A seat that fills is somebody coming in by one of the two doors, round behind the chairs, and sitting
 * down; a seat that empties is the same the other way. All of it follows from which seats were taken and
 * when, and from the clock, so it can be stopped, or run backwards, like the rest of the performance.
 *
 * What is shown when the game does not wait for them:
 * - Cards are dealt to the place, not the person. They lie there face down until whoever they are for
 *   has sat down, and only then are looked at.
 * - Chips put in, or cards thrown away, for somebody not yet in their chair move without a hand on them,
 *   as the house would do it for them. They never do it from across the room, and it is not done again.
 * - Being dealt in makes everybody still on their feet walk faster, and somebody's turn coming up before
 *   they are seated makes them faster again. Nobody is ever put in their chair in one go.
 * - At a full table whoever has the chair by the viewer's left hand stands in front of that side of it for
 *   a moment. They do not set out, or get up, while the viewer has a decision to make, and are quick about
 *   it when one comes up on their way.
 * - Whoever is there when the viewer arrives is sitting down already.
 */

import { STYLISED_CAST, type StylisedId } from './cast'
import { deciding } from './director'
import { chance, risen } from './motion'
import { type Act, HERO, SEATS, type Seat, TABLE } from './stage'

type Point = readonly [x: number, z: number]

/** Somebody taking a seat, or getting up from it for good. */
export interface Coming {
  place: number
  at: number
  kind: 'in' | 'out'
}

/** Where the carriage ends, the middle of each door along it, and beyond them a lobby to one side of it. */
export const WALL = 3.15
export const DOORS = { left: -0.1, right: 1.75 } as const
export type Door = keyof typeof DOORS
const sideOf = (door: Door) => (door === 'left' ? -1 : 1)

/** How far behind the line of the rail people walk, and the furthest back there is room beside the far wall. */
const AISLE = 1.0
const FAR = -1.7
/** How far out from the rail somebody sits down, against where they end up: the chair is drawn in after. */
export const SHY = 0.07
/** Where the hips are in the frame somebody stands in, and the ankles: as they stand up for an all-in. */
export const HIPS = 0.08
const STANCE = { x: 0.15, z: 0.12 }

/** How each of them walks. */
export interface Gait {
  /** Metres a second when nothing hurries them. */
  pace: number
  /** How long their steps are, against most people's. */
  stride: number
  /** Half the distance between the lines their feet keep to. */
  wide: number
  /** How far the hips drop and turn at each step, the chest turns against them and the arms swing, in degrees. */
  sway: number
  turn: number
  arms: number
  lean: number
  /** How far the chin is up. */
  chin: number
}
const SUIT: Gait = {
  pace: 1.1,
  stride: 1,
  wide: 0.075,
  sway: 2.4,
  turn: 6,
  arms: 17,
  lean: 2.5,
  chin: 0,
}
const GAITS: Partial<Record<StylisedId, Partial<Gait>>> = {
  okoro: { pace: 0.98, wide: 0.095, sway: 3.4, turn: 7, arms: 14, lean: 0.5, chin: 3 },
  marlowe: { pace: 1.08, sway: 1.8, arms: 12, lean: 1.5, chin: 1 },
  ines: { pace: 1.04, stride: 0.95, wide: 0.04, sway: 5, turn: 9, arms: 12, lean: 0, chin: 4 },
  wren: { pace: 1.24, stride: 0.95, wide: 0.07, turn: 7, arms: 18, lean: 5, chin: -3 },
  sato: { pace: 1.0, stride: 0.88, wide: 0.06, sway: 1.5, turn: 4, arms: 8, lean: 2, chin: -1 },
  dolores: { pace: 1.02, stride: 0.88, wide: 0.07, sway: 4, turn: 8, arms: 19, lean: 2, chin: 3 },
  rafa: { pace: 1.14, stride: 1.05, wide: 0.085, sway: 3.8, turn: 8, arms: 22, lean: 0, chin: 4 },
  noor: { pace: 1.14, wide: 0.05, sway: 3, turn: 7, arms: 14, lean: 2.5 },
  amara: { pace: 1.12, wide: 0.05, sway: 3.6, turn: 8, arms: 15, lean: 1, chin: 2 },
  baptiste: { pace: 1.08, stride: 1.04, wide: 0.09, sway: 4.2, turn: 8, arms: 22, lean: 0, chin: 3 },
  ingrid: { pace: 1.02, stride: 0.95, wide: 0.045, sway: 2.6, turn: 5, arms: 9, lean: 0, chin: 5 },
  harjit: { pace: 0.98, wide: 0.09, sway: 3, turn: 6, arms: 15, lean: 1.5, chin: 1 },
  lucia: { pace: 1.1, stride: 0.98, wide: 0.045, sway: 5, turn: 9, arms: 19, lean: 0, chin: 4 },
  anton: { pace: 0.99, sway: 1.8, turn: 5, arms: 10, lean: 0, chin: 4 },
  mei: { pace: 1.2, stride: 0.86, wide: 0.05, sway: 2.6, turn: 6, arms: 17, lean: 4, chin: -3 },
  nyx: { pace: 1.0, wide: 0.035, sway: 4.4, turn: 8, arms: 10, lean: 1, chin: 2 },
  midas: { pace: 0.94, wide: 0.09, sway: 2.4, turn: 5, arms: 11, lean: -0.5, chin: 4 },
  samira: { pace: 1.06, stride: 0.95, wide: 0.05, sway: 3.6, turn: 7, arms: 13, lean: 1, chin: 1 },
} // biome-ignore format: a person a line
export const gaitOf = (id: StylisedId): Gait => ({ ...SUIT, ...GAITS[id] })

const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))
export const ease = (x: number) => {
  const c = clamp(x)
  return c * c * (3 - 2 * c)
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** The short way round from one bearing to another. */
export const round = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** A point in a sitter's own frame, on the floor of the room. */
const local = (seat: Seat, x: number, z: number): Point => {
  const [c, d] = [Math.cos(seat.facing), Math.sin(seat.facing)]
  return [seat.x + x * c + z * d, seat.z - x * d + z * c]
}

/** Behind the chairs, by the angle round the table from its right-hand end; the viewer's side is positive. */
function aisle(a: number): Point {
  const [x, z] = [Math.cos(a) * TABLE.rx, Math.sin(a) * TABLE.rz]
  const [nx, nz] = [x / TABLE.rx ** 2, z / TABLE.rz ** 2]
  const n = Math.hypot(nx, nz)
  return [x + (nx / n) * AISLE, Math.max(FAR, z + (nz / n) * AISLE)]
}
const angleOf = ([x, z]: Point) => Math.atan2(z / (TABLE.rz + AISLE), x / (TABLE.rx + AISLE))

/** Where the two at the bar stand: nobody is walked through. */
const AT_THE_BAR: readonly Point[] = [
  [2.16, -1.5],
  [2.3, -0.5],
]
const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Whether somebody on their feet at a place stands between the viewer and a part of the table. */
const inTheWay = (place: number) => place === 0 && SEATS.length > 6

/** Which door somebody uses, and which side of their chair they come round: 1 is the sitter's left. */
function approach(seat: Seat): { door: Door; side: 1 | -1 } {
  // The far corner by the bar cannot be got into past the people at it.
  const corner = seat.x > 0 && local(seat, 0, 0)[1] < -1
  const door: Door = seat.x < 0 || corner ? 'left' : 'right'
  if (door === 'left') return { door, side: seat.z > 0.2 ? 1 : -1 }
  return { door, side: seat.z > 1 ? -1 : 1 }
}

export interface Way {
  place: number
  kind: Coming['kind']
  door: Door
  side: 1 | -1
  gait: Gait
  /** How far it is. */
  metres: number
  /** How long the walking takes, unhurried, and when they are through the door. */
  lasts: number
  through: number
  /** When they have hold of the chair, and when they step in front of it (or out from it). */
  holds: number
  /** Where the hips are over the floor, and which way the body faces. */
  at: (time: number) => { x: number; z: number; facing: number; speed: number; steps: number }
  /** Where a footfall lands: the ankle, and which way the foot points. */
  foot: (step: number) => { x: number; z: number; facing: number; left: boolean }
  /** How long the step to it is. */
  length: (step: number) => number
}

const EVERY = 0.02
/** A smooth line through some points, as evenly spaced points of its own. */
function smooth(points: readonly Point[]): Point[] {
  const fine: Point[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const [b, c] = [points[i], points[i + 1]] as [Point, Point]
    const [a, d] = [
      points[i - 1] ?? [2 * b[0] - c[0], 2 * b[1] - c[1]],
      points[i + 2] ?? [2 * c[0] - b[0], 2 * c[1] - b[1]],
    ] as [Point, Point]
    // Spaced by the root of the distance, so that it neither loops nor swings out where points are close.
    const [t0, t1] = [0, Math.sqrt(far(a, b))]
    const t2 = t1 + Math.sqrt(far(b, c))
    const t3 = t2 + Math.sqrt(far(c, d))
    for (let k = 0; k < 24; k++) {
      const t = mix(t1, t2, k / 24)
      const between = (p: Point, q: Point, from: number, to: number): Point => {
        const u = (t - from) / Math.max(1e-6, to - from)
        return [mix(p[0], q[0], u), mix(p[1], q[1], u)]
      }
      const [ab, bc, cd] = [between(a, b, t0, t1), between(b, c, t1, t2), between(c, d, t2, t3)]
      fine.push(between(between(ab, bc, t0, t2), between(bc, cd, t1, t3), t1, t2))
    }
  }
  fine.push(points.at(-1) as Point)
  const out: Point[] = [fine[0] as Point]
  let [last, over] = [fine[0] as Point, 0]
  for (const next of fine.slice(1)) {
    let gap = far(last, next)
    while (over + gap >= EVERY) {
      const u = (EVERY - over) / gap
      last = [mix(last[0], next[0], u), mix(last[1], next[1], u)]
      out.push(last)
      gap = far(last, next)
      over = 0
    }
    over += gap
    last = next
  }
  return out
}

/** The whole of one person's walk, from beyond the door to standing at their place. */
function makeWay(seat: Seat, kind: Coming['kind']): Way {
  const { door, side } = approach(seat)
  const gait = gaitOf(seat.id)
  const out = sideOf(door)
  const [sill, enter]: [Point, Point] = [
    [out * WALL, DOORS[door]],
    [out * (WALL - 0.35), DOORS[door]],
  ]
  // From beside the door, where nobody at the table can see.
  const lobby = (
    [
      [0.6, 1.0],
      [0.57, 0.5],
      [0.32, 0.1],
    ] as const
  ).map(([x, z]): Point => [out * (WALL + x), DOORS[door] + z])
  // Beside the back of the chair, or, where somebody at the bar is in the way of that, beside its arm.
  let by = local(seat, side * 0.5, -0.5)
  let crowded = false
  if (AT_THE_BAR.some((who) => far(who, by) < 0.62)) {
    crowded = true
    by = local(seat, side * 0.56, -0.02)
  }
  by = [by[0], Math.max(FAR + 0.02, by[1])]
  const [start, end] = [angleOf([enter[0] - out * 0.35, enter[1]]), angleOf(by)]
  const turn = round(start, end)
  const points: Point[] = [...lobby, sill, enter]
  const stops = Math.floor(Math.abs(turn) / 0.3)
  for (let i = 1; i <= stops; i++) {
    const p = aisle(start + (turn * i) / (stops + 1))
    if (far(p, by) > 0.38 && far(p, enter) > 0.35) points.push(p)
  }
  points.push(by)
  if (!crowded) points.push(local(seat, side * 0.44, -0.14))
  // Nor do they brush past the two at the bar.
  for (const [i, p] of points.entries())
    for (const who of AT_THE_BAR) {
      const off = far(who, p)
      if (off < 0.6)
        points[i] = [who[0] + ((p[0] - who[0]) / off) * 0.6, who[1] + ((p[1] - who[1]) / off) * 0.6]
    }
  points.push(local(seat, side * 0.31, HIPS - SHY - 0.01), local(seat, 0, HIPS - SHY))
  const line = smooth(points)
  if (kind === 'out') line.reverse()
  const count = line.length
  const whole = (count - 1) * EVERY
  const on = (s: number): Point => {
    const x = s / EVERY
    const i = clamp(Math.floor(x), 0, count - 2)
    const [a, b] = [line[i], line[i + 1]] as [Point, Point]
    return [mix(a[0], b[0], x - i), mix(a[1], b[1], x - i)]
  }
  const nearest = (point: Point) => {
    let best = 0
    for (let i = 1; i < count; i++)
      if (far(line[i] as Point, point) < far(line[best] as Point, point)) best = i
    return best * EVERY
  }
  const reach = nearest(by)
  /** How far there is still to go to the place, or how far away from it they have got. */
  const off = (s: number) => (kind === 'in' ? whole - s : s)
  const close = off(reach)

  // Which way the body faces: along the walk, toward the chair with a hand on it, and then to the table.
  const bearing = (s: number) => {
    const [a, b] = [on(clamp(s - 0.14, 0, whole)), on(clamp(s + 0.14, 0, whole))]
    return Math.atan2(b[0] - a[0], b[1] - a[1])
  }
  const facing: number[] = []
  let kept = bearing(0)
  for (let i = 0; i < count; i++) {
    const s = i * EVERY
    const left = off(s)
    kept += round(kept, bearing(s))
    const toChair = seat.facing - side * (crowded ? 0.35 : 0.6)
    let face = kept
    const toward = (to: number, k: number) => {
      face += round(face, to) * k
    }
    if (kind === 'in') {
      toward(toChair, ease((close + 0.34 - left) / 0.42))
      toward(seat.facing, ease((close - 0.12 - left) / (close - 0.3)))
    } else {
      // Out sideways, and round toward the way they are going, not back through the chair.
      const away = seat.facing + side * 1.45
      toward(away, ease((close + 0.3 - left) / 0.3))
      toward(seat.facing, ease((close - 0.1 - left) / (close - 0.16)))
    }
    facing.push(face)
  }
  for (let i = 1; i < count; i++)
    facing[i] = (facing[i - 1] ?? 0) + round(facing[i - 1] ?? 0, facing[i] ?? 0)
  // Nobody turns in jerks.
  const turned = facing.map((_, i) => {
    let [sum, all] = [0, 0]
    for (let k = -9; k <= 9; k++) {
      const value = facing[clamp(i + k, 0, count - 1)] ?? 0
      const w = 10 - Math.abs(k)
      sum += value * w
      all += w
    }
    return sum / all
  })
  const face = (s: number) => {
    const x = clamp(s, 0, whole) / EVERY
    const i = clamp(Math.floor(x), 0, count - 2)
    return mix(turned[i] ?? 0, turned[i + 1] ?? 0, x - i)
  }

  // Slower round the chair than along the carriage, and slowest with a hand on it.
  const speed = (s: number) => {
    const left = off(s)
    const near = ease((close + 0.6 - left) / 0.6)
    const holding = Math.exp(-(((left - close) / 0.16) ** 2))
    const brisk = inTheWay(seat.index) ? 0.45 : 1
    const v =
      gait.pace * (1 - 0.44 * brisk * near) * (1 - (kind === 'in' ? 0.42 : 0.1) * brisk * holding)
    return Math.max(0.16, v * ease((left + 0.05) / 0.3))
  }
  // When they are how far along, and how many steps that has taken.
  const when = [0]
  const paces = [0]
  const stride = (s: number) => {
    const moving = bearing(s)
    // Sideways nobody takes long steps: the feet would cross.
    const ahead = Math.abs(Math.cos(round(moving, face(s))))
    return mix(0.15, 0.625 * speed(s) ** 0.6 * gait.stride, ahead)
  }
  for (let i = 1; i < count; i++) {
    const s = (i - 0.5) * EVERY
    when.push((when[i - 1] ?? 0) + EVERY / speed(s))
    paces.push((paces[i - 1] ?? 0) + EVERY / stride(s))
  }
  const lasts = when.at(-1) ?? 0
  // Both feet are together at the table, so the steps have to come out even there.
  const steps = Math.max(3, Math.round(paces.at(-1) ?? 0))
  const scale = (steps + (kind === 'in' ? 0.5 : 0.3)) / (paces.at(-1) ?? 1)
  const first = kind === 'in' ? 0 : -0.3
  const search = (list: readonly number[], value: number) => {
    let [low, high] = [0, list.length - 1]
    while (high - low > 1) {
      const mid = (low + high) >> 1
      if ((list[mid] ?? 0) <= value) low = mid
      else high = mid
    }
    const [a, b] = [list[low] ?? 0, list[high] ?? 1]
    return low + (value - a) / Math.max(1e-9, b - a)
  }
  const along = (time: number) => clamp(search(when, time), 0, count - 1) * EVERY
  const landing = (step: number) => {
    if (kind === 'in' && step >= steps) return whole
    if (kind === 'out' && step <= 0) return 0
    return search(paces, (step - first) / scale) * EVERY
  }
  // The foot on the side they are stepping to goes first, at the table.
  const leads = kind === 'in' ? steps : 1
  const lead = kind === 'in' ? side < 0 : side > 0
  const foot = (step: number) => {
    const s = landing(step)
    const left = (((step - leads) % 2) + 2) % 2 === 0 ? lead : !lead
    const home = kind === 'in' ? step >= steps : step <= 0
    const [x, z] = on(s)
    const f = face(s)
    const apart = home ? STANCE.x : mix(gait.wide, 0.11, ease((close - off(s)) / 0.3))
    const [c, d] = [Math.cos(f), Math.sin(f)]
    const aside = left ? apart : -apart
    const ahead = STANCE.z - HIPS
    return {
      x: x + aside * c + ahead * d,
      z: z - aside * d + ahead * c,
      facing: f + (home ? 0 : left ? 0.1 : -0.1),
      left,
    }
  }
  const timeAt = (s: number) => {
    const x = s / EVERY
    const i = clamp(Math.floor(x), 0, count - 2)
    return mix(when[i] ?? 0, when[i + 1] ?? 0, x - i)
  }
  return {
    place: seat.index,
    kind,
    door,
    side,
    gait,
    metres: whole,
    lasts,
    through: timeAt(nearest(sill)),
    holds: timeAt(reach),
    at: (time) => {
      const s = along(time)
      const [x, z] = on(s)
      const i = search(when, clamp(time, 0, lasts))
      const n = clamp(Math.floor(i), 0, count - 2)
      return {
        x,
        z,
        facing: face(s),
        speed: time <= 0 || time >= lasts ? 0 : speed(s),
        steps: first + scale * mix(paces[n] ?? 0, paces[n + 1] ?? 0, i - n),
      }
    },
    foot,
    length: (step) => landing(step) - landing(step - 1),
  }
}

let made: { seats: readonly Seat[]; ways: Map<string, Way> } = { seats: [], ways: new Map() }
/** One person's way in or out, for the carriage as it is set now. */
export function wayOf(place: number, kind: Coming['kind']): Way {
  if (made.seats !== SEATS) made = { seats: SEATS, ways: new Map() }
  const key = `${place}${kind}`
  const had = made.ways.get(key)
  if (had !== undefined) return had
  const seat = SEATS[place]
  if (seat === undefined) throw new Error(`nobody sits at ${place}`)
  const way = makeWay(seat, kind)
  made.ways.set(key, way)
  return way
}

/** Something that makes everybody on their feet get on with it, and by how much. */
interface Call {
  at: number
  more: number
}
/** Seconds a call takes to be felt, how long it lasts and how long it takes to wear off. */
const [FELT_IN, LASTS, WEARS] = [0.45, 9, 1]
const [DEALT_IN, WAITED_FOR] = [0.22, 0.2]
/** The sum of an ease over its own length, up to a point in it. */
const eased = (x: number) => {
  const c = clamp(x)
  return c ** 3 - c ** 4 / 2 + Math.max(0, x - 1)
}
/** The table's own time for people on their feet: it runs faster than the clock while they are hurried. */
const hurried = (calls: readonly Call[], t: number) =>
  calls.reduce(
    (sum, { at, more }) =>
      sum +
      more *
        (FELT_IN * eased((t - at) / FELT_IN) - WEARS * eased((t - at - FELT_IN - LASTS) / WEARS)),
    t,
  )
/** And the clock's time for a moment of that. */
function clockOf(calls: readonly Call[], own: number): number {
  let [low, high] = [own - calls.reduce((sum, { more }) => sum + more * (LASTS + 2), 0), own]
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2
    if (hurried(calls, mid) < own) low = mid
    else high = mid
  }
  return high
}

/** One person's coming or going, with the times it falls at. */
export interface Walk {
  place: number
  way: Way
  /** On the clock: when they set off, and when the walking is done. */
  sets: number
  done: number
  /** On the clock: in their chair with both hands free; for somebody leaving, out of the room. */
  free: number
  /** How long they have been walking, unhurried, at a moment on the clock. */
  into: (t: number) => number
}

/** After they begin to sit: when they are down, when the chair is in and when the hands are free. */
export const DOWN_BY = 1.26
export const FREE = 1.5
/** How long somebody leaving takes to get up before they walk. */
export const RISES = 1.45
/** Seconds between two people coming to a door, at the least. */
const GAP = 0.65
const [ROOM, BY_CHAIR] = [0.56, 0.5]
const TICK = 0.1

/** Everybody's walks. Nobody goes through anybody: whoever would have to waits outside for a moment. */
export function walksOf(comings: readonly Coming[], hand: readonly Act[] = []): readonly Walk[] {
  const players = comings.filter(({ place }) => place !== HERO && SEATS[place] !== undefined)
  if (players.length === 0) return []
  // Of those who arrive together, whoever has furthest to go is first through the door; and last, of those who go.
  const turn = ({ place, kind }: Coming) => wayOf(place, kind).metres * (kind === 'in' ? -1 : 1)
  const order = [...players].sort((a, b) => a.at - b.at || turn(a) - turn(b))
  let calls: Call[] = []
  for (const act of hand)
    if (act.kind === 'deal')
      if (order.some(({ at }) => at < act.at + 4 && at > act.at - 14))
        calls.push({ at: Math.max(act.at, Math.min(...order.map(({ at }) => at))), more: DEALT_IN })
  const asked = deciding(hand)
  for (const [at] of asked)
    if (order.some((one) => inTheWay(one.place) && one.at < at && one.at > at - 14))
      calls.push({ at, more: WAITED_FOR })
  let walks = laidOut(order, calls, asked)
  // The first turn that comes to somebody not yet in their chair.
  for (const act of hand) {
    if (!('seat' in act) || act.kind === 'mood' || act.kind === 'look') continue
    const theirs = walks.find(
      ({ place, way, free }) => place === act.seat && way.kind === 'in' && act.at < free,
    )
    const came = order.findLast(({ place, at }) => place === act.seat && at <= act.at)
    // The blinds go in with the deal, and are nobody's turn.
    const dealt = hand.findLast((other) => other.kind === 'deal' && other.at <= act.at)
    if (theirs === undefined || came?.kind !== 'in') continue
    if (act.kind !== 'turn' && act.at - (dealt?.at ?? 0) < 1) continue
    calls = [...calls, { at: act.at, more: WAITED_FOR }]
    walks = laidOut(order, calls, asked)
    break
  }
  return walks
}

interface Track {
  from: number
  points: readonly Point[]
  chair: { at: Point; from: number; to: number }
  door: Door
  passes: number
}

/** When somebody sets out who is waiting for a decision that has not been made. */
const NEVER = 1e6
const spanAt = (asked: Spans, t: number) => asked.find(([from, to]) => t >= from && t < to)
type Spans = ReturnType<typeof deciding>

function laidOut(order: readonly Coming[], calls: readonly Call[], asked: Spans): Walk[] {
  const tracks: Track[] = []
  const walks: Walk[] = []
  /** Who would be in the viewer's way, and until when; the others keep clear of where they would have been. */
  let held: { one: Coming; to: number; instead: Track }[] = []
  const lay = ({ place, at, kind }: Coming, after?: { to: number; instead: Track }) => {
    const way = wayOf(place, kind)
    const seat = SEATS[place] as Seat
    const last = walks.findLast((walk) => walk.place === place)
    const rises = kind === 'out' ? RISES : 0
    const begin = (from: number) => hurried(calls, Math.max(at, from, last?.free ?? 0) + rises)
    let own = begin(after?.to ?? 0)
    const points: Point[] = []
    for (let t = 0; t < way.lasts + 3 * TICK; t += TICK) {
      const { x, z } = way.at(t)
      points.push([x, z])
    }
    const chairAt = local(seat, 0, -0.3)
    const track = (from: number): Track => ({
      from,
      points,
      door: way.door,
      passes: from + way.through,
      chair:
        kind === 'in'
          ? { at: chairAt, from: from + way.holds - 0.2, to: from + way.lasts + 2.4 }
          : { at: chairAt, from: from - 2, to: from + way.holds + 1 },
    })
    const others = tracks.filter((other) => other !== after?.instead)
    for (let tries = 0; tries < 600; tries++) {
      const span = inTheWay(place) && spanAt(asked, clockOf(calls, own) - rises)
      if (span && after === undefined && clear(track(own), others)) {
        const instead = track(own)
        tracks.push(instead)
        held.push({ one: { place, at, kind }, to: span[1], instead })
        return
      }
      if (span && after !== undefined) own = begin(Math.min(span[1], NEVER))
      else if (clear(track(own), others)) break
      else own += TICK
    }
    tracks.push(track(own))
    const begins = own
    const sets = clockOf(calls, begins)
    const done = clockOf(calls, begins + way.lasts)
    walks.push({
      place,
      way,
      sets,
      done,
      free: kind === 'in' ? done + FREE : done,
      into: (t) => hurried(calls, t) - begins,
    })
  }
  for (const one of order) {
    for (const wait of held)
      if (wait.to <= one.at || wait.one.place === one.place) lay(wait.one, wait)
    held = held.filter(({ to, one: { place } }) => to > one.at && place !== one.place)
    lay(one)
  }
  for (const wait of held) lay(wait.one, wait)
  return walks
}

function clear(one: Track, others: readonly Track[]): boolean {
  for (const other of others) {
    if (one.door === other.door && Math.abs(one.passes - other.passes) < GAP) return false
    const meets = (a: Track, b: Track) =>
      a.points.some((point, i) => {
        const t = a.from + i * TICK
        return t > b.chair.from && t < b.chair.to && far(point, b.chair.at) < BY_CHAIR
      })
    if (meets(one, other) || meets(other, one)) return false
    for (const [i, point] of one.points.entries()) {
      const n = Math.round((one.from + i * TICK - other.from) / TICK)
      const theirs = other.points[n]
      if (theirs !== undefined && far(point, theirs) < ROOM) return false
    }
  }
  return true
}

/** A chair at a moment: how far it is drawn back, moved to the sitter's left and turned the same way. */
export interface Drawn {
  back: number
  side: number
  turn: number
}
/** How far a chair goes back for somebody to get by in front of it. */
export const PULLED = 0.3

/** How much nearer the table than the rest somebody has their chair, for the sake of their elbows. */
export const drawnIn = (place: number): number => {
  const seat = SEATS[place]
  return seat === undefined ? 0 : (STYLISED_CAST[seat.id].manner.posture.drawn ?? 0)
}

/** The walk somebody is on at a moment, or the last they were on. */
export const walkOf = (walks: readonly Walk[], place: number, t: number): Walk | undefined => {
  let found: Walk | undefined
  for (const walk of walks) {
    if (walk.place !== place) continue
    if (found === undefined || walk.sets - (walk.way.kind === 'out' ? RISES : 0) <= t) found = walk
  }
  return found
}

/** The chair, while somebody is getting into it or out of it; null when it is as the hand has it. */
export function chairAt(walk: Walk, t: number): Drawn | null {
  const { way, done } = walk
  const into = walk.into(t)
  const near = drawnIn(walk.place)
  if (way.kind === 'in') {
    if (into <= way.holds - 0.12) return { back: -near, side: 0, turn: 0 }
    if (t >= done + HITCHED) return null
    const pulled = ease((into - way.holds + 0.12) / 0.62)
    const opens = pulled * (1 - ease((into - way.lasts + 0.75) / 0.75))
    // It comes in under them as they go down, and the last of it with them in it.
    const under = 1 - ease((t - done - 0.12) / 1.0)
    const back = mix(mix(SHY, -near, hitched(t - done)), PULLED, pulled * under)
    return {
      back: mix(-near, back, pulled),
      side: -way.side * 0.09 * opens,
      turn: way.side * 0.24 * opens,
    }
  }
  if (t < walk.sets - RISES) return null
  const risen_ = risen([{ up: walk.sets - RISES, down: Number.POSITIVE_INFINITY }], t)
  const opens = ease(into / 0.5) * (1 - ease((into - way.holds + 0.05) / 0.75))
  return { back: mix(-near, PULLED, risen_ * (1 - ease((into - way.holds + 0.1) / 0.8))), side: -way.side * 0.06 * opens, turn: way.side * 0.16 * opens } // biome-ignore format: one chair
}

/** The chair drawn in by somebody sitting in it, in two pulls: 0 to 1 by the seconds since they began to sit. */
const [HITCH, HITCHED] = [1.42, 2.32]
export const hitched = (since: number) =>
  0.55 * ease((since - HITCH) / 0.36) + 0.45 * ease((since - HITCH - 0.5) / 0.38)
/** How hard they are pulling, for the back and shoulders. */
export const pulling = (since: number) => {
  const one = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2)
  return one((since - HITCH + 0.1) / 0.5) + 0.8 * one((since - HITCH - 0.4) / 0.5)
}
export const SETTLED = HITCHED + 0.2

/** How far a door is open: for whoever is about to come through it, and shut behind the last of them. */
export function doorAt(walks: readonly Walk[], door: Door, t: number): number {
  let open = 0
  for (const { way, into } of walks) {
    if (way.door !== door) continue
    const since = into(t) - way.through
    if (since < -1.4 || since > 2) continue
    open = Math.max(open, ease((since + 0.95) / 0.6) * (1 - ease((since - 0.45) / 0.85)))
  }
  return open
}

/** Whether somebody is out of the room at a moment: not come in yet, or gone. */
export function absent(walk: Walk, t: number): boolean {
  if (walk.way.kind === 'in') return walk.into(t) <= 0.02
  return walk.into(t) >= walk.way.lasts - 0.02
}

/** What of a hand somebody's own body does, given when they sat down: nothing before they were there. */
export function theirs(acts: readonly Act[], walks: readonly Walk[], place: number): Act[] {
  const own = walks.filter((walk) => walk.place === place)
  if (own.length === 0) return [...acts]
  return acts.filter(
    (act) => !('seat' in act) || act.seat !== place || seatedAt(own, place, act.at),
  )
}

/** Whether they are in their chair with their hands free at a moment. */
export function seatedAt(walks: readonly Walk[], place: number, t: number): boolean {
  const walk = walkOf(walks, place, t)
  if (walk === undefined) return true
  return walk.way.kind === 'in' ? t >= walk.free : t < walk.sets - RISES
}

/**
 * The hand as the table shows it. A look at cards by somebody who is not there would lift them by
 * themselves; what goes into the middle still goes.
 */
export function shownHand(hand: readonly Act[], walks: readonly Walk[]): readonly Act[] {
  if (walks.length === 0) return hand
  const late: Act[] = []
  const left = hand.filter((act) => {
    if (act.kind !== 'mood' || act.seat === HERO || seatedAt(walks, act.seat, act.at)) return true
    // What they were dealt they look at once they have sat down, if it is still any use to them.
    const walk = walkOf(walks, act.seat, act.at)
    if (act.gesture !== 'peek' || walk?.way.kind !== 'in') return false
    const at = looksAt(walk)
    // Somebody who has not set out yet has no time for it either.
    if (at > act.at + 60) return false
    const over = hand.some(
      (other) =>
        other.at <= at &&
        (other.kind === 'win' ||
          other.kind === 'reveal' ||
          ((other.kind === 'fold' || other.kind === 'allin') && other.seat === act.seat)),
    )
    if (!over && !late.some((other) => 'seat' in other && other.seat === act.seat))
      late.push({ ...act, at })
    return false
  })
  if (left.length === hand.length) return hand
  return [...left, ...late].sort((a, b) => a.at - b.at)
}

/** When somebody who is looking at their cards has to act on them, if that is what they do next. */
export const actsAfter = (acts: readonly Act[], seat: number, at: number): number | undefined =>
  acts.find(
    (act) =>
      'seat' in act &&
      act.seat === seat &&
      act.at > at &&
      (act.kind === 'bet' || act.kind === 'allin' || act.kind === 'fold' || act.kind === 'check'),
  )?.at
/** How long the corner of a card takes to go down under the fingers then, in the time a look is told in. */
export const DROPS = 0.22

/** When somebody who sat down after they were dealt in looks at their cards at last. */
export const looksAt = (walk: Walk) =>
  walk.free + 0.2 + 0.5 * chance(walk.place * 3.1, Math.round(walk.done))

/** Comings and goings as they are written in an address: `in3@0.5,out4@20`. */
export const comingsOf = (written: string | null): readonly Coming[] | undefined =>
  written === null
    ? undefined
    : [...written.matchAll(/(in|out)(\d+)@([\d.]+)/g)].map(([, kind, place, at]) => ({
        kind: kind as Coming['kind'],
        place: Number(place),
        at: Number(at),
      }))

/** Who comes next to them round the table: the ones who look up, and nod. */
export const besides = (place: number): number[] =>
  [place - 1, place + 1].filter((other) => SEATS[other] !== undefined)
