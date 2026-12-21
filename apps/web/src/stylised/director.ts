/**
 * Where the camera is.
 *
 * It sits in the viewer's chair and mostly stays there. It leans in for a board card, goes to
 * a player who has put everything in, stays with the cards at a showdown and finds the winner,
 * and it never does any of that while the viewer has a decision to make.
 */

import { STREET, streetOf } from './dealing'
import { RISE, risen } from './motion'
import { FELT } from './rig'
import {
  type Act,
  contact,
  DEALER,
  fromSeat,
  HERO,
  HERO_AT,
  LAYOUT,
  PLACE,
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
const SHORT_CHAIR: Shot = { at: [-0.42, 1.77, 2.06], aim: [-0.02, 0.87, -0.24], fov: 54 }
const LONG_CHAIR: Shot = { at: [-0.42, 1.88, 2.18], aim: [-0.01, 0.83, -0.36], fov: 59 }
/** The viewer's own view, as the carriage is set now. */
export const chair = (): Shot => (LAYOUT.others > 6 ? LONG_CHAIR : SHORT_CHAIR)
const CARDS: Shot = { at: [0, 1.42, 0.95], aim: [0, 0.78, -0.06], fov: 44 }
const TABLE_EDGE: Shot = { at: [0.1, 1.44, 0.98], aim: [0.02, 0.82, -0.4], fov: 52 }
/** Low over the felt, the board filling the middle of the picture. */
const RIVER: Shot = { at: [0.06, 1.12, 0.7], aim: [0, 0.8, -0.04], fov: 34 }

/** Leaning in past their own ear, to what only they can see. */
const ownCards = (): Shot => {
  const [x, , z] = fromSeat(HERO, PLACE.cards.x, FELT, PLACE.cards.z)
  return { at: [x - 0.21, 1.3, z + 0.52], aim: [x + 0.005, 0.81, z - 0.01], fov: 34 }
}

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
  /** Asked for by the viewer themselves, so it may come while they decide. */
  asked?: boolean
  /** The same for whoever else is in the picture: it makes room for them, and stays sharp on its own. */
  beside?: (t: number) => number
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
    if (act.kind === 'look')
      cues.push({ from: act.at, to: act.until, shot: ownCards(), far: 1, move: 0.6, asked: true })
    else if (act.kind === 'board')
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
      if (!behind || !up.some((s) => cue.from >= s.up && cue.from < s.down)) return cue
      return {
        ...cue,
        shot: { ...cue.shot, at: [at[0] - ASIDE * 1.5, at[1] + 0.2, at[2]] as Spot },
      }
    })
    .filter(
      (cue) =>
        cue.asked === true || busy.every(([from, to]) => cue.to + MOVE < from || cue.from > to),
    )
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
/** How near a head the camera may come on its way past, and how high above the floor the middle of a seated one is. */
export const BERTH = 0.35
const HEADS = 1.24

/** Over the top of anybody it would otherwise go through, by as much as it has to and no more. */
export function overHeads([x, y, z]: Spot, w = 1): Spot {
  let up = y
  for (const head of [...SEATS, HERO_AT, DEALER]) {
    const off = Math.hypot(x - head.x, z - head.z)
    if (off < BERTH) up = Math.max(up, HEADS + Math.sqrt(BERTH ** 2 - off ** 2))
  }
  return [x, y + (up - y) * w, z]
}

export function shotAt(
  cues: readonly Cue[],
  t: number,
  still: boolean,
  calm: readonly (readonly [from: number, to: number])[] = [],
): Frame {
  const CHAIR = chair()
  if (still) return { ...CHAIR, focus: CHAIR.aim, blur: 0, dim: 0 }
  let shot: Frame = { ...CHAIR, focus: CHAIR.aim, blur: 0, dim: 0 }
  // Past the viewer's own ear is where they asked it to go.
  let asked = 0
  for (const cue of cues) {
    const move = cue.move ?? MOVE
    const k = ease((t - cue.from) / move) * (1 - ease((t - cue.to) / MOVE))
    if (k <= 0) continue
    const g = k * cue.far
    if (cue.asked === true) asked = Math.max(asked, k)
    const own = cue.risen?.(t) ?? 0
    const up = Math.max(own, cue.beside?.(t) ?? 0)
    shot = {
      at: blend(shot.at, lift(cue.shot.at, up * 0.2), g),
      aim: blend(shot.aim, lift(cue.shot.aim, up * 0.42), g),
      fov: shot.fov + (cue.shot.fov + up * 10 - shot.fov) * g,
      focus: blend(shot.focus, lift(cue.sharp ?? cue.shot.aim, own * RISE), k),
      blur: shot.blur + ((cue.blur ?? 0) - shot.blur) * k,
      dim: shot.dim + ((cue.dim ?? 0) - shot.dim) * k,
    }
  }
  // The carriage moves under the chair: a few millimetres, and never a shake. While the viewer
  // decides it settles out over half a second and comes back the same way.
  const sway = calm.reduce(
    (k, [from, to]) => k * (1 - ease((t - from + 0.5) / 0.5) * (1 - ease((t - to) / 0.5))),
    1,
  )
  const at = overHeads(shot.at, 1 - asked)
  return {
    ...shot,
    at: [
      at[0] + Math.sin(t * 0.7) * 0.004 * sway,
      at[1] + Math.sin(t * 1.9) * 0.0015 * sway,
      at[2],
    ],
  }
}
