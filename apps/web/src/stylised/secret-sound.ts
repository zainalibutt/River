/**
 * What the other train sounds like. The carriage goes quiet for it: people stop talking and the trio
 * stops playing. A whistle a long way down the line; a chord that comes up out of the dark; and then
 * the train itself plays, a note for every half window that goes by, so that it runs up quickly,
 * dawdles alongside, and is gone in a flight of notes. One bell for each of the four windows, the same
 * four again when the hat comes off, and a last one when there is nothing left to see.
 */

import { ahead, MUSIC_RATE } from './acoustics'
import { frontAt, LENGTH, PITCH } from './secret'
import { SUITS } from './secret-glass'

/** How much of the room's own sound the other train leaves, from the context's own clock. */
const taken = { from: Number.POSITIVE_INFINITY, until: 0 }
export function hauntedAt(now: number): number {
  const k = Math.min(1, Math.max(0, now - taken.from), Math.max(0, (taken.until - now) / 3))
  return now < taken.from ? 0 : k
}

/** A note on a piano's keyboard, as hertz. */
const pitch = (key: number) => 440 * 2 ** ((key - 69) / 12)

/** The chords it goes through, from when, lowest note first. It ends brighter than it began. */
const CHORDS: readonly { from: number; keys: readonly number[] }[] = [
  { from: 0.4, keys: [38, 45, 50, 57, 64] },
  { from: 8.6, keys: [34, 41, 50, 57, 60] },
  { from: 14.4, keys: [31, 43, 50, 58, 64] },
  { from: 19.2, keys: [38, 45, 54, 57, 64] },
]
const chordAt = (t: number) => CHORDS.findLast(({ from }) => t >= from) ?? CHORDS[0]

/** Heart, diamond, club, spade: a phrase that wants an answer, and then the answer. */
const BELLS = [81, 84, 77, 79]
const ANSWER = [81, 86, 84, 88]
/** When the hat comes off, which is when the answer comes. */
const HAT = 11.9

const LOUD = 0.62

/** Seconds after being called that each of the four is level with the viewer. */
export function bellsAt(): number[] {
  return SUITS.map((s) => {
    let t = 0
    while (t < LENGTH && frontAt(t) < s) t += 0.02
    return t
  })
}

export interface Struck {
  at: number
  key: number
  loud: number
  pan: number
}
/** The notes the train plays by going past: one for each half window's length of it. */
export function played(calm: boolean): Struck[] {
  const out: Struck[] = []
  const note = (at: number, n: number, loud: number, pan: number) => {
    const { keys } = chordAt(at) ?? { keys: [50] }
    // Up through the chord and down again, two octaves over where it is being held.
    const step = [0, 2, 1, 3, 4, 3, 2, 1][n % 8] ?? 0
    const key = (keys[1 + (step % 4)] ?? 57) + 24 + (step === 4 ? 12 : 0)
    out.push({ at, key: key > 91 ? key - 12 : key, loud, pan })
  }
  if (calm) {
    // For somebody who asked for less movement it stands alongside, and plays at one pace.
    for (let t = 4.4, n = 0; t < 21; t += 0.66, n++) {
      const near = Math.min(1, (t - 3.6) / 4, (22 - t) / 4)
      note(t, n, 0.2 * near * (n % 4 === 0 ? 1.25 : 0.85), Math.sin(n * 2.1) * 0.35)
    }
    return out
  }
  let t = 1.8
  for (let n = 0, at = Math.ceil(frontAt(t) / (PITCH / 2)); t < 22.6; n++, at++) {
    while (t < 23 && frontAt(t) < at * (PITCH / 2)) t += 0.004
    // Faint while its nose is still coming, and again once the last of it is going.
    const near =
      Math.min(1, Math.max(0.12, (t - 1.8) / 4.2)) * Math.min(1, Math.max(0, (23.2 - t) / 5))
    const pan =
      t < 9 ? -0.7 * (1 - (t - 1.8) / 7.2) : t < 15 ? 0.12 * Math.sin(n * 2.1) : (t - 15) / 9
    if (t < 22.6) note(t, n, 0.2 * near * (n % 4 === 0 ? 1.25 : 0.85), Math.min(0.75, pan))
  }
  return out
}

let made: AudioBuffer | undefined
/** The night it runs through: three seconds of it. Made once, and before it is wanted if anybody asks. */
export function hall(context: BaseAudioContext): AudioBuffer {
  if (made !== undefined) return made
  const sampleRate = MUSIC_RATE
  const buffer = context.createBuffer(2, Math.floor(sampleRate * 3), sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    let grit = 7919 + side * 104729
    let [dull, open, level] = [0, 0.5, 1]
    const [closes, falls] = [Math.exp(-2.4 / sampleRate), Math.exp(-2 / sampleRate)]
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate
      grit = (Math.imul(grit, 1664525) + 1013904223) | 0
      dull += (0.08 + open) * (grit / 2147483648 - dull)
      data[i] = dull * level * Math.min(1, t / 0.03) * Math.min(1, (3 - t) * 4)
      open *= closes
      level *= falls
    }
  }
  made = buffer
  return buffer
}

/** How open the chord is, in hertz: it brightens as it comes alongside, and dulls as it goes. */
const BRIGHT: readonly (readonly [t: number, hz: number])[] = [
  [0, 320],
  [9, 1500],
  [15, 1500],
  [25, 520],
  [LENGTH, 520],
]
function brightAt(t: number): number {
  const i = BRIGHT.findIndex(([at]) => at >= t)
  const [a, b] = [BRIGHT[Math.max(0, i - 1)], BRIGHT[i]]
  if (a === undefined || b === undefined || b[0] === a[0]) return b?.[1] ?? 520
  return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0])
}

/** A stretch of it, made in one go: from when, until when it has all died away, and what is played. */
interface Piece {
  from: number
  until: number
  play: (stage: Stage) => void
}
/** Where a piece is made. `at` is what to add to a moment of the haunting to get one of the piece. */
interface Stage {
  context: BaseAudioContext
  at: number
  dry: AudioNode
  far: AudioNode
}

/** How long the hall goes on after the last of a piece. */
const TAIL = 2.6
/** Everything but the chords is made this many seconds at a time. */
const STRETCH = 3

function chord(c: number, calm: boolean): Piece {
  const { from, keys } = CHORDS[c] ?? { from: 0, keys: [] }
  const until = CHORDS[c + 1]?.from ?? LENGTH - 2.6
  return {
    from,
    until: until + 2.6,
    play: ({ context, at, dry, far }) => {
      const glow = context.createBiquadFilter()
      glow.type = 'lowpass'
      glow.Q.value = 0.5
      glow.frequency.setValueAtTime(brightAt(from), at + from)
      for (const [t, hz] of BRIGHT) if (t > from) glow.frequency.linearRampToValueAtTime(hz, at + t)
      glow.connect(dry)
      glow.connect(far)
      for (const [i, key] of keys.entries())
        for (const off of [-5, 4]) {
          const voice = context.createOscillator()
          voice.type = i < 3 ? 'triangle' : 'sine'
          voice.frequency.value = pitch(key)
          voice.detune.value = off + i
          // Coming, it is a shade sharp, and going, a shade flat.
          if (!calm) {
            voice.detune.setValueAtTime(off + i + (c === 0 ? 26 : 0), at + from)
            if (c === 0) voice.detune.linearRampToValueAtTime(off + i, at + 8)
            if (c === CHORDS.length - 1) voice.detune.linearRampToValueAtTime(off + i - 34, at + 26)
          }
          const level = context.createGain()
          // Each note breathes in as the last chord is let go.
          const [comes, goes] = [at + from + i * (c === 0 ? 0.7 : 0.12), at + until + i * 0.1]
          const loud = 0.085 / (1 + i * 0.16)
          level.gain.setValueAtTime(0, comes)
          level.gain.linearRampToValueAtTime(loud, comes + (c === 0 ? 3.2 : 1.6))
          level.gain.setValueAtTime(loud, goes)
          level.gain.linearRampToValueAtTime(0, goes + 2)
          voice.connect(level).connect(glow)
          voice.start(comes)
          voice.stop(goes + 2.1)
        }
    },
  }
}

/** All of it, in the pieces it is made in, earliest first. */
export function pieces(calm: boolean): Piece[] {
  const score: Piece[] = []
  const later = (from: number, long: number, play: Piece['play']) =>
    score.push({ from, until: from + long, play })
  const placed = ({ context, dry, far }: Stage, pan: number) => {
    const side = context.createStereoPanner()
    side.pan.value = Math.max(-0.85, Math.min(0.85, pan))
    side.connect(dry)
    side.connect(far)
    return side
  }

  /** Glass, struck softly: its own note, the two over it that glass has, and warmth from below. */
  const glass = ({ at: from, key, loud, pan }: Struck, long: number, warm: number) =>
    later(from, long, (stage) => {
      const { context, at } = stage
      const into = placed(stage, pan)
      for (const [up, share, lasts] of [
        [1, 1, 1],
        [2.76, 0.16, 0.42],
        [5.4, 0.05, 0.16],
        [0.5, warm, 0.8],
      ] as const) {
        if (share * loud < 0.012) continue
        const voice = context.createOscillator()
        voice.frequency.value = pitch(key) * up
        const level = context.createGain()
        level.gain.setValueAtTime(0, at + from)
        level.gain.linearRampToValueAtTime(loud * share, at + from + (up === 0.5 ? 0.03 : 0.006))
        level.gain.exponentialRampToValueAtTime(0.0001, at + from + long * lasts)
        voice.connect(level).connect(into)
        voice.start(at + from)
        voice.stop(at + from + long * lasts + 0.05)
      }
    })
  const notes = played(calm)
  for (const note of notes) glass(note, 1.5, 0)
  const bells = calm ? [7.4, 8.4, 9.4, 10.4] : bellsAt()
  for (const [i, t] of bells.entries())
    glass({ at: t, key: BELLS[i] ?? 81, loud: 0.34, pan: 0.15 - 0.1 * i }, 3.6, 0.3)
  for (const [i, key] of ANSWER.entries())
    glass({ at: HAT + i * 0.52, key, loud: 0.3 + 0.03 * i, pan: 0.1 * i - 0.15 }, 4.2, 0.35)
  glass({ at: 23.6, key: 90, loud: 0.17, pan: 0.6 }, 4, 0.4)

  // Its wheels, on no rail that anybody laid: a soft beat, quicker as it is.
  const breath = (from: number, long: number, hz: number, q: number, loud: number, pan: number) =>
    later(from, long, (stage) => {
      const { context, at } = stage
      const noise = context.createBuffer(1, Math.ceil((long + 0.05) * MUSIC_RATE), MUSIC_RATE)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const wind = context.createBufferSource()
      wind.buffer = noise
      const band = context.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = q
      band.frequency.value = hz
      const level = context.createGain()
      level.gain.setValueAtTime(0, at + from)
      level.gain.linearRampToValueAtTime(loud, at + from + long * 0.3)
      level.gain.linearRampToValueAtTime(0, at + from + long)
      wind.connect(band).connect(level).connect(placed(stage, pan))
      wind.start(at + from)
    })
  if (!calm)
    for (const [n, note] of notes.entries())
      if (n % 2 === 0) breath(note.at, 0.26, 300 + 1200 * note.loud, 0.8, 0.9 * note.loud, note.pan)

  // The whistle: a chord of it, breathed rather than blown, before it comes and after it has gone.
  for (const [from, side, low] of [
    [0.7, -0.7, 0],
    [20.6, 0.75, -1],
  ] as const) {
    const long = 2.7
    later(from, long, (stage) => {
      const { context, at } = stage
      const into = placed(stage, side)
      for (const [key, loud] of [
        [67, 0.1],
        [70, 0.085],
        [74, 0.07],
        [77, 0.03],
      ] as const) {
        const voice = context.createOscillator()
        const hz = pitch(key + low)
        voice.frequency.setValueAtTime(hz * 0.97, at + from)
        voice.frequency.linearRampToValueAtTime(hz, at + from + 0.4)
        voice.frequency.setValueAtTime(hz, at + from + long - 0.9)
        voice.frequency.linearRampToValueAtTime(hz * 0.955, at + from + long)
        const level = context.createGain()
        level.gain.setValueAtTime(0, at + from)
        level.gain.linearRampToValueAtTime(loud, at + from + 0.45)
        level.gain.setValueAtTime(loud * 0.9, at + from + long - 1.1)
        level.gain.linearRampToValueAtTime(0, at + from + long)
        voice.connect(level).connect(into)
        voice.start(at + from)
        voice.stop(at + from + long + 0.05)
      }
    })
    breath(from, long, 1300, 1.4, 0.05, side)
  }

  const out: Piece[] = CHORDS.map((_, c) => chord(c, calm))
  for (let from = 0; from < LENGTH; from += STRETCH) {
    const own = score.filter((one) => one.from >= from && one.from < from + STRETCH)
    if (own.length === 0) continue
    const until = Math.max(...own.map((one) => one.until))
    out.push({
      from,
      until,
      play: (stage) => {
        for (const one of own) one.play(stage)
      },
    })
  }
  return out.sort((a, b) => a.from - b.from)
}

/**
 * Starts it; what comes back stops it early. It is made a few seconds ahead of itself, a piece at a time
 * and away from the live sound, and it ends by itself.
 */
export function haunt(context: BaseAudioContext, out: AudioNode, calm: boolean): () => void {
  const at = context.currentTime + 0.3
  taken.from = at
  taken.until = at + LENGTH - 1
  const bus = context.createGain()
  bus.gain.setValueAtTime(LOUD, at)
  bus.gain.setValueAtTime(LOUD, at + LENGTH - 3)
  bus.gain.linearRampToValueAtTime(0, at + LENGTH)
  bus.connect(out)

  const going = new Set<AudioBufferSourceNode>()
  const left = pieces(calm)
  let busy = false
  const make = async ({ from, until, play }: Piece) => {
    busy = true
    try {
      const buffer = await ahead(until - from + TAIL, (away) => {
        // Everything it plays is out there, and rings on after it has gone by.
        const far = away.createConvolver()
        far.buffer = hall(away)
        const wet = away.createGain()
        wet.gain.value = 0.55
        far.connect(wet).connect(away.destination)
        play({ context: away, at: -from, dry: away.destination, far })
      })
      if (over) return
      const now = context.currentTime
      const late = Math.max(0, now + 0.02 - (at + from))
      if (late > buffer.duration) return
      const source = context.createBufferSource()
      source.buffer = buffer
      const come = context.createGain()
      if (late > 0) {
        // On a slow machine it comes in part of the way through, and gently.
        come.gain.setValueAtTime(0, now)
        come.gain.linearRampToValueAtTime(1, now + 0.3)
      }
      source.connect(come).connect(bus)
      source.start(at + from + late, late)
      source.onended = () => {
        going.delete(source)
        come.disconnect()
      }
      going.add(source)
    } catch {
      // It goes by without that part of it.
    } finally {
      busy = false
    }
  }
  const tick = () => {
    const next = left[0]
    if (next === undefined) clearInterval(timer)
    else if (!busy && next.from < context.currentTime - at + 4) {
      left.shift()
      void make(next)
    }
  }
  const timer = setInterval(tick, 80)

  let over = false
  const end = () => {
    if (over) return
    over = true
    clearInterval(timer)
    bus.disconnect()
  }
  const done = context.createConstantSource()
  done.offset.value = 0
  done.connect(bus)
  done.onended = end
  done.start(at)
  done.stop(at + LENGTH + 0.2)
  tick()
  return () => {
    if (over) return
    over = true
    const now = context.currentTime
    clearInterval(timer)
    taken.until = Math.min(taken.until, now + 1)
    bus.gain.cancelScheduledValues(now)
    bus.gain.setTargetAtTime(0, now, 0.15)
    for (const source of going) source.stop(now + 0.8)
    done.onended = () => bus.disconnect()
    done.stop(now + 0.9)
  }
}
