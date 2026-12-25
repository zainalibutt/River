/**
 * The carriage's music: three pieces that take turns under the playing, one for the way in, one for
 * when everything is on the table and one for a big win.
 *
 * What is played follows from what everybody at the table can see, and never from a card. Nothing is
 * fetched until the room is up; if none of it can be had, the trio in band.ts plays instead.
 */

import type { Act } from './stage'

interface Piece {
  /** Its file, beside the game's other audio, in two formats. */
  name: string
  /** Where it comes round: from `out` straight back to `in`, both on the beat, in seconds. */
  in?: number
  out?: number
  /** Its first bar line, whole bars before `in`, and the length of a bar. */
  first?: number
  bar?: number
}
const barAt = (bpm: number) => 240 / bpm

/** What is played while hands are, in turn. Each is a whole number of bars from `in` to `out`. */
export const LOOPS: readonly Required<Piece>[] = [
  // Its opening is heard once: it comes round before a long rest near the end, not through it.
  {
    name: 'evening',
    first: 0.25,
    in: 0.25 + 7 * barAt(88),
    out: 0.25 + 48 * barAt(88),
    bar: barAt(88),
  },
  { name: 'small-hours', first: 0.25, in: 0.25, out: 0.25 + 40 * barAt(68), bar: barAt(68) },
  { name: 'last-orders', first: 0.25, in: 0.25, out: 0.25 + 36 * barAt(72), bar: barAt(72) },
]
export const TENSION = { name: 'all-in', in: 1.402, out: 1.402 + 6 * barAt(88) }
/** Four bars from the middle of the theme, which come round this many times more: it is worth staying for. */
/** Its first bar line, which the piece that follows it is laid on: they share a tempo and a key. */
const AGAIN = { from: 2.4 + 2 * barAt(88), to: 2.4 + 6 * barAt(88), times: 2, blend: 0.03 }
const MORE = AGAIN.times * (AGAIN.to - AGAIN.from)
const THEME = { name: 'arriving', line: 2.4, long: 28.7 + MORE }
/** Where its phrases end, two bars apart, and the last from which it can still be let down slowly. */
const PHRASE = { first: 2.4 + barAt(88), each: 2 * barAt(88), last: 2.4 + 7 * barAt(88) + MORE }
/** It is theirs to sit down to: this much of it at least, once they are in their chair. */
const SETTLES = 28
export const WIN = { name: 'big-win', long: 9.2 }

/** How long each stays on before the next, and how one gives way: it goes, and the other comes up under it. */
export const STAY = 230
const [GOES, LATER, COMES] = [9, 4, 9]
/** Nobody is given the end of a theme they did not hear the start of. */
const TOO_LATE = 9
/** How far into the film the camera has come to rest. */
const SITS = 13.3
/** Nor a cheer for something that has stopped being news. */
const STALE = 3

/** Against files that were all made equally loud: the talk, the cards and the chips are over it. */
const LOUD = { loop: 0.4, tension: 0.6, theme: 0.8, win: 0.7 }

/** A pot this many times the smallest bet is a very big one. */
export const VERY = 200

/**
 * Whether everything hangs on the cards to come: nobody left in can bet any more, or a very big pot
 * is being played for. It ends when the first hand is shown, or the pot is won without one.
 */
export function tenseAt(hand: readonly Act[], t: number): boolean {
  const put = new Map<number, number>()
  const [gone, wall] = [new Set<number>(), new Set<number>()]
  let places: readonly number[] | undefined
  let least = Number.POSITIVE_INFINITY
  for (const act of hand) {
    if (act.at > t) continue
    if (act.kind === 'reveal' || act.kind === 'win') return false
    if (act.kind === 'deal') places = act.places
    else if (act.kind === 'fold') gone.add(act.seat)
    else if (act.kind === 'bet' || act.kind === 'allin') {
      put.set(act.seat, (put.get(act.seat) ?? 0) + act.amount)
      least = Math.min(least, Math.max(1, act.amount))
      if (act.kind === 'allin') wall.add(act.seat)
    }
  }
  const still = [...(places ?? put.keys())].filter((seat) => !gone.has(seat))
  if (still.length < 2) return false
  // What nobody has matched goes back to whoever put it in. It is not being played for.
  const [, called = 0] = [...put.values()].sort((a, b) => b - a)
  const pot = [...put.values()].reduce((sum, own) => sum + Math.min(own, called), 0)
  if (pot >= VERY * least) return true
  const free = still.filter((seat) => !wall.has(seat))
  const most = Math.max(0, ...still.map((seat) => put.get(seat) ?? 0))
  // One who has chips behind and has matched the rest has nobody left to bet against.
  return wall.size > 0 && free.every((seat) => free.length === 1 && (put.get(seat) ?? 0) >= most)
}

/** When the hand's big pot was won, if one has been by now. A new hand has not won anything. */
export function wonAt(hand: readonly Act[], t: number): number | null {
  return hand.find((act) => act.kind === 'win' && act.big && act.at <= t)?.at ?? null
}

/** Where to come in on a piece so that its bars fall with those of the theme, `into` seconds in. */
export function underTheme(into: number, bar: number): number {
  return (((into - THEME.line) % bar) + bar) % bar
}

/** Where the theme gives way, for somebody who was in their chair `into` seconds into it: at the end of a phrase. */
export function phraseAfter(into: number): number {
  const count = Math.ceil((into + SETTLES - PHRASE.first) / PHRASE.each - 1e-6)
  return Math.min(PHRASE.last, PHRASE.first + Math.max(0, count) * PHRASE.each)
}

/** One channel of the theme with those bars in it again, each seam blended over a few hundredths of a second. */
export function lengthened(sound: Float32Array, rate: number): Float32Array<ArrayBuffer> {
  const [from, to, blend] = [AGAIN.from, AGAIN.to, AGAIN.blend].map((s) => Math.round(s * rate)) as [number, number, number] // biome-ignore format: three of a kind
  const more = to - from
  const made = new Float32Array(sound.length + AGAIN.times * more)
  made.set(sound.subarray(0, to))
  for (let pass = 1; pass <= AGAIN.times; pass++) {
    const seam = to + (pass - 1) * more
    made.set(pass < AGAIN.times ? sound.subarray(from, to) : sound.subarray(from), seam)
    // Up to the seam, what went before it gives way to what came before those bars the first time.
    for (let i = 0; i < blend; i++) {
      const k = (i + 1) / blend
      const at = seam - blend + i
      made[at] =
        (made[at] ?? 0) * Math.cos((k * Math.PI) / 2) +
        (sound[from - blend + i] ?? 0) * Math.sin((k * Math.PI) / 2)
    }
  }
  return made
}

/** The next bar line at or after `t`, for a piece that was at the start of a bar at `began`. */
export const lineAfter = (began: number, bar: number, t: number) =>
  began + Math.ceil((t - began) / bar - 1e-6) * bar

export interface Wanted {
  /** Whether music is wanted at all, and can be heard. */
  on: boolean
  /** How much of it there is room for, 0 to 1. */
  room: number
  /** Seconds into the film of the way in, while it runs. */
  film: number | null
  /** The viewer is in their chair. */
  seated: boolean
  /** Somebody is all in or the pot has grown: what is kept for the end of such a hand may be wanted. */
  near: boolean
  tense: boolean
  /** When a big pot was won, by the hand's clock, and how long ago. */
  won: number | null
  since: number
}

export interface Playing {
  /** Looks at what is wanted now. For every frame. */
  tick: () => void
  /** Whether there is no music to be had, and somebody else had better play. */
  failed: () => boolean
  /** What can be heard, for whoever is measuring. */
  playing: () => string[]
  stop: () => void
}

/** Equal power: as loud through the change as either side of it. */
const FALL = Float32Array.from({ length: 65 }, (_, i) => Math.cos((i / 64) * (Math.PI / 2)))
const RISE = Float32Array.from(FALL).reverse()

const fetched = async (name: string, kind: string): Promise<ArrayBuffer> => {
  const response = await fetch(`/audio/carriage/${name}.${kind}`, { priority: 'low' })
  if (!response.ok) throw new Error(`no ${name}`)
  return response.arrayBuffer()
}
const KINDS = ['ogg', 'm4a'] as const
/** The one format this browser says it can read, the smaller if it is both. The other is only for one that was wrong. */
const kinds = (): readonly (typeof KINDS)[number][] =>
  typeof document === 'undefined' ||
  document.createElement('audio').canPlayType('audio/ogg; codecs="opus"') !== ''
    ? KINDS
    : ['m4a', 'ogg']
let theme: Promise<ArrayBuffer> | null = null
/** Sends for the theme, once everything the room is made of has come and only then. */
export function sendForTheme(): void {
  if (theme !== null) return
  theme = fetched(THEME.name, kinds()[0] ?? 'm4a')
  theme.catch(() => {
    // The next film may have better luck.
    theme = null
  })
}

/** Asks for a piece in the small format, and in the other if this browser cannot read that. */
export async function loadRecording(
  context: BaseAudioContext,
  name: string,
): Promise<AudioBuffer | null> {
  const order = kinds()
  for (const kind of order) {
    try {
      const early = name === THEME.name && kind === order[0] ? theme : null
      // Reading it uses it up, and it may be wanted again.
      const bytes = early === null ? await fetched(name, kind) : (await early).slice(0)
      return await context.decodeAudioData(bytes)
    } catch {
      // The next kind, or none.
    }
  }
  return null
}

interface Sounding {
  source: AudioBufferSourceNode
  volume: GainNode
  /** When it was, or would have been, at the start of its first bar. */
  began: number
}

export function startMusic(
  context: BaseAudioContext,
  out: AudioNode,
  wanted: () => Wanted,
): Playing {
  const all = context.createGain()
  const loops = context.createGain()
  all.gain.value = 0
  loops.gain.value = 0
  loops.connect(all).connect(out)
  const going = new Map<AudioBufferSourceNode, string>()
  let stopped = false

  const aims = new WeakMap<AudioParam, number>()
  /** Turns something towards a level, saying so once and not at every frame. */
  const turn = (param: AudioParam, to: number, over: number) => {
    if (Math.abs((aims.get(param) ?? 0) - to) < 0.004) return
    aims.set(param, to)
    param.setTargetAtTime(to, context.currentTime, over)
  }
  const play = (
    buffer: AudioBuffer,
    name: string,
    { at, from = 0, to, piece }: { at: number; from?: number; to: AudioNode; piece?: Piece },
  ): Sounding => {
    const source = context.createBufferSource()
    source.buffer = buffer
    if (piece?.in !== undefined && piece.out !== undefined) {
      source.loop = true
      source.loopStart = piece.in
      source.loopEnd = piece.out
    }
    const volume = context.createGain()
    volume.gain.value = 0
    source.connect(volume).connect(to)
    source.start(at, from)
    source.onended = () => {
      going.delete(source)
      volume.disconnect()
    }
    going.set(source, name)
    return { source, volume, began: at - from + (piece?.first ?? 0) }
  }
  const leave = (one: Sounding, over: number) => {
    turn(one.volume.gain, 0, over)
    one.source.stop(context.currentTime + over * 6)
  }

  const longer = (buffer: AudioBuffer): AudioBuffer => {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      lengthened(buffer.getChannelData(i), buffer.sampleRate),
    )
    const made = context.createBuffer(channels.length, channels[0]?.length ?? 1, buffer.sampleRate)
    channels.forEach((channel, i) => {
      made.copyToChannel(channel, i)
    })
    return made
  }
  /** One that is kept once it has come, and asked for once. */
  const keep = (name: string, made?: (buffer: AudioBuffer) => AudioBuffer) => {
    let asked = false
    let come: AudioBuffer | null = null
    return (): AudioBuffer | null => {
      if (!asked) {
        asked = true
        void loadRecording(context, name).then((buffer) => {
          come = buffer !== null && made ? made(buffer) : buffer
        })
      }
      return come
    }
  }
  const [tension, win, arriving] = [keep(TENSION.name), keep(WIN.name), keep(THEME.name, longer)]

  // Only what is playing is kept open, and what is next: each is a good many megabytes once opened.
  let on: (Sounding & { turn: number }) | null = null
  let next: { turn: number; buffer: AudioBuffer | null } | null = null
  let missing = 0
  let again = 0
  const send = (turn: number) => {
    const piece = LOOPS[turn % LOOPS.length]
    if (stopped || next !== null || piece === undefined || context.currentTime < again) return
    const asked = { turn, buffer: null as AudioBuffer | null }
    next = asked
    void loadRecording(context, piece.name).then((buffer) => {
      if (buffer !== null) {
        missing = 0
        asked.buffer = buffer
        return
      }
      missing++
      // Left out for now, and all of them tried again in a while.
      next = null
      if (missing < LOOPS.length) send(turn + 1)
      else again = context.currentTime + 60
    })
  }
  const begin = (at: number, into: number, rise: number) => {
    const piece = LOOPS[(next?.turn ?? 0) % LOOPS.length]
    if (next === null || next.buffer === null || piece === undefined) return
    const one = play(next.buffer, piece.name, { at, from: piece.first + into, to: loops, piece })
    one.volume.gain.setValueCurveAtTime(RISE, at, rise)
    on = { ...one, turn: next.turn }
    next = null
  }

  /** The theme, and when it gives way, known once the film is over. */
  let tune: (Sounding & { over: boolean; goes: number | null }) | null = null
  let held: Sounding | null = null
  let cheer: Sounding | null = null
  let cheered: number | null = null
  let owed = false

  const film = (want: Wanted, now: number) => {
    if (want.film !== null && tune?.over) tune = null
    if (want.film !== null && tune === null && want.on && want.film < TOO_LATE) {
      const buffer = arriving()
      if (buffer !== null) {
        const from = want.film < 0.15 ? 0 : want.film
        tune = { ...play(buffer, THEME.name, { at: now, from, to: all }), over: false, goes: null }
        turn(tune.volume.gain, LOUD.theme, from === 0 ? 0.01 : 0.3)
      }
    }
    // They are in their chair, and the music they will sit down to has to be there. No sooner: opening it
    // holds everything up for a moment, and there is a film on.
    if (want.film !== null && want.film > SITS && want.on && on === null) send(0)
    if (tune === null || tune.over || want.film !== null) return
    // However they came to their chair, it finishes what it was saying. Only a big hand cuts in on it.
    tune.goes ??= tune.began + phraseAfter(now - tune.began)
    const hurried = held !== null || cheer !== null
    if (now < tune.goes && !hurried) return
    tune.over = true
    leave(tune, hurried ? 0.4 : 2.4)
  }
  const table = (want: Wanted, now: number) => {
    if (want.near && want.on && want.film === null) {
      tension()
      win()
    }
    if (want.tense && want.on && held === null) {
      const buffer = tension()
      if (buffer !== null) {
        held = play(buffer, TENSION.name, { at: now, to: all, piece: TENSION })
        turn(held.volume.gain, LOUD.tension, 0.35)
      }
    } else if (!want.tense && held !== null) {
      leave(held, 0.5)
      held = null
    }
    if (want.won !== cheered) {
      // Another hand is being dealt: that one is over, however much of this is left.
      if (cheer !== null) leave(cheer, 0.15)
      cheer = null
      cheered = want.won
      owed = want.won !== null
    }
    if (owed && want.since > STALE) owed = false
    if (owed && want.on) {
      // A slow line may bring it a moment after the win.
      const buffer = win()
      if (buffer !== null) {
        owed = false
        cheer = play(buffer, WIN.name, { at: now, to: all })
        turn(cheer.volume.gain, LOUD.win, 0.01)
      }
    }
    if (cheer !== null && now > cheer.began + WIN.long - 2.5) cheer = null
  }
  const under = (want: Wanted, now: number) => {
    // The table's own music waits for the end of the phrase.
    const waits = tune !== null && !tune.over
    if (want.on && want.seated) {
      if (on === null) {
        if (next?.buffer) {
          if (!waits) {
            const falling = tune !== null && now < tune.began + THEME.long
            const bar = LOOPS[next.turn % LOOPS.length]?.bar ?? 1
            begin(
              now,
              falling && tune !== null ? underTheme(now - tune.began, bar) : 0,
              falling ? COMES : 4,
            )
          }
        } else send(0)
      } else {
        const piece = LOOPS[on.turn % LOOPS.length]
        if (now > on.began + STAY - 25) send(on.turn + 1)
        if (next?.buffer && piece && now > on.began + STAY && !want.tense && cheer === null) {
          const at = lineAfter(on.began, piece.bar, now + 0.05)
          on.volume.gain.setValueCurveAtTime(FALL, at, GOES)
          on.source.stop(at + GOES + 0.1)
          begin(at + LATER, 0, COMES)
        }
      }
    }
    const share =
      want.film !== null ? 0 : want.tense && held !== null ? 0.1 : cheer !== null ? 0.25 : 1
    turn(loops.gain, LOUD.loop * want.room * share, share < 1 ? 0.5 : 1.4)
  }

  return {
    tick: () => {
      if (stopped) return
      const want = wanted()
      const now = context.currentTime + 0.01
      turn(all.gain, want.on ? 1 : 0, want.on ? 0.25 : 0.015)
      film(want, now)
      table(want, now)
      under(want, now)
    },
    failed: () => on === null && missing >= LOOPS.length,
    playing: () => [...going.values()],
    stop: () => {
      stopped = true
      turn(all.gain, 0, 0.3)
      setTimeout(() => {
        for (const source of going.keys()) source.stop()
        all.disconnect()
      }, 2000)
    },
  }
}
