/**
 * How every chip on the table moves, one by one.
 *
 * `pilesAt` says what each pile is worth; this says where each chip of it is. A pile that changes is
 * the same chips going somewhere else: they come off the front of a stack, slide, stop with the
 * felt, tumble into the pot and stack up again. All of it is worked out from the acts and the time,
 * so it is the same however often, and in whatever order, a moment is looked at. What is drawn is
 * always worth exactly what is on the table: chips are only ever changed for others all at once,
 * and only for the same amount.
 */

import { denominations } from '@river/engine'
import { type Column, fullness, handful, PLAQUES, TALLEST } from './chips'
import { FELT } from './rig'
import { type Act, contact, fromSeat, HERO, PLACE, POT, type Spot } from './stage'

// A third over life size: the chips are the score, and have to read from the chair.
export const RADIUS = 0.027
export const HEIGHT = 0.0056
export const PITCH = RADIUS * 2 + 0.0015

/** One chip: where the middle of its underside is, how it is turned, and how it leans. */
export interface Disc {
  value: number
  x: number
  y: number
  z: number
  spin: number
  /** Radians off flat, about a level axis pointing `way`. */
  tilt: number
  way: number
  /** Its place in the pile: which column, which row of them, how far up, and whether it is on top. */
  col: number
  row: number
  up: number
  top: boolean
}
type Discs = readonly Disc[]
type Form = (t: number) => Discs

const clamp = (x: number) => Math.min(1, Math.max(0, x))
export const smooth = (x: number) => {
  const c = clamp(x)
  return c * c * (3 - 2 * c)
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** A number from 0 to 1 that is always the same for the same chip. */
const luck = (a: number, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + 4.7) * 43758.5453
  return s - Math.floor(s)
}

/** How far along pushed chips are while a palm is behind them. */
export const driven = (t: number, grip: number, release: number) =>
  smooth(clamp((t - grip) / Math.max(1e-6, release - grip)) ** 0.85)

// Fastest at half way; from there the hand slows quicker than the felt slows the chips.
const HALF = 0.5 ** (1 / 0.85)
const PACE = 1.5 * 0.85 * HALF ** -0.15
const STOPS = HALF + 1 / PACE
/** How far along chips are when they are let run: driven to their fastest, then slowed by the felt alone. */
export function run(x: number): number {
  if (x <= HALF) return smooth(Math.max(0, x) ** 0.85)
  const left = clamp((STOPS - x) * PACE)
  return 1 - 0.5 * left * left
}

/** The larger of two, without a corner where one overtakes the other. */
const larger = (a: number, b: number, soft: number) =>
  0.5 * (a + b + Math.sqrt((a - b) ** 2 + soft * soft))

const columnsOf = new Map<string, readonly Column[]>()
/** The chips an amount is shown as. The same few amounts are asked for every frame. */
export function columnsFor(amount: number, inPlay: number): readonly Column[] {
  const want = fullness(amount, inPlay)
  const key = `${amount}/${want}`
  let columns = columnsOf.get(key)
  if (columns === undefined) {
    if (columnsOf.size > 400) columnsOf.clear()
    columns = handful(amount, want)
    columnsOf.set(key, columns)
  }
  return columns
}

interface Stand {
  /** Columns in a row, five for a stack and four for what is pushed or won; and anything between. */
  wide: number
  /** How much further apart than touching. */
  gap: number
  /** How far a chip may be off the one below it. */
  untidy: number
}
const NEAT: Stand = { wide: 5, gap: 1, untidy: 0.0008 }
const TOSSED: Stand = { wide: 4, gap: 1.07, untidy: 0.0019 }

/** Where column `c` of `n` stands: across the seat, and out from it. */
function slot(c: number, n: number, wide: number): [number, number] {
  const across = (c % wide) * PITCH - ((Math.min(wide, n) - 1) * PITCH) / 2
  return [across, Math.floor(c / wide) * PITCH]
}

const stood = new Map<string, Discs>()
/** An amount standing still. */
function stand(amount: number, inPlay: number, at: Spot, facing: number, how: Stand): Discs {
  const key = `${amount}/${inPlay}/${facing}/${how.wide}/${at[0].toFixed(4)}/${at[2].toFixed(4)}`
  let discs = stood.get(key)
  if (discs === undefined) {
    if (stood.size > 300) stood.clear()
    discs = laid(columnsFor(amount, inPlay), at, facing, how)
    stood.set(key, discs)
  }
  return discs
}

function laid(columns: readonly Column[], at: Spot, facing: number, how: Stand): Disc[] {
  const discs: Disc[] = []
  const [bx, , bz] = fromSeat(facing, 0, 0, 0)
  columns.forEach((column, c) => {
    const [across, out] = slot(c, columns.length, how.wide)
    const [ox, , oz] = fromSeat(facing, across * how.gap, 0, out * how.gap)
    for (let i = 0; i < column.count; i++) {
      const wobble = Math.sin(i * 12.9 + c * 78.2 + facing * 37.7)
      discs.push({
        value: column.value,
        x: at[0] + ox - bx + wobble * how.untidy,
        y: at[1] + 0.0006 + i * HEIGHT,
        z: at[2] + oz - bz + Math.cos(i * 4.1 + c) * how.untidy,
        spin: wobble * 3,
        tilt: 0,
        way: 0,
        col: c,
        row: Math.floor(c / how.wide),
        up: i,
        top: i === column.count - 1,
      })
    }
  })
  return discs
}

/**
 * Which chip becomes which. A chip goes to a place of its own colour if there is one, and the first
 * `front` places are filled from the front and the top. Whatever is left over is change being made.
 */
function pair(
  from: Discs,
  to: Discs,
  front: number,
): { ahead: number[]; back: number[]; spare: number[]; wanting: number[] } {
  const ahead = new Array<number>(from.length).fill(-1)
  const back = new Array<number>(to.length).fill(-1)
  const pools = new Map<number, number[]>()
  from.forEach((disc, i) => {
    const pool = pools.get(disc.value)
    if (pool === undefined) pools.set(disc.value, [i])
    else pool.push(i)
  })
  const heads = new Map<number, number>()
  to.forEach((disc, j) => {
    const pool = pools.get(disc.value)
    if (pool === undefined) return
    const head = heads.get(disc.value) ?? 0
    if (pool.length <= head) return
    const i = (j < front ? pool.pop() : pool[head]) as number
    if (j >= front) heads.set(disc.value, head + 1)
    back[j] = i
    ahead[i] = j
  })
  const spare = ahead.flatMap((j, i) => (j < 0 ? [i] : []))
  const wanting = back.flatMap((i, j) => (i < 0 ? [j] : []))
  // The front places come first, so they are changed from the front of what is left.
  wanting.forEach((j, n) => {
    back[j] = spare[spare.length - 1 - (n % Math.max(1, spare.length))] ?? 0
  })
  spare.forEach((i, n) => {
    ahead[i] = wanting[(spare.length - 1 - n) % Math.max(1, wanting.length)] ?? 0
  })
  return { ahead, back, spare, wanting }
}

const KINDS = [...denominations(), ...PLAQUES].map(({ value }) => value).sort((a, b) => b - a)

/** Some chips changed for others worth exactly the same. */
interface Trade {
  give: number[]
  take: number[]
}

/**
 * The change to be made between two piles, as the smallest exchanges that are each exact, so that it
 * can be made a little at a time. Chips are given up from the top.
 */
function trades(
  from: Discs,
  spare: readonly number[],
  to: Discs,
  wanting: readonly number[],
): Trade[] {
  const worth = (all: Discs, i: number) => all[i]?.value ?? 0
  const down = (all: Discs, some: readonly number[]) =>
    [...some].sort((a, b) => worth(all, b) - worth(all, a) || b - a)
  const made: Trade[] = []
  /** Each of these for several of those. */
  const change = (one: Discs, ones: number[], many: Discs, lots: number[], up: boolean) => {
    for (const i of [...ones]) {
      let need = worth(one, i)
      const picks: number[] = []
      for (const j of lots) {
        const value = worth(many, j)
        if (value <= need) {
          picks.push(j)
          need -= value
        }
        if (need === 0) break
      }
      if (need !== 0 || picks.length === 0) continue
      for (const j of picks) lots.splice(lots.indexOf(j), 1)
      ones.splice(ones.indexOf(i), 1)
      made.push(up ? { give: picks, take: [i] } : { give: [i], take: picks })
    }
  }
  const [gives, takes] = [down(from, spare), down(to, wanting)]
  change(to, takes, from, gives, true)
  change(from, gives, to, takes, false)
  // Whatever comes out even only all together.
  if (gives.length > 0 || takes.length > 0) made.push({ give: gives, take: takes })
  return made
}

/** How far off a chip may be put down when the column it is changed from is not the lowest. */
const BESIDE = PITCH * 4.5

/**
 * Where each pick stands, each by itself. When change is made there are more chips than there were
 * places: those with no place of their own are put on the lowest columns round about, evenly.
 */
function places(among: Discs, picks: readonly number[]): (Disc | undefined)[] {
  const taken = new Set<number>()
  let tops: Disc[] | null = null
  return picks.map((pick) => {
    const disc = among[pick]
    if (disc === undefined) return undefined
    if (!taken.has(pick)) {
      taken.add(pick)
      return disc
    }
    if (tops === null) {
      tops = []
      for (const other of among) {
        const i = tops.findIndex((top) => Math.hypot(top.x - other.x, top.z - other.z) < RADIUS)
        if (i < 0) tops.push(other)
        else if (other.y > (tops[i] as Disc).y) tops[i] = other
      }
    }
    let low = -1
    for (const [i, top] of tops.entries())
      if (
        Math.hypot(top.x - disc.x, top.z - disc.z) < BESIDE &&
        (low < 0 || top.y < (tops[low] as Disc).y - 1e-6)
      )
        low = i
    const under = tops[low] ?? disc
    const put = { ...under, y: under.y + HEIGHT, up: under.up + 1 }
    if (low >= 0) tops[low] = put
    return put
  })
}

/**
 * A chip on its way from one place to another: `k` of the way, thrown `lift` high, turning over
 * `turns` times. Spilt, it does not fly in its column: that comes down and runs out along the felt.
 */
function between(
  a: Disc,
  b: Disc,
  k: number,
  lift: number,
  turns: number,
  as: Disc,
  spilt?: number,
): Disc {
  if (k >= 1) return b.value === as.value ? b : { ...b, value: as.value }
  if (k <= 0) return as === a ? a : { ...a, value: as.value }
  const far = Math.hypot(b.x - a.x, b.z - a.z)
  const midway = Math.sin(Math.PI * k)
  // Two that change places go one over the other, not through each other.
  const over = far > 0.02 ? 0.004 + 0.018 * luck(as.col * 3.1 + as.up, as.value % 997) : 0
  const tilt = turns === 0 ? midway * Math.min(0.5, far * 2) : turns * 2 * Math.PI * k
  const sin = Math.abs(Math.sin(tilt))
  const under = Math.max(0, -Math.cos(tilt)) * HEIGHT
  let [x, z] = [lerp(a.x, b.x, k), lerp(a.z, b.z, k)]
  let high = lerp(a.y, b.y, k) - FELT
  if (spilt !== undefined) {
    // The higher it stood, the further it runs from the others.
    const out = midway * (0.012 + 0.0042 * a.up) * (0.4 + 0.6 * luck(spilt, 21))
    const about = luck(spilt, 22) * 2 * Math.PI
    x += Math.cos(about) * out
    z += Math.sin(about) * out
    high *= 1 - 0.86 * Math.min(1, midway * 1.5)
  }
  return {
    ...as,
    x,
    // Never through what it comes down on, however it is turned.
    y: FELT + high + midway * (lift + over) + sin * RADIUS + under,
    z,
    spin: lerp(a.spin, b.spin, k),
    tilt,
    way: Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2,
  }
}

/** A chip that lands flat but not all at once: it rings round its edge, faster and lower, and stops. */
function rocked(disc: Disc, since: number, seed: number): Disc {
  const long = 0.42 + 0.2 * luck(seed, 3)
  const s = since / long
  if (!disc.top || s <= 0 || s >= 1) return disc
  const tilt = (0.09 + 0.13 * luck(seed, 1)) * smooth(s / 0.12) * (1 - s) ** 0.7
  return {
    ...disc,
    tilt,
    way: luck(seed, 2) * 6.28 + 15 * (1 - (1 - s) ** 0.55),
    y: disc.y + Math.sin(tilt) * RADIUS,
  }
}

/** How long chips take to come off the stack they are bet from, of the time it takes to push them. */
const OFF = 0.36
/** How long what is left behind takes to close up. */
const CLOSE = 0.3
/** How long a bet takes to settle after the hand has left it. */
const SETTLE = 0.42
/** And how much longer the last of it may go on rocking. */
const ROCKS = 0.3
/** How long the bets take to be drawn in, and then to be changed up, put by, and squared. */
export const SWEEP = 0.9
export const CHANGE = 0.36
export const HOP = 0.16
const TIDY = 0.24
export const SQUARE = CHANGE + HOP + TIDY
/** How long a winner's stack takes to build itself up again. */
const RESTACK = 0.62

/** A big exchange in equal parts, each worth one chip of some smaller kind; or null if it is small, or cannot be. */
function halfway(from: Discs, { give, take }: Trade, to: Discs): number[][] | null {
  const whole = to[take[0] ?? -1]?.value ?? 0
  if (take.length !== 1 || give.length <= 12) return null
  for (const kind of KINDS) {
    if (kind >= whole || whole % kind !== 0) continue
    if (whole / kind > 12) return null
    const parts: number[][] = []
    let [part, worth]: [number[], number] = [[], 0]
    for (const i of give) {
      part.push(i)
      worth += from[i]?.value ?? 0
      if (worth > kind) break
      if (worth === kind) {
        parts.push(part)
        ;[part, worth] = [[], 0]
      }
    }
    if (part.length === 0) return parts
  }
  return null
}

/** What was drawn in, changed up into the pot: a few at a time to a pile beside it, and then squared. */
function changed(heap: Discs, rests: Discs, wide: number, since: number): Discs {
  const { back, spare, wanting } = pair(heap, rests, 0)
  const made = trades(heap, spare, rests, wanting)
  const discs: Disc[] = []
  const tidy = smooth((since - CHANGE - HOP) / TIDY)
  const want = new Set(wanting)
  rests.forEach((disc, j) => {
    const source = heap[back[j] ?? 0]
    if (!want.has(j) && source !== undefined)
      discs.push(between(source, disc, tidy, 0.008, 0, disc))
  })
  // A lot of small ones for one big one goes by way of something between the two.
  const steps = made.flatMap((trade) => {
    const parts = halfway(heap, trade, rests)
    return parts === null
      ? [{ ...trade, by: 0, first: false }]
      : parts.map((give, i) => ({ give, take: trade.take, by: parts.length, first: i === 0 }))
  })
  const [bx, , bz] = fromSeat(HERO, 0, 0, 0)
  const [across] = slot(0, wide, wide)
  const beside = (n: number, disc: Disc): Disc => {
    const off = (across - PITCH * (1 + Math.floor(n / TALLEST))) * TOSSED.gap
    const [dx, , dz] = fromSeat(HERO, off, 0, 0)
    const up = n % TALLEST
    const y = POT[1] + 0.0006 + up * HEIGHT
    return { ...disc, x: POT[0] + dx - bx, y, z: POT[2] + dz - bz, up }
  }
  let put = 0
  steps.forEach(({ give, take, by, first }, n) => {
    const now = since - (CHANGE * (n + 0.5)) / steps.length
    if (now < 0) {
      for (const i of give) discs.push(heap[i] as Disc)
      put += by > 0 ? 1 : take.length
      return
    }
    // From where the lowest of those it is changed for stood.
    const low = give.reduce<Disc | undefined>((least, i) => {
      const disc = heap[i]
      return least === undefined || (disc !== undefined && disc.up < least.up) ? disc : least
    }, undefined)
    if (by > 0 && since < CHANGE + HOP) {
      const disc = rests[take[0] ?? 0] as Disc
      const part = { ...beside(put, disc), value: disc.value / by }
      discs.push(between(low ?? part, part, smooth(now / HOP), 0.02, 0, part))
      put++
      return
    }
    if (by > 0 && !first) {
      put++
      return
    }
    take.forEach((j, m) => {
      const disc = rests[j] as Disc
      const from = low === undefined ? disc : { ...low, y: low.y + m * HEIGHT, up: low.up + m }
      const there = between(from, beside(put, disc), smooth(now / HOP), 0.02, 0, disc)
      put++
      discs.push(tidy > 0 ? between(there, disc, tidy, 0.012, 0, disc) : there)
    })
  })
  return discs
}

/** Chips on their way in, at `x` of the push: off the front of what stays, and then along with the palm. */
function pushed(
  columns: readonly Column[],
  seat: number,
  x: number,
  behind: number,
  onto: number,
  wall: boolean,
): Disc[] {
  const n = columns.length
  const [sx, sz] = [PLACE.stack.x, PLACE.stack.z]
  const [dx, dz] = [PLACE.bet.x - sx, PLACE.bet.z - sz]
  const discs: Disc[] = []
  columns.forEach((column, c) => {
    const row = Math.floor(c / 4)
    // The furthest go first and stop first, so a wall of them arrives as a wave.
    const own = x * (1 + row * (wall ? 0.075 : 0.05) + (luck(c, seat) - 0.5) * 0.05)
    const s = run(own)
    const p = Math.min(1, larger((behind * PITCH) / dz, s, 0.12 * (1 - s)))
    const loose = Math.sin(Math.PI * s)
    const wide = smooth(x / OFF)
    const [a5, o5] = slot(c, n, 5)
    const [a4, o4] = slot(c, n, 4)
    const gap = lerp(1, TOSSED.gap, wide) + loose * 0.07
    // Up onto what is there already, each row before it gets to it.
    const meets = (dz - (row + 2) * PITCH * TOSSED.gap) / dz
    const climb = onto * smooth((p - meets + 0.3) / 0.3)
    const jolt = Math.sin(Math.PI * clamp((own - HALF) / (STOPS - HALF)))
    for (let i = 0; i < column.count; i++) {
      const wobble = Math.sin(i * 12.9 + c * 78.2 + seat * 37.7)
      const untidy = lerp(NEAT.untidy, TOSSED.untidy, wide)
      // Slowed from below: the top of a column runs on a little further than its foot.
      const lean = jolt * (i / 20) * 0.009
      const [px, , pz] = fromSeat(
        seat,
        sx + dx * p + lerp(a5, a4, wide) * gap,
        0,
        sz + dz * p + lerp(o5, o4, wide) * gap + lean,
      )
      discs.push({
        value: column.value,
        x: px + wobble * untidy,
        y: FELT + 0.0006 + i * HEIGHT + climb,
        z: pz + Math.cos(i * 4.1 + c) * untidy,
        spin: wobble * 3,
        tilt: 0,
        way: 0,
        col: c,
        row,
        up: i,
        top: i === column.count - 1,
      })
    }
  })
  return discs
}

/**
 * How many of a hand's moves of chips are over, or null while any chip is moving. Two moments of one
 * hand with the same answer have every chip in the same place, so neither has to be worked out twice.
 */
export function settledAt(hand: readonly Act[], t: number): number | null {
  let over = 0
  for (const act of hand) {
    let [from, to] = [0, 0]
    if (act.kind === 'gather') [from, to] = [act.at, act.at + SWEEP + SQUARE]
    else if (act.kind === 'bet' || act.kind === 'allin' || act.kind === 'win') {
      const { grip, release } = contact(act)
      from = grip
      to = release + (act.kind === 'win' ? RESTACK : SETTLE + ROCKS)
    } else continue
    if (t >= to) over++
    else if (t >= from) return null
  }
  return over
}

/** Every chip on the table at a moment. */
export function discsAt(
  hand: readonly Act[],
  stacks: readonly number[],
  t: number,
  opening = 0,
): Disc[] {
  const inPlay = stacks.reduce((total, stack) => total + stack, opening)
  const behind = [...stacks]
  const bets = stacks.map(() => 0)
  let pot = opening
  const none: Form = () => []
  const stack = (seat: number, amount: number): Discs =>
    amount <= 0
      ? []
      : stand(amount, inPlay, fromSeat(seat, PLACE.stack.x, FELT, PLACE.stack.z), seat, NEAT)
  const bet = (seat: number, amount: number): Discs =>
    amount <= 0
      ? []
      : stand(amount, inPlay, fromSeat(seat, PLACE.bet.x, FELT, PLACE.bet.z), seat, TOSSED)
  const middle = (amount: number): Discs =>
    amount <= 0 ? [] : stand(amount, inPlay, POT, HERO, TOSSED)
  const stackForm: Form[] = behind.map((amount, seat) => () => stack(seat, amount))
  const betForm: Form[] = bets.map(() => none)
  let potForm: Form = () => middle(opening)
  const going: Disc[] = []

  for (const act of hand) {
    if (act.kind === 'bet' || act.kind === 'allin') {
      const { grip, release } = contact(act)
      if (t < grip) continue
      const { seat } = act
      const had = behind[seat] ?? 0
      const amount = Math.min(act.amount, had)
      if (amount <= 0) continue
      const there = bets[seat] ?? 0
      behind[seat] = had - amount
      const [was, stays] = [stackForm[seat] ?? none, stack(seat, had - amount)]
      const rows = stays.reduce((most, disc) => Math.max(most, disc.row + 1), 0)
      const high = bet(seat, there).reduce((most, disc) => Math.max(most, disc.up + 1), 0) * HEIGHT
      const columns = columnsFor(amount, inPlay)
      const over = release - grip
      const moving = (now: number): Discs => {
        const x = (now - grip) / over
        const to = pushed(columns, seat, x, rows, high, act.kind === 'allin')
        if (x >= OFF) return to
        const from = was(now)
        const sources = places(from, pair(from, [...to, ...stays], to.length).back)
        return to.map((disc, j) => {
          const source = sources[j]
          // The top ones first, one after another off the front.
          const late = (1 - disc.up / 20) * 0.3
          return source === undefined
            ? disc
            : between(source, disc, smooth((x / OFF - late) / (1 - late)), 0.012, 0, disc)
        })
      }
      stackForm[seat] = (now) => {
        const k = (now - grip) / CLOSE
        if (k >= 1) return stays
        const from = was(now)
        const count = columns.reduce((total, column) => total + column.count, 0)
        const to = [...pushed(columns, seat, 0, rows, 0, false), ...stays]
        const sources = places(from, pair(from, to, count).back)
        return stays.map((disc, j) => {
          const source = sources[count + j]
          return source === undefined ? disc : between(source, disc, smooth(k), 0, 0, disc)
        })
      }
      if (t < release) going.push(...moving(t))
      else {
        const before = betForm[seat] ?? none
        const rests = bet(seat, there + amount)
        bets[seat] = there + amount
        betForm[seat] = (now) => {
          const since = now - release
          if (since >= SETTLE + ROCKS) return rests
          const from = [...before(now), ...moving(now)]
          const sources = places(from, pair(from, rests, 0).back)
          return rests.map((disc, j) => {
            const source = sources[j]
            const down =
              source === undefined
                ? disc
                : between(source, disc, smooth(since / SETTLE), 0.006, 0, disc)
            const front = disc.row === Math.floor((rests.at(-1)?.col ?? 0) / 4)
            const last = disc.col === rests.at(-1)?.col
            return last || (front && luck(disc.col, seat) > 0.4)
              ? rocked(down, since - 0.02 - 0.05 * luck(disc.col, 5), disc.col + seat * 7)
              : down
          })
        }
      }
    } else if (act.kind === 'gather' && t >= act.at) {
      const thrown = bets.reduce((total, amount) => total + amount, 0)
      if (thrown === 0) continue
      const sources = [potForm, ...betForm.filter((_, seat) => (bets[seat] ?? 0) > 0)]
      const { at } = act
      pot += thrown
      const rests = middle(pot)
      bets.fill(0)
      betForm.fill(none)
      potForm = (now) => {
        const since = now - at
        if (since >= SWEEP + SQUARE) return rests
        const from = sources.flatMap((form) => form(now))
        // Everything that came in, by colour, in no more than two rows.
        const counts = new Map<number, number>()
        for (const disc of from) counts.set(disc.value, (counts.get(disc.value) ?? 0) + 1)
        const columns = [...counts]
          .sort(([a], [b]) => b - a)
          .flatMap(([value, count]) =>
            Array.from({ length: Math.ceil(count / TALLEST) }, (_, i) => ({
              value,
              count: Math.min(TALLEST, count - i * TALLEST),
            })),
          )
        const how = { ...TOSSED, wide: Math.max(4, Math.ceil(columns.length / 2)) }
        const heap = laid(columns, POT, HERO, how)
        if (since >= SWEEP) return changed(heap, rests, how.wide, since - SWEEP)
        const { ahead } = pair(from, heap, 0)
        const landed = from.map((disc, i) => heap[ahead[i] ?? 0] ?? disc)
        const tall = landed.reduce((most, disc) => Math.max(most, disc.up + 1), 1)
        return from.map((disc, i) => {
          const to = landed[i] as Disc
          const far = Math.hypot(to.x - disc.x, to.z - disc.z)
          // What lies at the bottom has to be there first.
          const late = 0.34 * ((0.7 * to.up) / tall + 0.3 * luck(i, 9))
          const k = smooth((since / SWEEP - late) / (0.98 - late))
          const turns = far > 0.12 && luck(i, 4) > 0.45 ? 1 : 0
          return between(
            disc,
            { ...to, value: disc.value },
            k,
            Math.min(0.012, far * 0.05),
            turns,
            disc,
            far > 0.12 ? i : undefined,
          )
        })
      }
    } else if (act.kind === 'win') {
      const { grip, release } = contact(act)
      if (t < grip || pot === 0) continue
      const { seat } = act
      const won = Math.min(pot, act.amount ?? pot)
      const whole = potForm
      const left = middle(pot - won)
      const held = behind[seat] ?? 0
      const had = stackForm[seat] ?? none
      const rows = stack(seat, held).reduce((most, disc) => Math.max(most, disc.row + 1), 0)
      // In front of what they have, and never on it.
      const heap = stand(
        won,
        inPlay,
        fromSeat(seat, PLACE.stack.x, FELT, PLACE.stack.z + rows * PITCH + (rows > 0 ? 0.004 : 0)),
        seat,
        TOSSED,
      )
      const tall = heap.reduce((most, disc) => Math.max(most, disc.up + 1), 1)
      const home = fromSeat(seat, PLACE.stack.x, FELT, PLACE.stack.z)
      const long = Math.max(0.01, Math.hypot(home[0] - POT[0], home[2] - POT[2]))
      const [wx, wz] = [(home[0] - POT[0]) / long, (home[2] - POT[2]) / long]
      const raked = (now: number): Discs => {
        const x = (now - grip) / (release - grip)
        if (x >= 1) return heap
        const from = whole(now)
        const sources = places(from, pair(from, [...heap, ...left], heap.length).back)
        return heap.map((disc, j) => {
          const source = sources[j]
          if (source === undefined) return disc
          // Nearest the winner first, and from the bottom of what they are building.
          const near = clamp(0.5 - ((source.x - POT[0]) * wx + (source.z - POT[2]) * wz) / 0.24)
          const late = 0.38 * (0.35 * near + (0.5 * disc.up) / tall + 0.15 * luck(j, 6))
          const k = smooth((x - late) / (0.99 - late))
          return between(source, disc, k, 0.01, luck(j, 7) > 0.7 ? 1 : 0, disc, j)
        })
      }
      pot -= won
      potForm = (now) => {
        const k = (now - grip) / CLOSE
        if (k >= 1) return left
        const from = whole(now)
        const sources = places(from, pair(from, [...heap, ...left], heap.length).back)
        return left.map((disc, j) => {
          const source = sources[heap.length + j]
          return source === undefined ? disc : between(source, disc, smooth(k), 0, 0, disc)
        })
      }
      if (t < release) going.push(...raked(t))
      else {
        behind[seat] = held + won
        const rests = stack(seat, held + won)
        const across = Math.max(1, (rests.at(-1)?.col ?? 0) + 1)
        stackForm[seat] = (now) => {
          const since = (now - release) / RESTACK
          if (since >= 1) return rests
          const from = [...had(now), ...raked(now)]
          const sources = places(from, pair(from, rests, 0).back)
          return rests.map((disc, j) => {
            const source = sources[j]
            if (source === undefined) return disc
            const late = 0.55 * ((0.6 * disc.col) / across + (0.4 * disc.up) / 20)
            const far = Math.hypot(source.x - disc.x, source.z - disc.z)
            return between(
              source,
              disc,
              smooth((since - late) / (1 - late)),
              Math.min(0.035, far * 0.4),
              0,
              disc,
            )
          })
        }
      }
    }
  }
  return [
    ...stackForm.flatMap((form) => form(t)),
    ...betForm.flatMap((form) => form(t)),
    ...potForm(t),
    ...going,
  ]
}
