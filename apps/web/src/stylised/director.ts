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
/** A hand's height over the felt: the last card turns in front of the man who turns it. */
const RIVER: Shot = { at: [0.36, 0.99, 0.52], aim: [0.05, 0.83, -0.24], fov: 38 }

const lift = ([x, y, z]: Spot, up: number): Spot => [x, y + up, z]

const player = (seat: number): Shot => ({
  at: fromSeat(seat, 0.3, 1.27, 1.28),
  aim: fromSeat(seat, -0.03, 1.11, 0.1),
  fov: 40,
})

/** Where the two cards of a hand lie once they are turned over. */
export const shownAt = (seat: number): Spot => fromSeat(seat, 0.06, FELT, 0.72)
/**
 * A hand turned face up, near enough to read. The cards are always laid the right way up for the
 * viewer, so it is read from their side of the table, whoever's it is, and high in the picture, clear
 * of what the table says about it.
 */
const shown = (seat: number): Shot => {
  const [x, y, z] = shownAt(seat)
  return { at: [x * 0.86, y + 0.4, z + 0.42], aim: [x, y, z + 0.075], fov: 36 }
}
/** How long a hand is looked at when it is turned over, and again when it has won. */
const [READ, ADMIRED] = [2.5, 1.9]

/** Whoever has taken a big pot, from below their own eyes and across what they have won. */
const champion = (seat: number): Shot => ({
  at: fromSeat(seat, 0.44, 1.13, 1.44),
  aim: fromSeat(seat, -0.02, 1.08, 0.12),
  fov: 37,
})

/**
 * Two people and nobody else, for the whole hand: both of them in one picture, from the side of the
 * table their faces are on, and nearer the one who asked than the one who answered.
 */
function between(a: number, b: number): Shot {
  const [one, two] = [fromSeat(a, 0, 1.12, 0.1), fromSeat(b, 0, 1.12, 0.1)]
  const mid = blend(one, two, 0.5)
  const half = Math.hypot(two[0] - one[0], two[2] - one[2]) / 2
  const along = [(two[0] - one[0]) / (2 * half), (two[2] - one[2]) / (2 * half)] as const
  // Towards the middle of the table, and the viewer's side of it for two who sit across from each other.
  const side = along[1] * -mid[0] - along[0] * (0.35 - mid[2]) >= 0 ? 1 : -1
  const wide = (half + 0.3) / 0.74
  const off = Math.min(1.9, Math.max(1.1, wide))
  const at: Spot = [
    mid[0] + along[1] * side * off - along[0] * half * 0.35,
    1.18 + 0.1 * off,
    mid[2] - along[0] * side * off - along[1] * half * 0.35,
  ]
  return { at, aim: mid, fov: 45 + Math.min(12, Math.max(0, wide - off) * 14) }
}

/** The end of the betting between two people with everything in, neither of them the viewer. */
function standOff(hand: readonly Act[]): { a: number; b: number; from: number; to: number } | null {
  const inIt = new Set<number>()
  const all = new Set<number>()
  let board = false
  for (const act of hand) {
    if (act.kind === 'board') board = true
    if (act.kind === 'fold') inIt.delete(act.seat)
    if (act.kind === 'check') inIt.add(act.seat)
    if (act.kind !== 'bet' && act.kind !== 'allin') continue
    inIt.add(act.seat)
    // Before the first cards are down there may be somebody who has not been asked yet.
    const other = [...inIt].find((seat) => seat !== act.seat)
    if (board && inIt.size === 2 && other !== undefined && all.has(other) && !inIt.has(HERO)) {
      const from = contact(act).release + 0.1
      const next = hand.find(
        (later) =>
          later.at > act.at &&
          (later.kind === 'reveal' || later.kind === 'board' || later.kind === 'win'),
      )
      if (next !== undefined && next.at <= from) return null
      return { a: other, b: act.seat, from, to: Math.min(from + 5, next?.at ?? Infinity) }
    }
    if (act.kind === 'allin') all.add(act.seat)
  }
  return null
}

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
  /** And to go home again. */
  back?: number
  /** How much nearer it goes once it is there, as a share of the way: a push that never quite stops. */
  creep?: number
  /** The picture is made for people on their feet already, and does not open for them. */
  framed?: boolean
  /** It is about cards on the felt, and nobody's head is made room for. */
  cards?: boolean
  /** What is kept sharp when that changes: from one face to another. */
  rack?: (t: number) => Spot
  /** How far out of their chair whoever it is about has got, 0 to 1: the camera goes up with them. */
  risen?: (t: number) => number
  /** The same for whoever else is in the picture: it makes room for them, and stays sharp on its own. */
  beside?: (t: number) => number
  /** The tops of the heads of everybody who has gone all in, as high as they have got. */
  heads?: (t: number) => readonly Spot[]
}

const MOVE = 1.1
/** And to be home when the viewer is asked for a decision in the middle of a shot. */
export const HOMEWARD = 0.7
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
          later.kind === 'deal' ||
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

/**
 * The shots of what is happening. Given the last hand as well, with this one after it, a shot of that
 * one that was still running when the cards were dealt goes home from where it had got to.
 */
export function cuesFor(acts: readonly Act[]): Cue[] {
  const from = acts.findIndex((act, i) => i > 0 && act.kind === 'deal')
  const deal = acts[from]
  if (from <= 0 || deal === undefined) return cuesOf(acts)
  const before = cuesOf(acts.slice(0, from)).flatMap((cue) =>
    cue.from < deal.at && cue.to + (cue.back ?? MOVE) > deal.at
      ? [cue.to > deal.at ? { ...cue, to: deal.at, back: HOMEWARD } : cue]
      : [],
  )
  const now = cuesOf(acts.slice(from))
  if (before.length === 0) return now
  const heads = (t: number) => [...(before[0]?.heads?.(t) ?? []), ...(now[0]?.heads?.(t) ?? [])]
  return [...before, ...now].map((cue) => ({ ...cue, heads }))
}

function cuesOf(hand: readonly Act[]): Cue[] {
  const cues: Cue[] = []
  const reveals = hand.filter((act) => act.kind === 'reveal')
  const onFeet = (seat: number) => {
    const stands = standsFor(seat, hand)
    return (t: number) => risen(stands, t)
  }
  const standers = [
    ...new Set(hand.flatMap((act) => (act.kind === 'allin' ? [act.seat] : []))),
  ].filter((seat) => seat !== HERO)
  const hasShown = (seat: number, by: number) =>
    reveals.some((act) => act.seat === seat && act.at <= by)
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
    // With the hands face up the cards are the thing to watch, and the camera belongs to them.
    const open = reveals[0]?.at ?? Infinity
    if (open <= up) continue
    cues.push({
      from: up,
      to: Math.min(down, open),
      shot: { at: [at[0] - ASIDE, at[1] + 0.26, at[2]], aim, fov },
      far: 1,
    })
  }
  for (const act of hand) {
    // Cards still to come with the hands face up belong to the showdown, below.
    if (act.kind === 'board' && (reveals[0]?.at ?? Infinity) > act.at)
      cues.push({
        // Not before: at a real table nobody has been told of it yet.
        from: act.at,
        to: act.at + STREET[streetOf(act.from)].done + 0.9,
        shot: CARDS,
        far: 0.42,
        blur: 0.25,
      })
    else if (act.kind === 'allin' && act.seat !== HERO)
      cues.push({
        from: contact(act).grip - 0.6,
        // Long enough to see them get to their feet, unless there are cards to watch. Not a moment
        // before those: at a real table nobody has been told of them yet.
        to: Math.min(contact(act).release + 3.9, nextBoard(act.at)?.at ?? Infinity),
        risen: onFeet(act.seat),
        beside: beside(act.seat),
        shot: player(act.seat),
        // The face comes forward over the table with the chips, and stays sharp.
        sharp: fromSeat(act.seat, 0, 1.15, 0.3),
        far: 0.8,
        blur: 0.75,
        dim: 0.35,
        creep: 0.16,
      })
    else if (act.kind === 'win' && act.seat !== HERO)
      cues.push({
        // The hand that did it first, and then the face.
        from: act.at + (hasShown(act.seat, act.at) ? ADMIRED : 0.1),
        to: act.at + (act.big ? 4.8 : 5.2) + (hasShown(act.seat, act.at) ? 0.8 : 0),
        risen: onFeet(act.seat),
        beside: beside(act.seat),
        shot: act.big ? champion(act.seat) : player(act.seat),
        // Up or down, whoever has won leans over it.
        sharp: fromSeat(act.seat, 0, 1.15, 0.22),
        far: act.big ? 0.94 : 0.55,
        blur: act.big ? 0.9 : 0.4,
        dim: act.big ? 0.45 : 0.1,
        creep: act.big ? 0.3 : 0,
        move: act.big ? 1.5 : MOVE,
        back: act.big ? 1.5 : MOVE,
      })
    else if (act.kind === 'win' && act.big)
      // The viewer's own big pot: the room goes quiet around them, the camera stays in their chair.
      cues.push({ from: act.at + 0.1, to: act.at + 4, shot: chair(), far: 1, dim: 0.4, blur: 0.3 })
  }
  const pair = standOff(hand)
  if (pair !== null) {
    const { a, b, from, to } = pair
    const [one, two] = [onFeet(a), onFeet(b)]
    const face = (seat: number, up: number) => fromSeat(seat, 0, 1.2 + up * RISE, 0.1)
    cues.push({
      from,
      to,
      shot: between(a, b),
      far: 0.94,
      blur: 0.7,
      dim: 0.45,
      creep: 0.1,
      framed: true,
      risen: (t) => Math.max(one(t), two(t)),
      // The one who answered, then the one who asked: whose move it was, and who is waiting.
      rack: (t) => blend(face(b, two(t)), face(a, one(t)), ease((t - from - 1.7) / 0.7)),
    })
  }
  const [first, last] = [reveals[0], reveals.at(-1)]
  if (first !== undefined && last !== undefined) {
    // One move for the whole showdown, held through the river if it is still to come.
    const river = hand.findLast((act) => act.kind === 'board' && act.at > last.at)
    const boards = hand.filter((act) => act.kind === 'board')
    const down = (at: number) =>
      Math.max(0, ...boards.map((act) => (act.at <= at ? act.from + act.count : 0)))
    const settled = hand.find((act) => act.kind === 'win')?.at ?? Infinity
    // Hands shown over an unfinished board: the rest of it is certain to come, only not when.
    const waiting = down(Infinity) < 5 && settled > last.at
    cues.push({
      // Not a moment before: until then somebody may still be choosing.
      from: first.at + 0.05,
      to: waiting
        ? Math.min(settled, Math.max(last.at, river?.at ?? 0) + 30)
        : river === undefined
          ? // Another hand may still be shown, and it is not over until somebody is paid.
            Math.max(last.at + 2.1, settled === Infinity ? last.at + 12 : settled)
          : river.at + STREET.river.done + 0.9,
      // Seen whole, whoever is standing.
      risen: anybody,
      shot: TABLE_EDGE,
      far: 0.85,
      blur: 0.5,
      dim: 0.3,
    })
    // Each hand from close by as it is turned over, unless a card is on its way.
    for (const act of reveals)
      if (act.seat !== HERO)
        cues.push({
          from: act.at + 0.06,
          to: Math.min(act.at + READ, nextBoard(act.at)?.at ?? Infinity, settled),
          cards: true,
          shot: shown(act.seat),
          far: 1,
          blur: 0.7,
          dim: 0.4,
          creep: 0.08,
          move: 1.3,
        })
    for (const act of hand)
      if (act.kind === 'win' && act.seat !== HERO && hasShown(act.seat, act.at))
        cues.push({
          from: act.at + 0.05,
          to: act.at + ADMIRED + 0.9,
          cards: true,
          shot: shown(act.seat),
          far: 1,
          blur: 0.8,
          dim: 0.45,
          creep: 0.12,
        })
    const fourth = boards.find((act) => act.from + act.count === 4)
    const end = boards.find((act) => act.from + act.count === 5)
    if (fourth !== undefined && settled > last.at && (end === undefined || end.at > last.at)) {
      const from = Math.max(first.at + 3.1, fourth.at + STREET.turn.done + 0.4)
      // Cards still to come with everybody's hand face up: the room holds its breath for the last.
      cues.push({
        // Known from the moment the fourth card is down, so it never has to hurry for the fifth.
        from,
        to: end === undefined ? Math.min(settled, from + 30) : end.at + STREET.river.done + 0.9,
        shot: RIVER,
        far: 0.96,
        creep: 0.1,
        blur: 1,
        dim: 0.6,
        move: 2.4,
      })
    }
  }
  const busy = deciding(hand)
  const up = standsFor(HERO, hand)
  return (
    cues
      .map((cue) => {
        // From behind the viewer on their feet, a shot of the table is taken from further round them.
        const { at } = cue.shot
        const behind = [CARDS, TABLE_EDGE, RIVER].includes(cue.shot)
        if (!behind || !up.some((s) => cue.from < s.down && cue.to > s.up)) return { ...cue, heads }
        return {
          ...cue,
          heads,
          shot: { ...cue.shot, at: [at[0] - ASIDE * 1.5, at[1] + 0.2, at[2]] as Spot },
        }
      })
      .filter((cue) => busy.every(([from, to]) => cue.from < from || cue.from > to))
      // One that was running when the turn came goes home from wherever it had got to.
      .map((cue) => {
        const asked = busy.find(([from]) => cue.from < from && cue.to >= from)
        return asked === undefined ? cue : { ...cue, to: asked[0], back: HOMEWARD }
      })
      .sort((a, b) => a.from - b.from)
  )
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

/** Seconds the focus is behind the camera, and how long a push takes to be most of the way in. */
const [PULL, CREEPS] = [0.35, 3.2]

/** What the cues come to at a moment, and how far they are from the chair altogether. */
function filmed(cues: readonly Cue[], t: number): { shot: Frame; away: number; faces: number } {
  const CHAIR = chair()
  let shot: Frame = { ...CHAIR, focus: CHAIR.aim, blur: 0, dim: 0 }
  let away = 0
  // How much of the picture is of people, and not of cards from close by.
  let faces = 1
  for (const cue of cues) {
    const move = cue.move ?? MOVE
    const k = ease((t - cue.from) / move) * (1 - ease((t - cue.to) / (cue.back ?? MOVE)))
    if (k <= 0) continue
    away = Math.max(away, k)
    faces += ((cue.cards ? 0 : 1) - faces) * k
    // The focus is pulled by hand: it finds its mark a little after the camera has.
    const found = Math.min(k, ease((t - cue.from - PULL) / move))
    const gone = (cue.creep ?? 0) * (1 - Math.exp(-Math.max(0, t - cue.from) / CREEPS))
    const own = cue.risen?.(t) ?? 0
    const up = Math.max(own, cue.beside?.(t) ?? 0)
    // Where this cue would have the camera if it were the only one, and then the way there.
    const there = lift(cue.shot.aim, up * 0.42)
    const at = blend(CHAIR.at, blend(lift(cue.shot.at, up * 0.2), there, gone), cue.far)
    const aim = blend(CHAIR.aim, there, cue.far)
    const fov = CHAIR.fov + (cue.shot.fov + (cue.framed ? 0 : up * 10) - CHAIR.fov) * cue.far
    shot = {
      ...turnTo(shot, { at, aim, fov }, k),
      focus: blend(shot.focus, cue.rack?.(t) ?? lift(cue.sharp ?? cue.shot.aim, own * RISE), found),
      blur: shot.blur + ((cue.blur ?? 0) - shot.blur) * k,
      dim: shot.dim + ((cue.dim ?? 0) - shot.dim) * k,
    }
  }
  return { shot, away, faces }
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
    const { shot, away, faces } = filmed(cues, then)
    weight += w
    if (away > 0) sum += w * away * faces * Math.min(0.6, over(shot, heads(then)))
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
  // It looks a moment ahead for heads, so none of that while the viewer decides.
  const free = calm.reduce(
    (k, [from, to]) => k * (1 - ease((t - from) / HOMEWARD) * (1 - ease((t - to) / HOMEWARD))),
    1,
  )
  const shot = givingWay(filmed(cues, t).shot, free === 0 ? 0 : roomAbove(cues, t) * free)
  // The carriage moves under the chair: a few millimetres, and never a shake. While the viewer
  // decides it settles out, and comes back the same way.
  const at = overHeads(shot.at)
  return {
    ...shot,
    at: [
      at[0] + Math.sin(t * 0.7) * 0.004 * free,
      at[1] + Math.sin(t * 1.9) * 0.0015 * free,
      at[2],
    ],
  }
}

/** How long the camera takes to lean in to something of the viewer's own, and to leave it again. */
export const LEANS_IN = { there: 0.35, back: 0.25 }
/** Where it looks at that from: over the right shoulder, this far off, and which way that is. */
interface Leaning {
  far: number
  way: readonly [number, number, number]
  fov: number
}
const OVER: Leaning = { far: 0.45, way: [-0.16, 0.74, 0.62], fov: 34 }
/** And of a thing in the viewer's own hand, a little above the wrist. */
const HELD: Leaning = { far: 0.42, way: [0.3, 0.34, 0.86], fov: 34 }

/** The view of a thing on the rail by somebody leaning over it from the viewer's chair. */
export function closerTo([x, y, z]: Spot, over: Leaning = OVER): Shot {
  const [dx, dy, dz] = over.way
  const k = over.far / Math.hypot(dx, dy, dz)
  return { at: [x + dx * k, y + dy * k, z + dz * k], aim: [x, y, z], fov: over.fov }
}

/** Part of the way there from wherever the camera is: `k` is how far, from 0 to 1. */
export const leaningIn = (from: Shot, thing: Spot, k: number, over?: Leaning): Shot =>
  k <= 0 ? from : turnTo(from, closerTo(thing, over), ease(k))

/** This much of the way from wherever the camera is to over something in the viewer's own hand. */
export function drawnTo(from: Shot, thing: Spot, k: number): Shot {
  const to = closerTo(thing, HELD)
  const mix = (a: Spot, b: Spot): Spot => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ]
  return {
    at: mix(from.at, to.at),
    aim: mix(from.aim, thing),
    fov: from.fov + (to.fov - from.fov) * k,
  }
}
