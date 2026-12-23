/**
 * Somebody has left a record on at the bar: a double bass, brushes and a vibraphone, very late.
 *
 * Nothing is recorded and nothing is borrowed. The changes go round every eight bars, and what is
 * played over them is worked out from the number of the bar, so the same evening is never the same
 * twice and a test can still ask what bar 40 holds. It knows nothing about the cards.
 */

import { riverMusic } from '@/lib/river-music'
import { ahead, MUSIC_RATE, room } from './acoustics'

export type Player = 'bass' | 'vibes' | 'brush' | 'ride'
export interface Note {
  /** In beats from the top of the bar. */
  at: number
  who: Player
  /** As a key on a piano, 60 the middle C; 0 for a drum. */
  key: number
  loud: number
  /** In beats. */
  long: number
}

export const BEATS = 4
/** Slow enough to smoke to. */
export const TEMPO = 63
/** The off beats lie back this far: two thirds of the way, and a hair more. */
const SWING = 0.67

/** Eight bars in D minor, each with its bass note and four notes to choose from above it. */
const CHANGES: readonly { root: number; fifth: number; above: readonly number[] }[] = [
  { root: 38, fifth: 45, above: [61, 65, 69, 76] },
  { root: 38, fifth: 45, above: [59, 65, 69, 76] },
  { root: 43, fifth: 38, above: [58, 65, 69, 74] },
  { root: 45, fifth: 40, above: [61, 67, 70, 77] },
  { root: 46, fifth: 41, above: [62, 65, 69, 72] },
  { root: 40, fifth: 46, above: [58, 62, 67, 74] },
  { root: 45, fifth: 40, above: [61, 65, 67, 73] },
  { root: 38, fifth: 45, above: [59, 64, 69, 77] },
]

const chance = (bar: number, n: number) => {
  const x = Math.sin(bar * 127.1 + n * 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** What the three of them play in one bar, in the order they play it. */
export function barOf(bar: number): Note[] {
  const now = CHANGES[bar % CHANGES.length] as (typeof CHANGES)[number]
  const next = CHANGES[(bar + 1) % CHANGES.length] as (typeof CHANGES)[number]
  const notes: Note[] = []
  const play = (at: number, who: Player, key: number, loud: number, long: number) =>
    notes.push({ at, who, key, loud, long })
  // The bass walks to the next bar's note, and gets there from a semitone off it.
  const lead = next.root + (chance(bar, 1) < 0.5 ? 1 : -1)
  play(0, 'bass', now.root, 1, 1.8)
  if (chance(bar, 2) < 0.7) play(2, 'bass', now.fifth, 0.82, 0.95)
  else play(1 + SWING, 'bass', now.fifth, 0.7, 1.2)
  play(3, 'bass', lead, 0.74, 0.9)
  // Brushes: round and round, with a pat on two and four.
  for (const beat of [0, 1, 2, 3]) {
    play(beat, 'brush', 0, beat % 2 === 1 ? 1 : 0.5, 0.9)
    if (beat % 2 === 1) play(beat + SWING, 'ride', 0, 0.45, 0.4)
    else play(beat, 'ride', 0, 0.7, 0.5)
  }
  // The vibraphone puts the chord down late, and one bar in three says something after it.
  const where = chance(bar, 3) < 0.6 ? SWING : 1
  for (const [i, key] of now.above.entries())
    play(where + i * 0.018, 'vibes', key, 0.62 - i * 0.05, 3)
  if (bar % 8 !== 7 && chance(bar, 4) < 0.36) {
    const line = [...now.above].reverse()
    let at = 2 + (chance(bar, 5) < 0.5 ? 0 : SWING)
    for (let i = 0; i < 3 && at < BEATS; i++) {
      const key = (line[(i + Math.floor(chance(bar, 6) * 4)) % 4] ?? 69) + (i === 1 ? 0 : 12)
      play(at, 'vibes', key, 0.5 - i * 0.08, 1.6)
      at += chance(bar, 7 + i) < 0.5 ? SWING : 1
    }
  }
  return notes.filter((note) => note.at < BEATS).sort((a, b) => a.at - b.at)
}

const pitch = (key: number) => 440 * 2 ** ((key - 69) / 12)

/** Puts one bar on the context's clock, through whatever `out` is. */
export function playBar(
  context: BaseAudioContext,
  out: AudioNode,
  hiss: AudioBuffer,
  bar: number,
  from: number,
): void {
  const beat = 60 / TEMPO
  for (const { at, who, key, loud, long } of barOf(bar)) {
    // Nobody is a machine: a few milliseconds either way.
    const when = from + at * beat + 0.012 * (chance(bar, 20 + at * 7 + key) - 0.5) + 0.01
    const shape = context.createGain()
    shape.gain.setValueAtTime(0, when)
    if (who === 'bass') {
      const lasts = long * beat
      const [body, edge] = [context.createOscillator(), context.createOscillator()]
      const tone = context.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.setValueAtTime(900, when)
      tone.frequency.exponentialRampToValueAtTime(210, when + 0.22)
      body.type = 'triangle'
      edge.type = 'sawtooth'
      const some = context.createGain()
      some.gain.value = 0.16
      for (const string of [body, edge]) {
        // The finger pulls it a shade sharp, and it falls into tune.
        string.frequency.setValueAtTime(pitch(key) * 1.012, when)
        string.frequency.exponentialRampToValueAtTime(pitch(key), when + 0.05)
        string.start(when)
        string.stop(when + lasts + 0.1)
      }
      body.connect(tone)
      edge.connect(some).connect(tone)
      shape.gain.linearRampToValueAtTime(0.16 * loud, when + 0.012)
      shape.gain.exponentialRampToValueAtTime(0.05 * loud, when + lasts * 0.6)
      shape.gain.exponentialRampToValueAtTime(0.0008, when + lasts)
      tone.connect(shape).connect(out)
    } else if (who === 'vibes') {
      const lasts = long * beat
      for (const [partial, share, falls] of [
        [1, 1, 1],
        [3.98, 0.2, 0.35],
        [9.6, 0.05, 0.08],
      ] as const) {
        const bar_ = context.createOscillator()
        const part = context.createGain()
        bar_.frequency.value = pitch(key) * partial
        part.gain.setValueAtTime(share, when)
        part.gain.exponentialRampToValueAtTime(0.001, when + Math.max(0.06, lasts * falls))
        bar_.connect(part).connect(shape)
        bar_.start(when)
        bar_.stop(when + lasts + 0.05)
      }
      shape.gain.linearRampToValueAtTime(0.27 * loud, when + 0.005)
      shape.gain.exponentialRampToValueAtTime(0.0006, when + lasts)
      shape.connect(out)
    } else {
      const source = context.createBufferSource()
      source.buffer = hiss
      const band = context.createBiquadFilter()
      const lasts = who === 'brush' ? long * beat * 0.9 : 0.34
      band.type = who === 'brush' ? 'bandpass' : 'highpass'
      band.frequency.value = who === 'brush' ? 2700 : 7200
      band.Q.value = 0.6
      if (who === 'brush') {
        shape.gain.linearRampToValueAtTime(0.05 * loud, when + (loud === 1 ? 0.006 : lasts * 0.5))
        shape.gain.linearRampToValueAtTime(0.0001, when + lasts)
      } else {
        shape.gain.linearRampToValueAtTime(0.03 * loud, when + 0.002)
        shape.gain.exponentialRampToValueAtTime(0.0003, when + lasts)
      }
      source.connect(band).connect(shape).connect(out)
      source.start(when, chance(bar, at + 40) * 1.2)
      source.stop(when + lasts + 0.02)
    }
  }
}

const KEY = 'river-band'
let on: boolean | null = null
const listeners = new Set<() => void>()
/**
 * Whether there is music in here: the track if there is one, and this trio if there is not. Until
 * somebody says otherwise in the carriage, it is as they left the music on the menu.
 */
export function bandOn(): boolean {
  if (on !== null) return on
  try {
    const said = window.localStorage.getItem(KEY)
    if (said === null) return !riverMusic.isMuted()
    on = said !== 'off'
  } catch {
    on = true
  }
  return on
}
export function setBand(next: boolean): void {
  on = next
  try {
    window.localStorage.setItem(KEY, next ? 'on' : 'off')
  } catch {
    // For this visit only.
  }
  for (const listener of listeners) listener()
}
export const onBand = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/**
 * Starts the record, and keeps it a bar ahead of itself. `level` is asked as it goes, so that the
 * music can stand back when a pot has gone quiet. Returns a function to stop it.
 */
export function startBand(
  context: AudioContext,
  out: AudioNode,
  quiet: () => boolean,
  level: () => number,
): () => void {
  const volume = context.createGain()
  volume.gain.value = 0
  // The arm is a little out of true.
  const [shake, wow] = [context.createGain(), context.createOscillator()]
  shake.gain.value = 0.9
  wow.frequency.value = 5.1
  const depth = context.createGain()
  depth.gain.value = 0.07
  wow.connect(depth).connect(shake.gain)
  wow.start()
  shake.connect(volume)
  volume.connect(room(context, out).far)

  const hiss = context.createBuffer(1, MUSIC_RATE * 2, MUSIC_RATE)
  const data = hiss.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

  const lasts = (BEATS * 60) / TEMPO
  let bar = 8 * Math.floor(Math.random() * 40)
  let next = context.currentTime + 1.2
  // The bar after this one, made while this one is playing.
  let [made, making]: [AudioBuffer | null, boolean] = [null, false]
  const make = async () => {
    making = true
    try {
      made = await ahead(lasts + 3.4, (away) => {
        // An old set at the far end of the room: no bottom to speak of, and no top either.
        const [floor, roof] = [away.createBiquadFilter(), away.createBiquadFilter()]
        floor.type = 'highpass'
        floor.frequency.value = 90
        roof.type = 'lowpass'
        roof.frequency.value = 5200
        floor.connect(roof).connect(away.destination)
        playBar(away, floor, hiss, bar, 0)
      })
      making = false
    } catch {
      // A browser that cannot has no trio; it is not asked again.
    }
  }
  const timer = setInterval(() => {
    const now = context.currentTime
    const wanted = quiet() || !bandOn() ? 0 : level()
    volume.gain.setTargetAtTime(wanted, now, 0.7)
    if (next < now + 0.05) next = now + 0.3
    if (wanted === 0) return
    if (made === null) {
      if (!making) void make()
      return
    }
    if (next > now + 1) return
    const source = context.createBufferSource()
    source.buffer = made
    source.connect(shake)
    source.start(next)
    made = null
    bar += 1
    next += lasts
  }, 250)
  return () => {
    clearInterval(timer)
    volume.gain.cancelScheduledValues(context.currentTime)
    volume.gain.setTargetAtTime(0, context.currentTime, 0.4)
    setTimeout(() => {
      wow.stop()
      volume.disconnect()
    }, 2500)
  }
}
