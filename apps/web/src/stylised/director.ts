/**
 * Where the camera is.
 *
 * It sits in the viewer's chair and mostly stays there. It leans in for a board card, goes to
 * a player who has put everything in, stays with the cards at a showdown and finds the winner,
 * and it never does any of that while the viewer has a decision to make.
 */

import { STREET, streetOf } from './dealing'
import { RISE, risen } from './motion'
import {
  type Act,
  contact,
  DEALER,
  fromSeat,
  HERO,
  HERO_AT,
  SEATS,
  type Spot,
  standsFor,
} from './stage'

export interface Shot {
  at: Spot
  aim: Spot
  fov: number
}

/** A shot as it is filmed: where it is sharp, how soft the rest is, how far the room lights are down. */
export interface Frame extends Shot {
  /** The point kept in focus. */
  focus: Spot
  /** 0 is everything sharp, 1 is a long lens wide open. */
  blur: number
  /** 0 is the carriage as lit, 1 is only the table lamp left. */
  dim: number
}

/** Behind the viewer's own player and over their left shoulder. */
const HOME: Shot = { at: [-0.34, 2.12, 2.2], aim: [0, 0.8, -0.2], fov: 58 }
/** The viewer's own view of the whole table. */
export const chair = (): Shot => HOME
const CARDS: Shot = { at: [0, 1.42, 0.95], aim: [0, 0.78, -0.06], fov: 44 }
const TABLE_EDGE: Shot = { at: [0.1, 1.44, 0.98], aim: [0.02, 0.82, -0.4], fov: 52 }
/** Low over the felt, the board filling the middle of the picture. */
const RIVER: Shot = { at: [0.06, 1.12, 0.7], aim: [0, 0.8, -0.04], fov: 34 }

const lift = ([x, y, z]: Spot, up: number): Spot => [x, y + up, z]

const player = (seat: number): Shot => ({
  at: fromSeat(seat, 0.3, 1.27, 1.28),
  aim: fromSeat(seat, -0.03, 1.11, 0.1),
  fov: 40,
})

export interface Cue {
  from: number
  to: number
  shot: Shot
  /** What is kept sharp, if not what the shot is aimed at. */
  sharp?: Spot
  /** How much of the way there it goes. */
  far: number
  blur?: number
  dim?: number
  /** How long it takes to get there: a held breath is slower than a cut. */
  move?: number
  /** How far out of their chair whoever it is about has got, 0 to 1: the camera goes up with them. */
  risen?: (t: number) => number
  /** The same for whoever else is in the picture: it makes room for them, and stays sharp on its own. */
  beside?: (t: number) => number
  /** The tops of the heads of everybody who has gone all in, as high as they have got. */
  heads?: (t: number) => readonly Spot[]
}

const MOVE = 1.1
/** Anybody this close to whoever a shot is about is in the picture with them, in metres. */
/** How far round it goes for the viewer who has got to their feet in front of it. */
const ASIDE = 0.34
const BESIDE = 1.3

/** When the viewer is deciding, from the turn reaching them to them acting. */
export function deciding(hand: readonly Act[]): readonly (readonly [from: number, to: number])[] {
  const spans: [number, number][] = []
  hand.forEach((act, i) => {
    if (act.kind !== 'turn' || act.seat !== HERO) return
    const done = hand
      .slice(i + 1)
      .find(
        (later) =>
          later.kind === 'reveal' ||
          later.kind === 'win' ||
          ('seat' in later &&
            later.seat === HERO &&
            later.kind !== 'turn' &&
            later.kind !== 'mood' &&
            later.kind !== 'look'),
      )
    spans.push([act.at, done?.at ?? Number.POSITIVE_INFINITY])
  })
  return spans
}

export function cuesFor(hand: readonly Act[]): Cue[] {
  const cues: Cue[] = []
  const reveals = hand.filter((act) => act.kind === 'reveal')
  const onFeet = (seat: number) => {
    const stands = standsFor(seat, hand)
    return (t: number) => risen(stands, t)
  }
  const standers = [
    ...new Set(hand.flatMap((act) => (act.kind === 'allin' ? [act.seat] : []))),
  ].filter((seat) => seat !== HERO)
  const crowd = standers.map((seat) => ({ up: onFeet(seat), at: fromSeat(seat, 0, 0, 0) }))
  const heads = (t: number) => crowd.map(({ up, at }): Spot => [at[0], CROWN + up(t) * RISE, at[2]])
  const nextBoard = (t: number) => hand.find((act) => act.kind === 'board' && act.at > t)
  const everybody = standers.map(onFeet)
  const anybody = (t: number) => Math.max(0, ...everybody.map((up) => up(t)))
  const beside = (seat: number) => {
    const [x, , z] = fromSeat(seat, 0, 0, 0)
    const near = standers
      .filter((other) => {
        const [ox, , oz] = fromSeat(other, 0, 0, 0)
        return other !== seat && Math.hypot(ox - x, oz - z) < BESIDE
      })
      .map(onFeet)
    return (t: number) => Math.max(0, ...near.map((up) => up(t)))
  }
  // The viewer gets up like anybody else: their own eyes go up, and stay up until it is settled.
  for (const { up, down } of standsFor(HERO, hand)) {
    const { at, aim, fov } = chair()
    cues.push({
      from: up,
      to: down,
      shot: { at: [at[0] - ASIDE, at[1] + 0.26, at[2]], aim, fov },
      far: 1,
    })
  }
  for (const act of hand) {
    if (act.kind === 'board')
      cues.push({
        from: act.at - 0.3,
        to: act.at + STREET[streetOf(act.from)].done + 0.9,
        shot: CARDS,
        far: 0.42,
        blur: 0.25,
      })
    else if (act.kind === 'allin' && act.seat !== HERO)
      cues.push({
        from: contact(act).grip - 0.6,
        // Long enough to see them get to their feet, unless there are cards to watch.
        to: Math.min(contact(act).release + 3.9, (nextBoard(act.at)?.at ?? Infinity) - 0.6),
        risen: onFeet(act.seat),
        beside: beside(act.seat),
        shot: player(act.seat),
        // The face comes forward over the table with the chips, and stays sharp.
        sharp: fromSeat(act.seat, 0, 1.15, 0.3),
        far: 0.8,
        blur: 0.75,
        dim: 0.35,
      })
    else if (act.kind === 'win' && act.seat !== HERO)
      cues.push({
        from: act.at + 0.1,
        to: act.at + 5.2,
        risen: onFeet(act.seat),
        beside: beside(act.seat),
        shot: player(act.seat),
        far: act.big ? 0.9 : 0.55,
        blur: act.big ? 0.9 : 0.4,
        dim: act.big ? 0.45 : 0.1,
      })
    else if (act.kind === 'win' && act.big)
      // The viewer's own big pot: the room goes quiet around them, the camera stays in their chair.
      cues.push({ from: act.at + 0.1, to: act.at + 4, shot: chair(), far: 1, dim: 0.4, blur: 0.3 })
  }
  const [first, last] = [reveals[0], reveals.at(-1)]
  if (first !== undefined && last !== undefined) {
    // One move for the whole showdown, held through the river if it is still to come.
    const river = hand.findLast((act) => act.kind === 'board' && act.at > last.at)
    cues.push({
      // Not a moment before: until then somebody may still be choosing.
      from: first.at + 0.05,
      to: river === undefined ? last.at + 2.1 : river.at + STREET.river.done + 0.9,
      // Seen whole, whoever is standing.
      risen: anybody,
      shot: TABLE_EDGE,
      far: 0.85,
      blur: 0.5,
      dim: 0.3,
    })
    const cards = hand.filter((act) => act.kind === 'board')
    const end = cards.at(-1)
    if (end !== undefined && end.at > last.at && cards.length >= 3) {
      // Cards still to come with everybody's hand face up: the room holds its breath for the last.
      cues.push({
        from: Math.max(first.at + 1.2, end.at - 2.6),
        to: end.at + STREET.river.done - 0.2,
        shot: RIVER,
        far: 0.75,
        blur: 1,
        dim: 0.6,
        move: 2.4,
      })
    }
  }
  const busy = deciding(hand)
  const up = standsFor(HERO, hand)
  return cues
    .map((cue) => {
      // From behind the viewer on their feet, a shot of the table is taken from further round them.
      const { at } = cue.shot
      const behind = [CARDS, TABLE_EDGE, RIVER].includes(cue.shot)
      if (!behind || !up.some((s) => cue.from >= s.up && cue.from < s.down))
        return { ...cue, heads }
      return {
        ...cue,
        heads,
        shot: { ...cue.shot, at: [at[0] - ASIDE * 1.5, at[1] + 0.2, at[2]] as Spot },
      }
    })
    .filter((cue) => busy.every(([from, to]) => cue.to + MOVE < from || cue.from > to))
    .sort((a, b) => a.from - b.from)
}

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * c * (c * (c * 6 - 15) + 10)
}
const blend = (a: Spot, b: Spot, k: number): Spot => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
]

/**
 * The camera at a moment. With `still`, it is the chair and nothing else, whatever happens.
 * During `calm` spans (the viewer deciding) even the carriage's sway is held off.
 */
/** The top of a seated head, above the floor, hair and all. */
const CROWN = 1.35
/** How much of the half-height of the picture a head may use, and how far the picture gives way for one. */
const [ROOF, NOD, WIDEN] = [0.9, 0.2, 14]

/** How far, as an angle, the highest of the heads in the picture is over the top of it. */
function over(shot: Frame, heads: readonly Spot[]): number {
  const to = shot.aim.map((value, i) => value - (shot.at[i] ?? 0))
  const [dx = 0, dy = 0, dz = 0] = to
  const flat = Math.max(0.01, Math.hypot(dx, dz))
  const pitch = Math.atan2(dy, flat)
  const half = (shot.fov * Math.PI) / 360
  let most = 0
  for (const head of heads) {
    const [x, y, z] = [head[0] - shot.at[0], head[1] - shot.at[1], head[2] - shot.at[2]]
    const ahead = (x * dx + z * dz) / flat
    const side = Math.abs(x * dz - z * dx) / flat
    if (ahead < 0.4) continue
    // Let go gradually as it leaves by the side.
    const seen = 1 - ease((side / ahead / Math.tan(half) / WIDE - 0.95) / 0.45)
    const above = Math.atan2(y, ahead) - pitch
    most = Math.max(most, seen * (above - Math.atan(ROOF * Math.tan(half))))
  }
  return most
}
const WIDE = 16 / 9

/** Looks up by that much, as far as is comfortable, and opens the lens for the rest. */
function givingWay(shot: Frame, by: number): Frame {
  if (by <= 0) return shot
  const [dx, dy, dz] = [0, 1, 2].map((i) => (shot.aim[i] ?? 0) - (shot.at[i] ?? 0)) as Spot3
  const flat = Math.hypot(dx, dz)
  const nod = NOD * Math.tanh((by * 0.7) / NOD)
  const open = Math.min(WIDEN, ((by - nod) * 360) / Math.PI)
  const y = shot.at[1] + flat * Math.tan(Math.atan2(dy, flat) + nod)
  return { ...shot, aim: [shot.aim[0], y, shot.aim[2]], fov: shot.fov + open }
}
type Spot3 = [number, number, number]

/** How near a head the camera may come on its way past, and how high above the floor the middle of a seated one is. */
export const BERTH = 0.35
const HEADS = 1.24

/** Over the top of anybody it would otherwise go through, by as much as it has to and no more. */
export function overHeads([x, y, z]: Spot): Spot {
  let up = y
  for (const head of [...SEATS, HERO_AT, DEALER]) {
    const off = Math.hypot(x - head.x, z - head.z)
    if (off < BERTH) up = Math.max(up, HEADS + Math.sqrt(BERTH ** 2 - off ** 2))
  }
  return [x, up, z]
}

/**
 * Part of the way from one shot to another, turning as a camera on a stand would. The point it looks at
 * does not travel in a straight line: from one side of the table to the other that would take it through
 * the lens. Bearings are from the conductor, so it always goes round by way of him and never over the
 * viewer's own head.
 */
function turnTo(from: Shot, to: Shot, k: number): Shot {
  const look = ({ at, aim }: Shot) => {
    const [x, y, z] = [aim[0] - at[0], aim[1] - at[1], aim[2] - at[2]]
    return [Math.atan2(x, -z), Math.atan2(y, Math.hypot(x, z)), Math.hypot(x, y, z)] as Spot3
  }
  const [turn, tip, far] = blend(look(from), look(to), k)
  const at = blend(from.at, to.at, k)
  const flat = far * Math.cos(tip)
  return {
    at,
    aim: [
      at[0] + flat * Math.sin(turn),
      at[1] + far * Math.sin(tip),
      at[2] - flat * Math.cos(turn),
    ],
    fov: from.fov + (to.fov - from.fov) * k,
  }
}

/** What the cues come to at a moment, and how far they are from the chair altogether. */
function filmed(cues: readonly Cue[], t: number): { shot: Frame; away: number } {
  const CHAIR = chair()
  let shot: Frame = { ...CHAIR, focus: CHAIR.aim, blur: 0, dim: 0 }
  let away = 0
  for (const cue of cues) {
    const move = cue.move ?? MOVE
    const k = ease((t - cue.from) / move) * (1 - ease((t - cue.to) / MOVE))
    if (k <= 0) continue
    away = Math.max(away, k)
    const own = cue.risen?.(t) ?? 0
    const up = Math.max(own, cue.beside?.(t) ?? 0)
    // Where this cue would have the camera if it were the only one, and then the way there.
    const at = blend(CHAIR.at, lift(cue.shot.at, up * 0.2), cue.far)
    const aim = blend(CHAIR.aim, lift(cue.shot.aim, up * 0.42), cue.far)
    const fov = CHAIR.fov + (cue.shot.fov + up * 10 - CHAIR.fov) * cue.far
    shot = {
      ...turnTo(shot, { at, aim, fov }, k),
      focus: blend(shot.focus, lift(cue.sharp ?? cue.shot.aim, own * RISE), k),
      blur: shot.blur + ((cue.blur ?? 0) - shot.blur) * k,
      dim: shot.dim + ((cue.dim ?? 0) - shot.dim) * k,
    }
  }
  return { shot, away }
}

/** Half as long as the camera takes to make up its mind about a head, in seconds. */
const MIND = 0.36
/**
 * Room for whoever has got up: if a head that is in the picture from side to side goes out of the top of
 * it, the camera gives way. It is told what is coming and takes the middle of it, because a head can come
 * into a swinging picture between one frame and the next.
 */
function roomAbove(cues: readonly Cue[], t: number): number {
  const heads = cues[0]?.heads
  if (heads === undefined || heads(t + MIND).length === 0) return 0
  let [sum, weight] = [0, 0]
  for (let i = -6; i <= 6; i++) {
    const w = 1 + Math.cos((i / 7) * Math.PI)
    const then = t + (i / 6) * MIND
    const { shot, away } = filmed(cues, then)
    weight += w
    if (away > 0) sum += w * away * Math.min(0.6, over(shot, heads(then)))
  }
  return sum / weight
}

export function shotAt(
  cues: readonly Cue[],
  t: number,
  still: boolean,
  calm: readonly (readonly [from: number, to: number])[] = [],
): Frame {
  const CHAIR = chair()
  if (still) return { ...CHAIR, focus: CHAIR.aim, blur: 0, dim: 0 }
  const shot = givingWay(filmed(cues, t).shot, roomAbove(cues, t))
  // The carriage moves under the chair: a few millimetres, and never a shake. While the viewer
  // decides it settles out over half a second and comes back the same way.
  const sway = calm.reduce(
    (k, [from, to]) => k * (1 - ease((t - from + 0.5) / 0.5) * (1 - ease((t - to) / 0.5))),
    1,
  )
  const at = overHeads(shot.at)
  return {
    ...shot,
    at: [
      at[0] + Math.sin(t * 0.7) * 0.004 * sway,
      at[1] + Math.sin(t * 1.9) * 0.0015 * sway,
      at[2],
    ],
  }
}
