/**
 * What the carriage sounds like.
 *
 * Two layers. The table: every card and chip makes its sound at the moment it is drawn landing,
 * worked out from the same public acts that move it, so a sound can never say more than the
 * felt shows. The train: a rail rhythm, a low rumble and the odd creak of the panelling, made
 * in the browser rather than fetched, and played through the game's own sound so its mute
 * silences them too.
 */

import type { SoundEffect } from '@/lib/table-sound'
import { STYLISED_CAST } from './cast'
import { FLIGHT, pitchedAt, STREET, streetOf } from './dealing'
import { CHANGE, HOP, run, SQUARE, SWEEP } from './heaps'
import { attitudeAt, LIFTED, type Manner, settlesAt } from './motion'
import { haltAt, passingAt, travelled } from './outside'
import { type Act, contact, fromSeat, HERO, POT, SEATS, standsFor, tempo } from './stage'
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
            add(leaves + 0.02, 'made:flick', 0.26)
            add(leaves + 0.04, 'card_deal', 0.34)
            add(leaves + 0.06, 'made:glide', 0.2, FLIGHT * 0.8)
            // Down short, and the rest of the way on the felt.
            add(leaves + FLIGHT * 0.72, 'made:land', 0.16)
          }
        break
      }
      case 'board':
        {
          const s = STREET[streetOf(act.from)]
          add(act.at + 0.04, 'card_slide', 0.35)
          for (let i = 0; i < act.count; i++) {
            add(act.at + s.lay + i * s.each, 'made:flick', 0.24)
            add(act.at + s.lay + i * s.each, 'card_deal', 0.4)
          }
          add(act.at + (s.turn + s.turned) / 2, 'card_flip', 0.9)
          add(act.at + s.turned - 0.01, 'made:snap', 0.24)
          add(act.at + s.turned, 'made:land', 0.32)
          add(act.at + s.out, 'card_slide', 0.6)
          for (let i = 0; i < act.count; i++)
            add(act.at + s.out + i * s.fan + s.glide * 0.8, 'made:land', 0.3)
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
        add(contact(act).release - 0.05, 'made:whisk', 0.3, 0.16)
        // Two of them, slowed by the felt, the second home a little before the first.
        add(contact(act).release, 'card_slide', 0.34)
        add(contact(act).release + 0.02, 'made:glide', 0.2, 0.5)
        add(contact(act).release + 0.46, 'made:land', 0.13)
        add(contact(act).release + 0.54, 'made:land', 0.17)
        break
      case 'bet':
      case 'allin': {
        const { grip, release } = contact(act)
        const wall = act.kind === 'allin'
        const big = act.kind === 'bet' && act.big === true
        least = Math.min(least, Math.max(1, act.amount))
        push(grip, release, act.amount, wall ? 1.25 : big ? 1 : 0.75, wall)
        bets.set(act.seat, (bets.get(act.seat) ?? 0) + act.amount)
        if (wall) {
          add(grip + 0.05, 'chip_push', 0.45)
          add(release + 0.06, 'chip_stack', 0.45)
        } else add(release, 'chip_bet', big ? 0.42 : 0.3)
        break
      }
      case 'reveal':
        add(contact(act).grip, 'made:whisk', 0.28, 0.2)
        add(contact(act).release - 0.2, 'card_flip', 0.9)
        add(contact(act).release + 0.07, 'made:snap', 0.2)
        add(contact(act).release + 0.08, 'made:land', 0.32)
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
  // A chair going back as somebody gets up, and taking them again.
  for (const seat of new Set(hand.flatMap((act) => (act.kind === 'allin' ? [act.seat] : []))))
    for (const { up, down } of standsFor(seat, hand)) {
      pan = seat === HERO ? 0 : fromSeat(seat, 0, 0, 0)[0] * 0.5
      add(up + 0.1, 'made:scrape', 0.4, 0.75)
      if (Number.isFinite(down)) add(down + 0.4, 'made:scrape', 0.3, 0.6)
    }
  return hits.sort((a, b) => a.at - b.at)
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
 * The train's own sound, built on a context the game already unlocked.
 * Returns a function to stop it.
 */
export function startTrain(
  context: AudioContext,
  out: AudioNode,
  level = 1,
  quiet: () => boolean = () => false,
  line: () => Line = () => OPEN,
): () => void {
  const bus = context.createGain()
  bus.gain.value = 0
  bus.gain.linearRampToValueAtTime(0.5 * level, context.currentTime + 3)
  bus.connect(out)

  // A second of noise, looped, is all three layers need.
  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const data = noise.getChannelData(0)
  let brown = 0
  for (let i = 0; i < data.length; i++) {
    brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02
    data[i] = brown * 3.5
  }
  const source = (rate = 1) => {
    const node = context.createBufferSource()
    node.buffer = noise
    node.loop = true
    node.playbackRate.value = rate
    return node
  }

  // The rumble: the floor, the bogies, the air past the windows.
  const rumble = source()
  const low = context.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 140
  const swell = context.createGain()
  swell.gain.value = 0.55
  const sway = context.createOscillator()
  sway.frequency.value = 0.09
  const swayDepth = context.createGain()
  swayDepth.gain.value = 0.12
  sway.connect(swayDepth).connect(swell.gain)
  rumble.connect(low).connect(swell).connect(bus)
  rumble.start()
  sway.start()

  // What comes back off a platform as it goes by: the same noise, from nearer and higher up.
  const back = source(1.2)
  const wall = context.createBiquadFilter()
  wall.type = 'bandpass'
  wall.frequency.value = 300
  wall.Q.value = 1.1
  const beside = context.createGain()
  beside.gain.value = 0
  back.connect(wall).connect(beside).connect(bus)
  back.start()
  /** The whole of it lower and slower as the train eases off, over a second or so and never at once. */
  const follow = ({ pace, beside: by }: Line) => {
    const now = context.currentTime
    rumble.playbackRate.setTargetAtTime(0.76 + 0.24 * pace, now, 0.7)
    low.frequency.setTargetAtTime(140 * (0.66 + 0.34 * pace), now, 0.7)
    beside.gain.setTargetAtTime(0.2 * by, now, 0.5)
    swell.gain.setTargetAtTime(0.42 + 0.13 * pace, now, 0.7)
  }

  // The joints, scheduled a little ahead so the timing never depends on the frame rate.
  const knock = (at: number, strength: number) => {
    const hit = source(0.7 + Math.random() * 0.15)
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 180 + Math.random() * 40
    band.Q.value = 3
    const env = context.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(0.9 * strength, at + 0.006)
    env.gain.exponentialRampToValueAtTime(0.001, at + 0.16)
    hit.connect(band).connect(env).connect(bus)
    hit.onended = () => env.disconnect()
    hit.start(at, Math.random())
    hit.stop(at + 0.2)
  }
  // Panelling working against itself: a slow, narrow, falling squeak, now and then.
  const creak = (at: number) => {
    const hit = source(1)
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 28
    const pitch = 520 + Math.random() * 380
    band.frequency.setValueAtTime(pitch, at)
    band.frequency.exponentialRampToValueAtTime(pitch * 0.82, at + 0.7)
    const env = context.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(0.5, at + 0.25)
    env.gain.linearRampToValueAtTime(0, at + 0.8)
    hit.connect(band).connect(env).connect(bus)
    hit.onended = () => env.disconnect()
    hit.start(at, Math.random())
    hit.stop(at + 0.85)
  }

  let next = context.currentTime + 0.5
  let creakAt = context.currentTime + 6 + Math.random() * 8
  const timer = setInterval(() => {
    const now = context.currentTime
    const ahead = now + 0.6
    const along = line()
    follow(along)
    // The rails are as far apart as ever: a slower train is longer between them.
    const slower = 1 / Math.max(0.3, along.pace)
    // A throttled or hidden tab comes back to the next joint, not a pile of missed ones.
    if (next < now) next += Math.ceil((now - next) / JOINT_EVERY) * JOINT_EVERY
    if (creakAt < now) creakAt = now + 9 + Math.random() * 14
    // Muted, or nobody looking: nothing new is scheduled, and the rumble alone hums on at zero.
    if (quiet()) return
    while (next < ahead) {
      for (const [i, offset] of KNOCKS.entries())
        knock(next + offset * slower, i % 2 === 0 ? 1 : 0.7)
      next += JOINT_EVERY * slower
    }
    if (creakAt < ahead) {
      creak(creakAt)
      creakAt += 9 + Math.random() * 14
    }
  }, 200)

  return () => {
    clearInterval(timer)
    bus.gain.cancelScheduledValues(context.currentTime)
    bus.gain.setTargetAtTime(0, context.currentTime, 0.3)
    setTimeout(() => {
      rumble.stop()
      sway.stop()
      back.stop()
      bus.disconnect()
    }, 1500)
  }
}
