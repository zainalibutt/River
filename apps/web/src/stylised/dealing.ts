/**
 * How every card leaves the conductor's hands.
 *
 * Four different jobs, each with its own shape: the two cards everybody is pitched, and then a
 * flop, a turn and a river, each behind a burned card. One set of times says where a card is, what
 * his hands are doing and what it sounds like, so the three can never drift apart.
 */

import { add, between as amid, type Frame, facing, JOINTS, type Q4, within } from './dealer-hands'
import { handAt, inOrder } from './dealer-order'
import {
  BURNED,
  cappedTo,
  capping,
  carriedAt,
  cutting,
  DRAWS,
  dealing,
  dealtInHand,
  GATHERS,
  gatheredTo,
  gathering,
  type Heard,
  handsAt,
  heardAt,
  LAY,
  overAt,
  PACK,
  posed,
  quicker,
  READY,
  reaching,
  type Stint,
  shuffling,
  squaring,
  street,
  surveying,
  type Throw,
  TURNED,
  thrown,
  turning,
  type Work,
} from './dealer-work'
import { type Beat, chance, GESTURES, type Keys, type Pose } from './motion'
import { FELT } from './rig'
import {
  type Act,
  BOARD,
  contact,
  DEALER,
  dealOrder,
  drawnInAt,
  fromSeat,
  HERO,
  HERO_AT,
  MUCK,
  PLACE,
  SEATS,
  type Spot,
} from './stage'

export { BURNED, LAY }
/** How long a pitched card is in the air, and how long it slides once it is down. */
export const FLIGHT = 0.45

/** Seconds from one pitched card to the next: brisk, and never so fast at a full table that it blurs. */
export const pitchEvery = (): number => Math.min(0.218, 4.3 / (2 * (SEATS.length + 1)))

/** When a place's first or second card leaves his fingers, from the start of the deal. */
export const pitchedAt = (place: number, round: number): number => {
  const n = dealOrder(place) + round * (SEATS.length + 1)
  // Nobody is a clock: a breath between the first of theirs and the second, and none quite even.
  return READY + (n + 0.4 * round + 0.05 * Math.sin(n * 2.4)) * pitchEvery()
}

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

export const STREET: Readonly<Record<Street, Timing>> = {
  // Three down in a pile, turned over as one, and spread.
  flop: { lay: 0.9, each: 0.36, turn: 1.95, turned: 2.35, out: 2.39, fan: 0.07, glide: 0.5, done: 3.03 },
  // One, turned as soon as it is down.
  turn: { lay: 0.9, each: 0, turn: 1.23, turned: 1.6, out: 1.64, fan: 0, glide: 0.5, done: 2.16 },
  // One, and a finger kept on it. Nobody at the table breathes. Then over, slowly.
  river: { lay: 0.9, each: 0, turn: 1.95, turned: 2.42, out: 2.46, fan: 0, glide: 0.54, done: 3.02 },
} // biome-ignore format: a street a line

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}
/** Thrown, and slowed by the felt. */
const slid = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3
const mix = (a: Spot, b: Spot, k: number, lift = 0): Spot => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k + Math.sin(Math.PI * k) * lift,
  a[2] + (b[2] - a[2]) * k,
]

/** From his own frame to the room's: he faces down it, so they differ only by where he sits. */
const inRoom = ({ p, q }: Frame): Frame => ({
  p: [p[0] + DEALER.x, p[1], p[2] + DEALER.z],
  q,
})
const spot = ([x, y, z]: Spot): Spot => [x - DEALER.x, y, z - DEALER.z]
/** The dealer's right hand comes forward to about here to let go, so that is where a throw is aimed from. */
const FROM = { x: -0.02, z: 0.67 }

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
  bow?: number | undefined
  /** How far it leans, in radians about the room's own two level axes. */
  tip?: readonly [number, number] | undefined
  /** In his fingers it is however they have it: the whole of the way it is turned, instead of the above. */
  way?: Q4 | undefined
  /** How large it is, where that is not what its place on the felt says. */
  size?: number | undefined
}
/** Cards are drawn larger the nearer they are to being read. This is how much, on the felt. */
export const SIZE = { hole: 1.2, own: 1.5, board: 1.78, burned: 1.2 }

// ---------------------------------------------------------------------------------------------
// The deal.

const homeOf = (place: number) => fromSeat(place, PLACE.cards.x, FELT, PLACE.cards.z)
/** Which way from his hand a place is. */
const toward = (place: number): Throw['to'] => {
  const [x, , z] = spot(homeOf(place))
  return [x - FROM.x, z - FROM.z]
}

/** A card pitched to a place: out of his fingers, flat and spinning, down short, and a slide home. */
export function pitched(
  home: Spot,
  facing: number,
  since: number,
  place: number,
  size: number,
): Dealt {
  const k = slid(since / FLIGHT)
  const leaves = inRoom(thrown(toward(place)))
  const [from, to] = [leaves.p as Spot, home]
  const far = Math.max(0.01, Math.hypot(to[0] - from[0], to[2] - from[2]))
  // It rides on the air with its leading edge up, and lies down as that runs out from under it.
  const air = Math.sin(Math.PI * Math.min(1, k * 1.04) ** 1.5)
  const nose = 0.16 * air
  const [x, y, z, w] = leaves.q
  const off = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))
  // Round once and more, in the way the wrist sent it, dying away with the slide.
  const whole = Math.PI * 2 * Math.round((facing + 7 - off) / (Math.PI * 2))
  return {
    at: mix(from, to, k, 0.012 * air),
    yaw: facing + (1 - k) * (off + whole - facing),
    flip: 0,
    ...(k < 1 || since < FLIGHT + SPRING ? { bow: 0.8 * air + sprung(since - FLIGHT * 0.72) } : {}),
    ...(nose > 0.001
      ? { tip: [(-nose * (to[2] - from[2])) / far, (nose * (to[0] - from[0])) / far] }
      : {}),
    size: 1 + (size - 1) * k,
  }
}

const works = new Map<string, Work>()
/** The same work is asked for every frame, and by everything that draws a part of it. */
function once(key: string, make: () => Work): Work {
  let work = works.get(key)
  if (work === undefined) {
    if (works.size > 40) works.clear()
    work = reaching(make())
    works.set(key, work)
  }
  return work
}

type Deal = Extract<Act, { kind: 'deal' }>
type Board = Extract<Act, { kind: 'board' }>
const servedIn = (act: Deal): readonly number[] =>
  act.places ?? [...SEATS.map((seat) => seat.index), HERO]
const dealWork = (act: Deal): Work => {
  const places = servedIn(act)
  return once(`deal/${SEATS.length}/${places.join()}`, () =>
    dealing(
      places
        .flatMap((place) =>
          [0, 1].map((round) => ({ at: pitchedAt(place, round), to: toward(place) })),
        )
        .sort((a, b) => a.at - b.at),
      pitchEvery(),
    ),
  )
}
/** A place's card while it is still in his fingers, on its way off the pack. */
export function inHisHand(act: Deal, place: number, round: number, t: number): Dealt | null {
  const at = pitchedAt(place, round)
  if (t - act.at >= at || t < act.at || !servedIn(act).includes(place)) return null
  const frame = dealtInHand(dealWork(act), at, pitchEvery(), t - act.at)
  return frame === null ? null : held(frame, 1)
}
const held = (frame: Frame, size: number): Dealt => {
  const { p, q } = inRoom(frame)
  return { at: [p[0], p[1], p[2]], yaw: 0, flip: 0, way: q, size }
}

// ---------------------------------------------------------------------------------------------
// The streets.

/** How many streets came before the one that begins with this card: three, then one, then one. */
const nthOf = (from: number) => (from === 0 ? 0 : from - 2)
/** How many cards are still in the pack before a street, and how many burned ones went before its own. */
function before(hand: readonly Act[], act: Board): { left: number; nth: number } {
  const deal = inOrder(hand).findLast((a): a is Deal => a.kind === 'deal' && a.at <= act.at)
  const nth = nthOf(act.from)
  // Which card of the board it is says how many went before it, whoever remembers them.
  return { left: PACK - act.from - nth - 2 * (deal === undefined ? 6 : servedIn(deal).length), nth }
}
/** Where a burned card goes, on the folded ones. */
function burnedTo(hand: readonly Act[], act: Board, nth: number): Spot {
  const folds = handAt(hand, act.at).filter((a) => a.kind === 'fold' && a.at < act.at)
  const under = folds.length * 2 + nth
  const [x, y, z] = MUCK
  return [x + nth * 0.012, y + 0.001 + under * 0.0013, z + nth * 0.004]
}
function streetWork(hand: readonly Act[], act: Board): Work {
  const name = streetOf(act.from)
  const s = STREET[name]
  const { left, nth } = before(hand, act)
  const to = spot(burnedTo(hand, act, nth))
  return once(`${name}/${act.count}/${left}/${to.map((x) => x.toFixed(4)).join()}`, () =>
    street(
      {
        takes: Array.from({ length: act.count }, (_, n) => s.lay + n * s.each),
        turn: s.turn,
        turned: s.turned,
        out: s.out,
        done: s.done,
        waits: name === 'river',
        spreads: act.count > 1,
      },
      to,
      left,
    ),
  )
}
/** Let go of a little above the felt, it takes this long to drop. */
const DROPS = 0.07
const [STEP, SHEET] = [0.0013, 0.0009 * TURNED]

/** A board card from the deck to its place, or null while it is still in the deck. */
export function boarded(hand: readonly Act[], act: Board, i: number, t: number): Dealt | null {
  const s = STREET[streetOf(act.from)]
  const n = i - act.from
  const since = t - act.at
  const leaves = s.lay + n * s.each
  if (since < leaves) return null
  const work = streetWork(hand, act)
  const carried = carriedAt(work, leaves, leaves + LAY, TURNED, since)
  if (carried !== null) return held(carried.frame, carried.size)
  if (since < s.out + n * s.fan) {
    // Turned over as one, the card on the bottom comes out on top.
    const turn = { turn: s.turn, turned: s.turned }
    const over = overAt(turn, since)
    const lies = turning(over)
    // They come up off their left edge, and lie on their backs with the felt under them again.
    const lift = ((act.count - 1) * STEP + SHEET) * ((1 - Math.cos((over * Math.PI) / 180)) / 2)
    const down: Frame = {
      p: add(within(lies, [n * 0.0015, n * STEP, n * 0.002]), [0, lift, 0]),
      q: lies.q,
    }
    const drop = (since - leaves - LAY) / DROPS
    const released = carriedAt(work, leaves, leaves + LAY, TURNED, leaves + LAY - 1e-4)
    const frame = drop < 1 && released !== null ? amid(released.frame, down, ease(drop)) : down
    return {
      ...held(frame, TURNED),
      flip: over / 180,
      // Bent a little by the fingers that turn it, and it snaps flat.
      ...(over > 0 && over < 180 ? { bow: 0.35 * Math.sin((Math.PI * over) / 180) } : {}),
    }
  }
  const out = (since - s.out - n * s.fan) / s.glide
  const from = inRoom(turning(180)).p
  const pile: Spot = [
    from[0] - n * 0.0015,
    FELT + 0.0008 + (act.count - 1 - n) * STEP,
    from[2] + n * 0.002,
  ]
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
    flip: 1,
    // Its far edge up as it glides, so the lamp runs down its face as it comes to lie flat.
    ...(k < 1
      ? { tip: [-0.3 * air, 0.22 * air * (home[0] - pile[0])], bow: 0.55 * air + settling }
      : settling > 0
        ? { bow: settling }
        : {}),
    size: TURNED + (SIZE.board - TURNED) * k,
  }
}

/** How many of the board's cards are face up on the felt. */
export const boardUp = (hand: readonly Act[], t: number): number =>
  handAt(hand, t).reduce(
    (up, act) =>
      act.kind === 'board' && t >= act.at + STREET[streetOf(act.from)].turned
        ? Math.max(up, act.from + act.count)
        : up,
    0,
  )

/** The card burned before a street, or null before it is. */
export function burnedAt(hand: readonly Act[], nth: number, t: number): Dealt | null {
  const act = handAt(hand, t).find((a): a is Board => a.kind === 'board' && nthOf(a.from) === nth)
  if (act === undefined || t < act.at + BURNED.takes) return null
  const since = t - act.at
  const work = streetWork(hand, act)
  const { takes, laid } = BURNED
  const carried = carriedAt(work, takes, laid, 1, since)
  if (carried !== null) return held(carried.frame, 1)
  const lies: Frame = { p: spot(burnedTo(hand, act, nth)), q: facing(nth * 3) }
  const drop = (since - laid) / DROPS
  const released = carriedAt(work, takes, laid, 1, laid - 1e-4)
  if (drop >= 1 || released === null) return held(lies, 1)
  return held(amid(released.frame, lies, ease(drop)), 1)
}

// ---------------------------------------------------------------------------------------------
// Between hands.

/** How many he has left when they are to go straight back on those: nobody having shown. Otherwise null. */
export function cappedOn(hand: readonly Act[]): number | null {
  const acts = handAt(hand, Number.POSITIVE_INFINITY)
  if (acts.some((act) => act.kind === 'reveal')) return null
  const [deal] = acts
  const boards = acts.filter((act): act is Board => act.kind === 'board')
  return (
    PACK -
    boards.reduce((sum, act) => sum + act.count + 1, 0) -
    2 * (deal?.kind === 'deal' ? servedIn(deal).length : 6)
  )
}
/**
 * A card on its way in from where it lay, the `n`th of them; null once it is one of the pack again. They
 * go in front of him to be shuffled, or straight back on the pack if he is given how many that has.
 */
export function drawnIn(
  card: Dealt,
  n: number,
  since: number,
  size: number,
  onto: number | null = null,
): Dealt | null {
  const { from, in: home } = onto === null ? GATHERS : DRAWS
  if (since >= home) return null
  // Face down before it goes anywhere, one just after another.
  const flip = card.flip * (1 - ease((since - 0.012 * n) / 0.3))
  if (since <= from) return { ...card, flip }
  const to = inRoom(onto === null ? gatheredTo(n) : cappedTo(n, onto))
  // The furthest are on their way first, and they all come together.
  const far = Math.min(1, Math.hypot(card.at[0] - to.p[0], card.at[2] - to.p[2]) / 1.5)
  const late = from + (1 - far) * 0.14
  const k = ease((since - late) / (home - 0.02 - late))
  const [x, y, z, w] = to.q
  const quarter = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))
  // A half turn makes no difference to a back, so it goes the short way.
  const yaw = quarter + Math.PI * Math.round((card.yaw - quarter) / Math.PI)
  return {
    at: mix(
      card.at,
      [to.p[0], to.p[1], to.p[2]],
      k,
      0.012 + 0.0011 * n + (onto === null ? 0 : 0.012),
    ),
    yaw: card.yaw + (yaw - card.yaw) * k,
    flip,
    size: size + (1 - size) * k,
  }
}

/** Which of his works are shuffles, and how much quicker than usual. */
const SHUFFLED = new WeakMap<Work, number>()
const shuffle = (got: number, pace: number): Work => {
  const work = once(`shuffle/${got}/${pace}`, () => quicker(shuffling(got), pace))
  SHUFFLED.set(work, pace)
  return work
}
/** How much quicker than his best he shuffles when there is a hand to be dealt. */
const PACE = 1.22

/** When he first picks the pack up in an empty car, and how long he will go on with nobody saying anything. */
const [IDLES, TIRES] = [2.4, 900]
/** How long he may have been at something when he is asked for a hand. */
const LONGEST = 8
type Idle = 'shuffle' | 'square' | 'cut'
const idling = (what: Idle, n: number): Work =>
  what === 'shuffle'
    ? shuffle(0, n % 3 === 0 ? 0.94 : 1)
    : once(what, what === 'square' ? squaring : cutting)
const idles: { at: number; what: Idle }[] = []
/**
 * What he does with nobody asking him for anything, by the clock and nothing else, so that it is the same
 * whenever it is asked about and whoever has forgotten the last hand. Never the same thing twice running,
 * and a breath between one and the next.
 */
function idlesTo(until: number): readonly { at: number; what: Idle }[] {
  for (let last = idles.at(-1); last === undefined || last.at < until; last = idles.at(-1)) {
    const n = idles.length
    if (last === undefined) {
      idles.push({ at: IDLES, what: 'shuffle' })
      continue
    }
    const what: Idle =
      last.what !== 'shuffle' && chance(41, n) < 0.72
        ? 'shuffle'
        : last.what === 'square' || (last.what === 'shuffle' && chance(43, n) < 0.45)
          ? 'cut'
          : 'square'
    idles.push({
      at: last.at + idling(last.what, n - 1).length + 0.5 + 2.2 * chance(47, n),
      what,
    })
  }
  return idles
}
const idleBetween = (from: number, to: number): Stint[] =>
  idlesTo(Math.min(to, from + TIRES)).flatMap(({ at, what }, n) =>
    at >= from && at < Math.min(to, from + TIRES)
      ? [{ at, work: idling(what, n), left: PACK }]
      : [],
  )
/** Whether nothing has yet happened that takes a card out of the pack, or his hands off it. */
const untouched = (hand: readonly Act[]): boolean =>
  !hand.some(({ kind }) => /^(deal|board|gather|win|reveal)$/.test(kind))

/** Everything he is asked to do with the pack, in order: each runs into the next, whenever that comes. */
export function stintsOf(told: readonly Act[]): Stint[] {
  const hand = inOrder(told)
  const stints: Stint[] = []
  let left = PACK
  const finish = (upTo: number, seen: readonly Act[]) => {
    const at = drawnInAt(seen)
    if (at === null || at >= upTo) return
    const caps = cappedOn(seen) !== null
    const pack = left
    stints.push({
      at,
      work: caps
        ? once(`cap/${pack}`, () => capping(pack))
        : once(`gather/${pack}`, () => gathering(pack)),
      left: PACK,
    })
    const got = caps ? 0 : PACK - left
    // With nothing shown the next hand is close behind, and he waits to see.
    const then = at + (caps ? 4.2 : GATHERS.in + 0.09)
    left = PACK
    if (then >= upTo) return
    const again = shuffle(got, PACE)
    stints.push({ at: then, work: again, left })
    // A look round to see who is ready, and then whatever he does until somebody says so.
    const looks = then + again.length + 0.2
    const round = once('survey', surveying)
    if (looks < upTo) stints.push({ at: looks, work: round, left })
    stints.push(...idleBetween(looks + round.length + 0.3, upTo))
  }
  hand.forEach((act, i) => {
    const seen = hand.slice(0, i)
    if (act.kind === 'deal') {
      finish(act.at, seen)
      // The first hand of all, or one so long after the last that nobody remembers it.
      if (stints.length === 0 && untouched(seen))
        stints.push(...idleBetween(Math.max(IDLES, act.at - LONGEST), act.at))
      if (servedIn(act).length > 0) {
        left = PACK - 2 * servedIn(act).length
        stints.push({ at: act.at, work: dealWork(act), left })
      }
    } else if (act.kind === 'board') {
      const { left: had } = before(hand, act)
      left = had - 1 - act.count
      stints.push({ at: act.at, work: streetWork(hand, act), left })
    } else if (act.kind === 'gather') stints.push({ at: act.at, work: null, left })
    else if (act.kind === 'win' && drawnInAt(seen) === null)
      stints.push({ at: contact(act).grip - 0.5, work: null, left })
  })
  finish(Number.POSITIVE_INFINITY, hand)
  if (untouched(hand)) stints.push(...idleBetween(IDLES, Number.POSITIVE_INFINITY))
  return stints.sort((a, b) => a.at - b.at)
}

/** Every shuffle he makes, when it begins, and what there is to hear in it: in seconds from then. */
export const shufflesIn = (hand: readonly Act[]): { at: number; until: number; heard: Heard }[] => {
  const stints = stintsOf(hand)
  return stints.flatMap(({ at, work }, i) => {
    const pace = work === null ? undefined : SHUFFLED.get(work)
    // One that is broken off is not heard past there.
    return pace === undefined
      ? []
      : [{ at, until: stints[i + 1]?.at ?? Number.POSITIVE_INFINITY, heard: heardAt(pace) }]
  })
}

/** Keys that are left off for something else, from then on: eased away from wherever they had got to. */
function cutShort(keys: Keys, at: number): Keys {
  const out: [number, Partial<Pose>][] = []
  const end = Math.min(at + 0.36, keys.at(-1)?.[0] ?? 0)
  for (let t = 0; t < end; t += 0.02) {
    const left = 1 - ease((t - at) / 0.34)
    const pose = posed(keys, t)
    for (const name of Object.keys(pose) as (keyof Pose)[]) pose[name] = (pose[name] ?? 0) * left
    out.push([t, pose])
  }
  out.push([end, {}])
  return out
}

/** The bets drawn in, begun when he is told to and not before: a little brisker out to them. */
const SWEEPS: Keys = GESTURES.sweep.map(([t, pose], i) => [i === 0 ? 0 : t - 0.08, pose])

const TEMPO = 1.01
const runs = new Map<string, Keys>()
/** One unbroken run of work, as the pose has it. */
function runKeys(stints: readonly Stint[], from: number, to: number): Keys {
  const key = stints
    // What came before had let go of him by the time this began, so the same work is only worked out once.
    .filter(({ at }) => at >= from && at < to)
    .map(({ at, work }) => `${(at - from).toFixed(3)}/${work === null ? '-' : idOf(work)}`)
    .join(' ')
  const name = `${(to - from).toFixed(3)} ${key}`
  let keys = runs.get(name)
  if (keys === undefined) {
    if (runs.size > 48) runs.clear()
    const made: [number, Partial<Pose>][] = [[0, {}]]
    for (let t = 0.02; t < to - from; t += 0.02) {
      const { r, l, body } = handsAt(stints, from + t)
      const [rx = 0, ry = 0, rz = 0, rw = 0, rp = 0, rr = 0] = r
      const [lx = 0, ly = 0, lz = 0, lw = 0, lp = 0, lr = 0] = l
      const sure = Math.max(r[6 + JOINTS] ?? 0, l[6 + JOINTS] ?? 0)
      made.push([t * TEMPO, { ...body, sure, rx, ry, rz, rw, rp, rr, lx, ly, lz, lw, lp, lr }])
    }
    made.push([(to - from) * TEMPO, {}])
    keys = made
    runs.set(name, keys)
  }
  return keys
}
const ids = new WeakMap<Work, number>()
let made = 0
const idOf = (work: Work): number => {
  const id = ids.get(work) ?? ++made
  ids.set(work, id)
  return id
}

/** What the conductor does: deal, turn the board, draw the bets in, pay the pot, shuffle while nobody is playing. */
export function dealerBeats(told: readonly Act[]): Beat[] {
  const hand = inOrder(told)
  const beats: Beat[] = []
  const stints = stintsOf(hand)
  // Runs of work with nothing between them: one timeline each, so that nothing starts from nowhere.
  const busy: { from: number; to: number }[] = []
  for (const { at, work } of stints) {
    if (work === null) continue
    const run = busy.at(-1)
    if (run !== undefined && at <= run.to) {
      // Stopped, it has as long as it takes to let go; or as long as the next thing takes.
      run.to = at + Math.max(0.34, work.length)
    } else busy.push({ from: at, to: at + work.length })
  }
  for (const { from, to } of busy) {
    // Sent for something else while he is at it, his own work is over once he has let go of it.
    const off = stints.find(({ at, work }) => work === null && at > from && at < to)
    const again =
      off === undefined ? undefined : stints.find(({ at, work }) => work !== null && at > off.at)
    const until =
      off !== undefined && (again === undefined || again.at > off.at + 0.34) ? off.at + 0.34 : to
    beats.push({ at: from, gesture: 'burn', keys: runKeys(stints, from, until) })
  }
  /** Something the pose does by itself: not while he is at work, and let go of when work begins. */
  const also = (at: number, gesture: Beat['gesture']) => {
    const keys = GESTURES[gesture]
    if (busy.some(({ from, to }) => at > from && at < to - 0.3)) return
    const next = busy.find(({ from }) => from >= at)
    const has = next === undefined ? Number.POSITIVE_INFINITY : (next.from - at) * TEMPO
    beats.push(
      has >= (keys.at(-1)?.[0] ?? 0) ? { at, gesture } : { at, gesture, keys: cutShort(keys, has) },
    )
  }
  const beside = (side: number) =>
    SEATS.filter((seat) => seat.x * side > 0).sort((a, b) => a.x * side - b.x * side)[0]?.index
  for (const act of hand) {
    if ((act.kind === 'bet' || act.kind === 'allin') && act.seat !== HERO) {
      const side = act.seat === beside(1) ? 'yieldL' : act.seat === beside(-1) ? 'yieldR' : null
      // For an all-in he keeps out of the way until they are up as well.
      if (side !== null)
        for (const wait of act.kind === 'allin' ? [-0.45, 1.3] : [-0.45])
          also(contact(act).grip + wait, side)
    }
    if (act.kind === 'win' && act.seat !== HERO) {
      // Two arms out for a pot need the room as well.
      const side = act.seat === beside(1) ? 'yieldL' : act.seat === beside(-1) ? 'yieldR' : null
      // And to sit back down first, for whoever has been cheering on their feet.
      if (side !== null) for (const wait of act.big ? [1.7, 3.3] : [0.3]) also(act.at + wait, side)
    }
    if (act.kind === 'gather') beats.push({ at: act.at, gesture: 'sweep', keys: SWEEPS })
    else if (act.kind === 'win') {
      const { grip } = contact(act)
      const x = act.seat === HERO ? HERO_AT.x : (SEATS[act.seat]?.x ?? 0)
      beats.push({ at: grip - 0.5, gesture: x < 0 ? 'pushL' : 'pushR' })
    }
  }
  // Drawing in and paying out are what he was stopped for, and are themselves cut short by the next job.
  return beats
    .map((beat) => {
      if (!/^(sweep|push)/.test(beat.gesture)) return beat
      const next = stints.find(({ at, work }) => work !== null && at > beat.at)
      const has = next === undefined ? Number.POSITIVE_INFINITY : (next.at - beat.at) * TEMPO
      const keys = beat.keys ?? GESTURES[beat.gesture]
      return has >= (keys.at(-1)?.[0] ?? 0) ? beat : { ...beat, keys: cutShort(keys, has) }
    })
    .sort((a, b) => a.at - b.at)
}
