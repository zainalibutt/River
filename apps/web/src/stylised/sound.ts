/**
 * What the carriage sounds like.
 *
 * Two layers. The table: every card and chip makes its sound at the moment it is drawn landing,
 * worked out from the same public acts that move it, so a sound can never say more than the
 * felt shows. The train: a rail rhythm, a low rumble and the wheels rolling, made in the browser
 * rather than fetched, and played through the game's own sound so its mute silences them too.
 * The people in it are in ambience.ts.
 */

import type { SoundEffect } from '@/lib/table-sound'
import { STYLISED_CAST } from './cast'
import { PACK } from './dealer-work'
import { BURNED, FLIGHT, pitchedAt, STREET, shufflesIn, streetOf } from './dealing'
import { CHANGE, HOP, run, SQUARE, SWEEP } from './heaps'
import { attitudeAt, LIFTED, type Manner, settlesAt } from './motion'
import { haltAt, passingAt, travelled } from './outside'
import { type Act, contact, DEALER, fromSeat, HERO, POT, SEATS, standsFor, tempo } from './stage'
import type { Voice } from './voices'

export interface Hit {
  at: number
  /** A recording the rest of the game uses too, or a voice made here for as long as it is needed. */
  effect: SoundEffect | `made:${Voice}`
  volume: number
  pan: number
  length: number
}

/** A number from 0 to 1 that is always the same for the same chip. */
const luck = (a: number, b = 0) => {
  const s = Math.sin(a * 91.3 + b * 217.9 + 2.1) * 24634.63
  return s - Math.floor(s)
}

// What the chips do, as heaps.ts moves them: shares of a push, or seconds.
/** How far into a push, at the hand's own pace, the felt has stopped the last of the chips. */
const STOPS = (() => {
  let x = 1
  while (x < 2 && run(x) < 1) x += 0.002
  return x
})()
/** How much of a push it takes for them all to be off the stack. */
const OFF = 0.36
const RESTACK = 0.62
/** An eased move is all but over at this much of it: that is when a chip is heard to be down. */
const DOWN = 0.9
const down = (late: number, ends: number) => late + DOWN * (ends - late)

/** Where along the rail something at a place on the felt is heard, -1 to 1. */
const heardAt = (x: number) => x * 0.5
const seatPan = (seat: number, out = 0.7) =>
  seat === HERO ? 0 : heardAt(fromSeat(seat, 0, 0, out)[0])

/** How near the shuffling is: a little under the talk behind it. */
const CLOSE = 1.8

/** Every sound a hand makes, in time order. Pure: the same acts give the same score. */
export function score(hand: readonly Act[]): Hit[] {
  const hits: Hit[] = []
  let pan = 0
  const add = (at: number, effect: Hit['effect'], volume = 1, length = 0) =>
    hits.push({ at, effect, volume, pan, length })
  // What has been put in so far, for how many chips there are to hear. All of it is on the felt.
  const bets = new Map<number, number>()
  let pot = 0
  let least = Number.POSITIVE_INFINITY
  /** How many are heard: more for more, but never each of a hundred. */
  const many = (amount: number) =>
    Math.max(3, Math.min(14, Math.round(4 + 2.2 * Math.log2(Math.max(1, amount / least)))))
  /**
   * One of `n` chips coming down. The more there are, the less there is of each, so that a heap of
   * them is longer and thicker than a few, and hardly louder.
   */
  const chip = (at: number, n: number, i: number, weight: number, where = pan) =>
    hits.push({
      at,
      effect: 'made:chip',
      volume: (weight * (0.55 + 0.75 * luck(at, i))) / Math.sqrt(n),
      pan: where,
      length: 0,
    })
  /** Chips pushed in: off the front of the stack, over the felt, and stopped by it a row at a time. */
  const push = (from: number, to: number, amount: number, weight: number, wall: boolean) => {
    const n = many(amount)
    const over = to - from
    add(from, 'made:click', 0.3 * weight)
    add(from + 0.02, 'made:slide', 0.3 * weight, over * STOPS)
    const off = Math.ceil(n * 0.4)
    for (let i = 0; i < off; i++)
      chip(from + over * OFF * down((0.3 * i) / off, 1), off, i, 0.14 * weight)
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 4)
      const own = 1 + row * (wall ? 0.075 : 0.05) + (luck(from, i) - 0.5) * 0.05
      chip(from + (over * STOPS) / own, n, i, 0.32 * weight)
    }
    // One on the front of it is left ringing round its edge.
    const last = luck(from, 40)
    add(to + 0.03 + 0.05 * last, 'made:spin', 0.13 * weight, 0.42 + 0.2 * last)
  }
  for (const act of hand) {
    // Each heard from where it happens; the viewer's own things are in front of them.
    pan = 'seat' in act && act.seat !== HERO ? fromSeat(act.seat, 0, 0, 0.7)[0] * 0.5 : 0
    switch (act.kind) {
      case 'deal': {
        // Two rounds off the top, one card a beat, and a beat's rest for an empty chair, as they are drawn.
        for (const place of act.places ?? [...SEATS.map((seat) => seat.index), HERO])
          for (const round of [0, 1]) {
            const leaves = act.at + pitchedAt(place, round)
            pan = place === HERO ? 0 : fromSeat(place, 0, 0, 0.7)[0] * 0.5
            add(leaves + 0.02, 'made:flick', 0.2)
            add(leaves + 0.06, 'made:glide', 0.17, FLIGHT * 0.8)
            // Down short, and the rest of the way on the felt.
            add(leaves + FLIGHT * 0.72, 'made:land', place === HERO ? 0.27 : 0.22)
          }
        break
      }
      case 'board':
        {
          const s = STREET[streetOf(act.from)]
          // One off the top and out of the way first, put down as softly as any that is dealt.
          add(act.at + BURNED.takes, 'made:glide', 0.15, BURNED.laid - BURNED.takes)
          add(act.at + BURNED.laid, 'made:land', 0.17)
          for (let i = 0; i < act.count; i++) {
            add(act.at + s.lay + i * s.each - 0.03, 'made:flick', 0.18)
            add(act.at + s.lay + i * s.each, 'made:land', 0.17)
          }
          add(act.at + s.turn, 'made:turn', 0.34, Math.max(0.12, s.turned - s.turn))
          add(act.at + s.turned - 0.01, 'made:snap', 0.17)
          add(act.at + s.turned, 'made:thump', 0.26)
          add(act.at + s.out, 'made:glide', 0.26, s.glide + s.fan * (act.count - 1))
          for (let i = 0; i < act.count; i++)
            add(act.at + s.out + i * s.fan + s.glide * 0.8, 'made:land', 0.19)
        }
        break
      case 'check': {
        // Two raps, each as the knuckles come down.
        const quick = act.seat === HERO ? 1 : tempo(act.seat)
        for (const [rap, loud] of [
          [0.4, 1],
          [0.66, 0.8],
        ] as const)
          add(act.at + rap / quick, 'made:knock', loud * (act.seat === HERO ? 0.6 : 0.42))
        break
      }
      case 'fold':
        add(contact(act).release - 0.05, 'made:whisk', 0.2, 0.18)
        // Two of them, slowed by the felt, the second home a little before the first.
        add(contact(act).release, 'made:glide', 0.28, 0.52)
        add(contact(act).release + 0.46, 'made:land', 0.17)
        add(contact(act).release + 0.54, 'made:thump', 0.19)
        break
      case 'bet':
      case 'allin': {
        const { grip, release } = contact(act)
        const wall = act.kind === 'allin'
        const big = act.kind === 'bet' && act.big === true
        least = Math.min(least, Math.max(1, act.amount))
        push(grip, release, act.amount, wall ? 1.4 : big ? 1.25 : 1, wall)
        bets.set(act.seat, (bets.get(act.seat) ?? 0) + act.amount)
        if (wall) {
          add(grip + 0.05, 'chip_push', 0.45)
          add(release + 0.06, 'chip_stack', 0.45)
        } else add(release, 'chip_bet', big ? 0.52 : 0.4)
        break
      }
      case 'reveal':
        add(contact(act).grip, 'made:whisk', 0.2, 0.22)
        add(contact(act).release - 0.14, 'made:turn', 0.32, 0.22)
        add(contact(act).release + 0.07, 'made:snap', 0.15)
        add(contact(act).release + 0.08, 'made:thump', 0.3)
        break
      case 'gather': {
        // Every bet comes from its own side of the table: its columns go over, run in, and pile up.
        const from = [...bets].filter(([, amount]) => amount > 0)
        const thrown = from.reduce((total, [, amount]) => total + amount, 0)
        bets.clear()
        if (thrown === 0) break
        pot += thrown
        const n = Math.max(from.length * 2, many(thrown))
        const middle = heardAt(POT[0])
        pan = middle
        add(act.at + 0.03, 'made:slide', 0.24, SWEEP * 0.95)
        for (let i = 0; i < n; i++) {
          const side = seatPan(from[i % from.length]?.[0] ?? HERO)
          const late = (0.34 * i) / n
          chip(act.at + SWEEP * (late + 0.3 * (0.98 - late)), n, i, 0.16, side)
          chip(act.at + SWEEP * down(late, 0.98), n, i + 20, 0.26, middle + 0.15 * (side - middle))
        }
        // Changed up a few at a time, each heard as it is put down, and then squared.
        for (let i = 0; i < 3; i++)
          chip(act.at + SWEEP + (CHANGE * (i + 0.5)) / 3 + HOP * 0.9, 3, i + 40, 0.09, middle)
        chip(act.at + SWEEP + SQUARE - 0.04, 3, 43, 0.07, middle)
        add(act.at + 0.5, 'chip_push', 0.24)
        break
      }
      case 'win': {
        const { grip, release } = contact(act)
        const won = act.amount ?? pot
        pot = Math.max(0, pot - won)
        if (act.big) add(act.at + 0.1, 'showdown_hush', 0.8)
        const n = Math.max(6, many(won))
        const weight = act.big ? 1.2 : 0.95
        const over = release - grip
        const [middle, side] = [heardAt(POT[0]), pan]
        add(grip, 'made:click', 0.3 * weight)
        add(grip + 0.02, 'made:slide', 0.3 * weight, over)
        for (let i = 0; i < n; i++) {
          // The nearest first, over the felt to them, and then up into stacks again.
          const late = (0.38 * i) / n
          chip(grip + over * (late + 0.27 * (0.99 - late)), n, i, 0.16 * weight, middle)
          chip(grip + over * down(late, 0.99), n, i + 20, 0.28 * weight, side)
          chip(release + RESTACK * down((0.55 * i) / n, 1), n, i + 40, 0.24 * weight, side)
        }
        add(grip, 'pot_push', act.big ? 0.6 : 0.45)
        add(release + 0.1, 'chip_stack', 0.5)
        if (act.seat === HERO) add(release + 0.1, 'win_chime', 0.9)
        break
      }
      case 'look':
        add(act.at + LIFTED.from, 'made:whisk', 0.12, 0.18)
        break
      case 'mood':
        // Only the sound of paper being lifted: everybody at the table sees it done.
        if (act.gesture === 'peek' && act.seat !== HERO)
          add(act.at + 0.6 / tempo(act.seat), 'made:whisk', 0.09, 0.18)
        break
      default:
        break
    }
  }
  // Between hands he shuffles, in front of himself, and stops the moment he is wanted for something else.
  pan = heardAt(DEALER.x)
  for (const { at, until, heard } of shufflesIn(hand)) {
    const { riffle, bridge, squares, strips, cuts, down: back } = heard
    const his = (after: number, effect: Hit['effect'], volume: number, length = 0) => {
      const left = until - (at + after)
      if (left > 0) add(at + after, effect, volume * CLOSE, Math.min(length, left))
    }
    // Every card of the pack, one on another, a shade quicker towards the end of it.
    for (let i = 0; i < PACK; i++) {
      const k = i / PACK
      const own = 0.7 + 0.6 * luck(at, i)
      const purr = 0.6 + 0.4 * Math.sin(Math.PI * k)
      his(
        riffle[0] + (riffle[1] - riffle[0]) * (k + 0.22 * k * (1 - k)),
        'made:edge',
        0.13 * own * purr,
      )
      his(bridge[0] + (bridge[1] - bridge[0]) * k, 'made:edge', 0.035 * own * (1 - 0.6 * k))
    }
    his(bridge[0], 'made:fall', 0.17, bridge[1] - bridge[0])
    for (const [i, tap] of squares.entries()) {
      his(tap, 'made:land', 0.085 - 0.012 * i)
      his(tap + 0.004, 'made:edge', 0.06)
    }
    for (const slide of [...strips, ...cuts]) {
      his(slide - 0.1, 'made:glide', 0.12, 0.13)
      his(slide, 'made:land', 0.07)
    }
    his(back, 'made:land', 0.11)
  }
  // A chair going back as somebody gets up, and taking them again.
  for (const seat of new Set(hand.flatMap((act) => (act.kind === 'allin' ? [act.seat] : []))))
    for (const { up, down } of standsFor(seat, hand)) {
      pan = seat === HERO ? 0 : fromSeat(seat, 0, 0, 0)[0] * 0.5
      add(up + 0.1, 'made:scrape', 0.4, 0.75)
      if (Number.isFinite(down)) add(down + 0.4, 'made:scrape', 0.3, 0.6)
    }
  return hits.sort((a, b) => a.at - b.at)
}

/** A pot worth this many of the smallest bets has the room's attention. */
const RICH = 50
/**
 * How far the rest of the carriage has gone quiet to watch, 0 to 1: all the way once somebody is all in,
 * part of it for a pot that has grown large, and back to talking when it has been won. It follows from
 * what has been put in by then, and from no card.
 */
export function hushAt(hand: readonly Act[], t: number): number {
  const ease = (from: number, over: number) => {
    const k = Math.min(1, Math.max(0, (t - from) / over))
    return k * k * (3 - 2 * k)
  }
  let [least, pot, large, wall] = [Number.POSITIVE_INFINITY, 0, 0, 0]
  for (const act of hand) {
    if (act.at > t) continue
    if (act.kind === 'bet' || act.kind === 'allin') {
      least = Math.min(least, Math.max(1, act.amount))
      pot += act.amount
      if (pot >= RICH * least && large === 0) large = act.at
      if (act.kind === 'allin' && wall === 0) wall = act.at
    } else if (act.kind === 'win') {
      const was = Math.max(
        large > 0 ? 0.5 * (1 - ease(act.at, 3)) : 0,
        wall > 0 ? 1 - ease(act.at, 3) : 0,
      )
      if (t - act.at < 3) return was
      ;[pot, large, wall] = [0, 0, 0]
    }
  }
  return Math.max(large > 0 ? 0.5 * ease(large, 1.5) : 0, wall > 0 ? ease(wall, 1.2) : 0)
}

/** The hits that fall in (from, to]; a long jump (a tab come back, a seek) plays none of them. */
export function due(hits: readonly Hit[], from: number, to: number): Hit[] {
  if (to - from > 0.5 || to <= from) return []
  return hits.filter((hit) => hit.at > from && hit.at <= to)
}

/** Ways of sitting that ask something of the chair. */
const WEIGHTY = new Set(['forward', 'lounge', 'propped', 'back'])
const spans = new Map<number, number>()
/** How long this one stays as they are, on the whole. */
function spanOf(manner: Manner): number {
  let span = spans.get(manner.seed)
  if (span === undefined) {
    span = Math.max(1, (settlesAt(manner, 64) - settlesAt(manner, 0)) / 64)
    spans.set(manner.seed, span)
  }
  return span
}

/**
 * Players moving in their chairs in (from, to]: cloth, and now and then the chair. They go on doing it
 * whatever the hand is, so it is asked for a moment at a time; and nobody does it while they act.
 */
export function stirs(hand: readonly Act[], from: number, to: number): Hit[] {
  if (to - from > 0.5 || to <= from) return []
  const hits: Hit[] = []
  for (const { index, id } of SEATS) {
    const { manner } = STYLISED_CAST[id]
    const near = Math.round(to / spanOf(manner))
    for (let n = Math.max(0, near - 2); n <= near + 2; n++) {
      // The weight goes first, and is heard once it is going.
      const at = settlesAt(manner, n) + 0.35
      if (at <= from || at > to) continue
      const [was, will] = [attitudeAt(manner, n - 1), attitudeAt(manner, n)]
      if (was === undefined && will === undefined) continue
      const busy = hand.some(
        (act) => 'seat' in act && act.seat === index && at >= act.at && at < act.at + 3.5,
      )
      if (busy || standsFor(index, hand).some(({ up, down }) => at > up - 1 && at < down + 3))
        continue
      const pan = seatPan(index, 0)
      const seed = luck(manner.seed, n)
      hits.push({
        at,
        effect: 'made:cloth',
        volume: 0.035 + 0.02 * seed,
        pan,
        length: 0.7 + 0.4 * seed,
      })
      if ((WEIGHTY.has(will ?? '') || WEIGHTY.has(was ?? '')) && luck(manner.seed + 5, n) < 0.45)
        hits.push({ at, effect: 'made:creak', volume: 0.03, pan, length: 0.55 + 0.3 * seed })
    }
  }
  return hits
}

/** What the line outside does to the train's own note. */
export interface Line {
  /** Its speed, 1 at full. */
  pace: number
  /** How much there is beside it to throw the sound back, 0 to 1. */
  beside: number
}
const OPEN: Line = { pace: 1, beside: 0 }

/** The line at a moment: slower past a halt, with a platform there to throw the wheels' noise back. */
export function lineAt(t: number): Line {
  const { past, station } = haltAt(t)
  const k = Math.min(1, Math.max(0, (Math.abs(past) - 26) / 34))
  const by = 1 - k * k * (3 - 2 * k)
  return {
    pace: (travelled(t + 0.25) - travelled(t - 0.25)) * 2,
    beside: by * (station ? 0.8 + 0.2 * passingAt(t).bright : 0.35),
  }
}

/** Wheels over a rail joint: two pairs of knocks, the bogie at each end of the carriage. */
export const JOINT_EVERY = 1.62
const KNOCKS = [0, 0.11, 0.86, 0.97]

/**
 * Noise that goes round without a seam: the end of it is already the beginning. `dark` is how much of
 * each moment is left over from the last, 0 for hiss and nearly 1 for a rumble.
 */
function loop(context: BaseAudioContext, seconds: number, dark: number): AudioBuffer {
  const { sampleRate } = context
  const n = Math.floor(sampleRate * seconds)
  const join = Math.floor(sampleRate * 0.4)
  const buffer = context.createBuffer(1, n, sampleRate)
  const data = buffer.getChannelData(0)
  // Level with each other however dark they are.
  const level = 0.3 * Math.sqrt((1 + dark) / (1 - dark))
  let x = 0
  let grit = Math.floor(Math.random() * 1e9) | 1
  for (let i = 0; i < n + join; i++) {
    grit = (Math.imul(grit, 1664525) + 1013904223) | 0
    x = dark * x + ((1 - dark) * grit) / 2147483648
    if (i < n) data[i] = x * level
    else {
      const k = (i - n) / join
      const [out, back] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)]
      data[i - n] = x * level * out + (data[i - n] ?? 0) * back
    }
  }
  return buffer
}

/** How loud each part of the train is, on the way to the master. */
const RUMBLE = 0.085
const ROLL = 0.105
const AIR = 0.02
const JOINT = 0.25

/**
 * The train's own sound, built on a context the game already unlocked.
 * Returns a function to stop it.
 */
export function startTrain(
  context: AudioContext,
  out: AudioNode,
  level = 1,
  quiet: () => boolean = () => false,
  line: () => Line = () => OPEN,
  /** How much of it there is, for whoever has something better to listen to. */
  share: () => number = () => 1,
): () => void {
  const bus = context.createGain()
  bus.gain.value = 0
  bus.connect(out)

  // Three lengths that never come round together, and none of them keeps to its own speed for long.
  const deep = loop(context, 9.7, 0.995)
  const soft = loop(context, 7.3, 0.9)
  const layer = (buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number) => {
    const node = context.createBufferSource()
    node.buffer = buffer
    node.loop = true
    const band = context.createBiquadFilter()
    band.type = type
    band.frequency.value = hz
    band.Q.value = q
    // Its pitch only drifts: once for every few milliseconds is plenty, and far less work.
    band.frequency.automationRate = 'k-rate'
    const loud = context.createGain()
    loud.gain.value = 0
    node.connect(band).connect(loud).connect(bus)
    node.start(0, Math.random() * 7)
    return { node, band, loud }
  }
  // The floor and the bogies; the wheels rolling, which is what carries; the air past the windows; and
  // what comes back off a platform as it goes by, the same noise from nearer and higher up.
  const rumble = layer(deep, 'lowpass', 130, 0.7)
  const roll = layer(soft, 'bandpass', 430, 0.5)
  const past = layer(soft, 'bandpass', 1500, 0.4)
  const beside = layer(soft, 'bandpass', 420, 1)
  past.node.playbackRate.value = 1.31
  beside.node.playbackRate.value = 1.17

  // The track is never quite the same under them: it swells and settles a little, at its own pace.
  let [heave, heaves] = [1, 0]
  /** The whole of it lower and slower as the train eases off, over a second or so and never at once. */
  const follow = ({ pace, beside: by }: Line) => {
    const now = context.currentTime
    bus.gain.setTargetAtTime(quiet() ? 0 : level * share(), now, 0.8)
    if (now > heaves) {
      heave = 0.74 + 0.52 * Math.random()
      heaves = now + 2 + 4 * Math.random()
    }
    rumble.node.playbackRate.setTargetAtTime((0.76 + 0.24 * pace) * (0.97 + 0.04 * heave), now, 0.9)
    roll.node.playbackRate.setTargetAtTime((0.72 + 0.28 * pace) * (0.96 + 0.05 * heave), now, 0.9)
    rumble.band.frequency.setTargetAtTime(130 * (0.66 + 0.34 * pace), now, 0.7)
    roll.band.frequency.setTargetAtTime(430 * (0.62 + 0.38 * pace) * (0.9 + 0.1 * heave), now, 1.2)
    rumble.loud.gain.setTargetAtTime(
      RUMBLE * (0.72 + 0.28 * pace) * (0.75 + 0.25 * heave),
      now,
      1.4,
    )
    roll.loud.gain.setTargetAtTime(ROLL * (0.45 + 0.55 * pace) * heave, now, 1.4)
    past.loud.gain.setTargetAtTime(AIR * pace * (0.6 + 0.4 * heave), now, 1.8)
    beside.loud.gain.setTargetAtTime(0.3 * by, now, 0.5)
  }

  // The joints, scheduled a little ahead so the timing never depends on the frame rate: the weight of
  // the wheel going down, the rail's own knock, and a tick off the top of it.
  const knock = (at: number, strength: number) => {
    const env = context.createGain()
    env.gain.value = JOINT * strength
    env.connect(bus)
    const weight = context.createOscillator()
    weight.frequency.setValueAtTime(92 + 8 * Math.random(), at)
    weight.frequency.exponentialRampToValueAtTime(54, at + 0.13)
    const down = context.createGain()
    down.gain.setValueAtTime(0, at)
    down.gain.linearRampToValueAtTime(0.26, at + 0.007)
    down.gain.exponentialRampToValueAtTime(0.001, at + 0.17)
    weight.connect(down).connect(env)
    weight.start(at)
    weight.stop(at + 0.2)
    for (const [hz, q, loud, fall] of [
      [250 + 50 * Math.random(), 1.6, 1.05, 0.11],
      [1050 + 260 * Math.random(), 1.2, 0.3, 0.03],
    ] as const) {
      const hit = context.createBufferSource()
      hit.buffer = soft
      const band = context.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = hz
      band.Q.value = q
      const shape = context.createGain()
      shape.gain.setValueAtTime(0, at)
      shape.gain.linearRampToValueAtTime(loud, at + 0.004)
      shape.gain.exponentialRampToValueAtTime(0.001, at + fall)
      hit.connect(band).connect(shape).connect(env)
      hit.start(at, Math.random() * 7)
      hit.stop(at + fall + 0.02)
    }
    weight.onended = () => env.disconnect()
  }

  let next = context.currentTime + 0.5
  // Joints left on this stretch, and how worn they are: some miles are nearly smooth.
  let [left, worn] = [8, 0.9]
  const timer = setInterval(() => {
    const now = context.currentTime
    const ahead = now + 0.6
    const along = line()
    follow(along)
    // The rails are as far apart as ever: a slower train is longer between them.
    const slower = 1 / Math.max(0.3, along.pace)
    // A throttled or hidden tab comes back to the next joint, not a pile of missed ones.
    if (next < now) next += Math.ceil((now - next) / JOINT_EVERY) * JOINT_EVERY
    // Muted, or nobody looking: nothing new is scheduled.
    if (quiet()) return
    while (next < ahead) {
      if (--left < 0) {
        left = 6 + Math.floor(Math.random() * 16)
        worn = 0.4 + 0.65 * Math.random()
      }
      for (const [i, offset] of KNOCKS.entries())
        knock(
          next + offset * slower + 0.006 * Math.random(),
          (i % 2 === 0 ? 1 : 0.7) * worn * (0.8 + 0.4 * Math.random()),
        )
      // Over points, once in a while: the wheels cross another line and are back on their own.
      if (left === 0 && Math.random() < 0.4)
        for (let i = 0; i < 6; i++)
          knock(
            next + (1.1 + 0.075 * i + 0.02 * Math.random()) * slower,
            0.35 + 0.3 * Math.random(),
          )
      next += JOINT_EVERY * slower * (0.985 + 0.03 * Math.random())
    }
  }, 200)

  return () => {
    clearInterval(timer)
    bus.gain.cancelScheduledValues(context.currentTime)
    bus.gain.setTargetAtTime(0, context.currentTime, 0.3)
    setTimeout(() => {
      for (const { node } of [rumble, roll, past, beside]) node.stop()
      bus.disconnect()
    }, 1500)
  }
}
