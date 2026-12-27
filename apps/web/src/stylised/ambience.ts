/**
 * The room round the table: other people's glasses, a bottle put back, a coat, the door at the end of
 * the carriage, and the talk (murmur.ts).
 *
 * Every noise is worked out afresh from its own number when it is wanted, so no glass is ever set down
 * twice the same way and there is no recording to come round again. What happens and when is chance
 * and the clock. All it is told of the game is how hushed the room is, which follows from what
 * everybody has already seen done.
 */

import { room } from './acoustics'
import { bustle, company, dice, SPEAKERS, uttering, VOICE_RATE } from './murmur'

export type Thing = 'clink' | 'ice' | 'glass' | 'bottle' | 'coat' | 'wood' | 'door'
export interface Happening {
  at: number
  thing: Thing
  pan: number
  loud: number
  seed: number
}

/** Seconds, on average, between one of each while the room is busy, and how much a hush puts them off. */
const OFTEN: Record<Thing, { every: number; least: number; loud: number }> = {
  clink: { every: 26, least: 7, loud: 0.5 },
  ice: { every: 17, least: 5, loud: 0.42 },
  glass: { every: 14, least: 4, loud: 0.6 },
  bottle: { every: 38, least: 14, loud: 0.62 },
  coat: { every: 19, least: 6, loud: 0.3 },
  wood: { every: 23, least: 8, loud: 0.34 },
  door: { every: 95, least: 48, loud: 0.75 },
}
/** Where each is most likely to be: the bar in the middle, the tables either side, the door past it all. */
const WHERE: Record<Thing, readonly number[]> = {
  clink: [-0.6, 0.55, -0.1],
  ice: [-0.1, 0.05, -0.55, 0.6],
  glass: [-0.12, 0.08, -0.6, 0.55],
  bottle: [-0.05, 0.02],
  coat: [-0.55, 0.6, 0.35],
  wood: [-0.75, 0.75, -0.3, 0.4],
  door: [-0.35, 0.4],
}

/** The evening's small accidents, asked for a stretch at a time, in order. */
export function accidents(
  seed: number,
  from = 0,
): (until: number, busy: (t: number) => number, hush: number) => Happening[] {
  const roll = dice(seed)
  const due = (Object.keys(OFTEN) as Thing[]).map((thing) => ({
    thing,
    at: from + 1.5 + roll() * OFTEN[thing].every * 0.8,
  }))
  return (until, busy, hush) => {
    const out: Happening[] = []
    for (const next of due)
      while (next.at < until) {
        const { every, least, loud } = OFTEN[next.thing]
        const { at, thing } = next
        const alive = busy(at) * (1 - 0.6 * hush)
        // The carriage creaks and its door goes whatever the people in it are doing.
        const own = thing === 'wood' || thing === 'door'
        const places = WHERE[thing]
        const pan = (places[Math.floor(roll() * places.length)] ?? 0) + (roll() - 0.5) * 0.12
        if (own || roll() < 0.35 + 0.65 * alive)
          out.push({
            at,
            thing,
            pan,
            loud: loud * (0.6 + 0.5 * roll()) * (1 - 0.4 * hush),
            seed: roll(),
          })
        next.at = at + least + Math.min(3, -Math.log(1 - roll())) * (every - least)
      }
    return out.sort((a, b) => a.at - b.at)
  }
}

export const THING_RATE = 32000

/** One of them, as it would be heard beside it, no louder than 1. */
export function made(thing: Thing, seed: number): Float32Array<ArrayBuffer> {
  const work = making(thing, seed)
  for (;;) {
    const { done, value } = work.next()
    if (done === true) return value
  }
}

/** The same, a piece at a time. */
export function* making(
  thing: Thing,
  seed: number,
): Generator<undefined, Float32Array<ArrayBuffer>> {
  const roll = dice(seed)
  const long = { clink: 1.7, ice: 1.1, glass: 0.9, bottle: 0.7, coat: 1.5, wood: 1.3, door: 3.4 }[
    thing
  ]
  const out = new Float32Array(Math.ceil(long * THING_RATE))
  const pieces: (() => void)[] = []
  /** Something struck, ringing on its own note: up in a moment, down by 60 dB in `fall` seconds. */
  const ring = (at: number, hz: number, loud: number, fall: number, rise = 0.0015) => {
    const [from, turn] = [Math.floor(at * THING_RATE), (2 * Math.PI * hz) / THING_RATE]
    const less = Math.exp(-6.9 / (fall * THING_RATE))
    const start = roll() * 6.28
    pieces.push(() => {
      let level = loud
      for (let i = 0; from + i < out.length && level > 1e-5; i++) {
        const up = Math.min(1, i / (rise * THING_RATE))
        out[from + i] = (out[from + i] ?? 0) + Math.sin(start + i * turn) * level * up
        level *= less
      }
    })
  }
  /** Air, or cloth, or something dragged: noise between two pitches, shaped by `how` from 0 to 1. */
  const rub = (
    at: number,
    lasts: number,
    low: number,
    high: number,
    loud: number,
    how: (k: number) => number,
  ) => {
    const from = Math.floor(at * THING_RATE)
    const n = Math.floor(lasts * THING_RATE)
    const [a, b] = [low, high].map((hz) => 1 - Math.exp((-2 * Math.PI * hz) / THING_RATE)) as [
      number,
      number,
    ]
    let grit = Math.floor(roll() * 1e9) | 1
    pieces.push(() => {
      let [slow, fast, fine] = [0, 0, 0]
      for (let i = 0; i < n && from + i < out.length; i++) {
        grit = (Math.imul(grit, 1664525) + 1013904223) | 0
        fast += b * (grit / 2147483648 - fast)
        fine += b * (fast - fine)
        slow += a * (fine - slow)
        out[from + i] = (out[from + i] ?? 0) + (fine - slow) * loud * how(i / n)
      }
    })
  }
  const hump = (k: number) => Math.sin(Math.PI * Math.min(1, k)) ** 2
  const struck = (k: number) => Math.min(1, k * 40) * (1 - k) ** 3
  /** The bowl of a glass: its own few notes, the higher ones gone first. */
  const bowl = (at: number, hz: number, loud: number, fall: number) => {
    for (const [up, share, lasts] of [
      [1, 1, 1],
      [1.006, 0.6, 0.9],
      [2.31, 0.5, 0.6],
      [4.2, 0.22, 0.32],
      [6.4, 0.08, 0.16],
    ] as const)
      ring(at, hz * up, loud * share, fall * lasts)
  }

  switch (thing) {
    case 'clink': {
      // Two glasses that are not a pair, touched together, and now and then a second time.
      const [one, two] = [1500 + 700 * roll(), 1900 + 900 * roll()]
      bowl(0.01, one, 0.36, 1.1 + 0.4 * roll())
      bowl(0.012, two, 0.3, 0.9 + 0.4 * roll())
      rub(0.01, 0.012, 2500, 9000, 0.7, struck)
      if (roll() < 0.4) bowl(0.16 + 0.1 * roll(), one * 1.002, 0.16, 0.8)
      break
    }
    case 'ice': {
      const glass = 1250 + 700 * roll()
      const knocks = 3 + Math.floor(roll() * 5)
      let at = 0.01
      for (let i = 0; i < knocks; i++) {
        const hard = (1 - i / knocks) * (0.5 + 0.5 * roll())
        ring(at, 2700 + 2300 * roll(), 0.3 * hard, 0.05)
        ring(at, 4300 + 2400 * roll(), 0.18 * hard, 0.03)
        // The drink takes the ring out of the glass almost at once.
        bowl(at, glass * (1 + 0.004 * i), 0.12 * hard, 0.2)
        at += 0.05 + 0.16 * roll()
      }
      break
    }
    case 'glass':
      // Down on wood, with something in it.
      ring(0.01, 150 + 60 * roll(), 0.6, 0.12, 0.003)
      ring(0.01, 410 + 130 * roll(), 0.32, 0.07)
      rub(0.008, 0.03, 500, 3000, 1.1, struck)
      bowl(0.012, 1150 + 700 * roll(), 0.09, 0.32)
      if (roll() < 0.5) ring(0.075 + 0.03 * roll(), 380 + 80 * roll(), 0.14, 0.05)
      break
    case 'bottle': {
      const heavy = 118 + 36 * roll()
      ring(0.01, heavy, 0.75, 0.17, 0.004)
      ring(0.01, heavy * 2.7, 0.3, 0.09)
      ring(0.012, 640 + 220 * roll(), 0.16, 0.14)
      ring(0.012, 1480 + 420 * roll(), 0.07, 0.11)
      rub(0.008, 0.04, 300, 2200, 1.1, struck)
      // Its neighbour on the shelf, touched on the way.
      if (roll() < 0.55)
        for (const up of [1, 2.4])
          ring(0.13 + 0.05 * roll(), (820 + 260 * roll()) * up, 0.09 / up, 0.2)
      break
    }
    case 'coat': {
      const strokes = 2 + Math.floor(roll() * 2)
      for (let i = 0; i < strokes; i++) {
        const lasts = 0.3 + 0.35 * roll()
        rub(
          i * (0.28 + 0.12 * roll()),
          lasts,
          350,
          2300,
          0.9 - 0.2 * i,
          (k) => hump(k ** 0.8) * (0.75 + 0.25 * Math.sin(k * 31)),
        )
      }
      break
    }
    case 'wood': {
      // Panelling easing against itself: it sticks and slips, a little slower each time.
      const [hz, drop] = [260 + 330 * roll(), 0.1 + 0.12 * roll()]
      const lasts = 0.45 + 0.6 * roll()
      let gap = 0.011 + 0.008 * roll()
      for (let t = 0.02; t < lasts; t += gap) {
        const k = t / lasts
        const loud = Math.sin(Math.PI * k) ** 0.7 * (0.6 + 0.4 * roll())
        ring(t, hz * (1 - drop * k), 0.16 * loud, 0.05, 0.002)
        ring(t, hz * 2.63 * (1 - drop * k), 0.08 * loud, 0.032)
        gap *= 1.012 + 0.03 * roll()
      }
      break
    }
    case 'door': {
      // Slides, lets the noise of the next carriage in, and slides to.
      const open = 0.55 + 0.2 * roll()
      const shuts = 2.1 + 0.5 * roll()
      rub(0.02, open, 180, 900, 1.5, (k) => hump(k) * (0.8 + 0.2 * Math.sin(k * 70)))
      rub(0.2, shuts + 0.35, 70, 480, 1.1, (k) => Math.min(1, k * 5, (1 - k) * 6) * 0.8)
      rub(shuts, 0.5, 180, 900, 1.4, (k) => k ** 0.7 * (0.8 + 0.2 * Math.sin(k * 60)))
      ring(open, 92, 0.3, 0.16, 0.004)
      const home = shuts + 0.5
      ring(home, 74, 0.8, 0.24, 0.004)
      ring(home, 168, 0.36, 0.13, 0.003)
      rub(home, 0.05, 300, 1900, 1.2, struck)
      ring(home + 0.07, 1150 + 200 * roll(), 0.1, 0.05)
      break
    }
  }
  for (const piece of pieces) {
    piece()
    yield
  }
  let peak = 0
  for (const x of out) peak = Math.max(peak, Math.abs(x))
  const [level, end] = [peak > 0 ? 0.9 / peak : 0, out.length]
  const fades = THING_RATE * 0.02
  for (let i = 0; i < end; i++) out[i] = (out[i] ?? 0) * level * Math.min(1, (end - i) / fades)
  return out
}

/** How loud the people and their things are in the room, before it goes quiet. */
const TALK = 0.192
const THINGS = 0.23
/** How far ahead of itself it is worked out. */
const AHEAD = 1.6

/**
 * Starts the room. `quiet` is when nobody could hear it, `hush` how far everybody has stopped to watch,
 * and `level` how much of the room there is, for somebody still outside it. Returns a function to stop it.
 */
export function startRoom(
  context: AudioContext,
  out: AudioNode,
  quiet: () => boolean,
  hush: () => number,
  level: () => number = () => 1,
  seed = Math.random(),
): () => void {
  const volume = context.createGain()
  volume.gain.value = 0
  volume.connect(room(context, out).far)
  const people = context.createGain()
  people.gain.value = TALK
  people.connect(volume)
  const things = context.createGain()
  things.gain.value = THINGS
  things.connect(volume)
  const placed = (pan: number, into: AudioNode) => {
    const side = context.createStereoPanner()
    side.pan.value = Math.max(-0.8, Math.min(0.8, pan))
    side.connect(into)
    return side
  }
  // Each of them at their own table, with everything between here and there taken off the top.
  const mouths = SPEAKERS.map(({ near, pan }) => {
    const [far, floor] = [context.createBiquadFilter(), context.createBiquadFilter()]
    far.type = 'lowpass'
    far.frequency.value = 900 + 1100 * near
    far.Q.value = 0.4
    floor.type = 'highpass'
    floor.frequency.value = 110
    far.connect(floor).connect(placed(pan, people))
    return far
  })
  const put = (
    data: Float32Array<ArrayBuffer>,
    rate: number,
    at: number,
    loud: number,
    into: AudioNode,
    done?: () => void,
  ) => {
    const buffer = context.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    const source = context.createBufferSource()
    source.buffer = buffer
    const share = context.createGain()
    share.gain.value = loud
    source.connect(share).connect(into)
    source.onended = () => {
      share.disconnect()
      done?.()
    }
    source.start(at)
  }

  const began = context.currentTime + 0.3
  const busy = (t: number) => bustle(t, seed)
  const talk = company(seed)
  const small = accidents((seed * 7.7) % 1)
  // Worked out a little at a time, so that a busy moment is never a dropped frame.
  type Work = Generator<undefined, Float32Array<ArrayBuffer>>
  const waiting: { at: number; work: Work; play: (data: Float32Array<ArrayBuffer>) => void }[] = []
  let asked = 0
  const timer = setInterval(() => {
    const now = context.currentTime
    const t = now - began
    if (now >= asked) {
      asked = now + 0.2
      const hushed = Math.min(1, Math.max(0, hush()))
      const there = quiet() ? 0 : level() * (0.72 + 0.4 * busy(Math.max(0, t)))
      volume.gain.setTargetAtTime(there, now, 0.8)
      people.gain.setTargetAtTime(TALK * (1 - 0.6 * hushed), now, 0.6)
      things.gain.setTargetAtTime(THINGS * (1 - 0.35 * hushed), now, 0.6)
      for (const line of talk(t + AHEAD, busy, hushed)) {
        const [mouth, who] = [mouths[line.who], SPEAKERS[line.who]]
        if (mouth === undefined || who === undefined) continue
        waiting.push({
          at: line.at,
          work: uttering(line),
          play: (data) => put(data, VOICE_RATE, began + line.at, line.loud * who.near, mouth),
        })
      }
      for (const { at, thing, pan, loud, seed: own } of small(t + AHEAD, busy, hushed))
        waiting.push({
          at,
          work: making(thing, own),
          play: (data) => {
            const side = placed(pan, things)
            put(data, THING_RATE, began + at, loud, side, () => side.disconnect())
          },
        })
      waiting.sort((a, b) => a.at - b.at)
      if (quiet()) waiting.length = 0
    }
    // Whatever is already late is let go: a tab that was asleep does not catch up on the gossip.
    while (waiting[0] !== undefined && waiting[0].at < t + 0.02) waiting.shift()
    const start = performance.now()
    for (let next = waiting[0]; next !== undefined; next = waiting[0]) {
      const { done, value } = next.work.next()
      if (done === true) {
        waiting.shift()
        next.play(value)
      }
      // A couple of milliseconds at a time, unless it is wanted at once.
      if (performance.now() - start > (next.at < t + 0.3 ? 12 : 2)) break
    }
  }, 50)

  return () => {
    clearInterval(timer)
    volume.gain.cancelScheduledValues(context.currentTime)
    volume.gain.setTargetAtTime(0, context.currentTime, 0.3)
    setTimeout(() => volume.disconnect(), 1800)
  }
}
