/**
 * The tunnel.
 *
 * Every few minutes the line goes under a mountain. The country is cut off at the windows, lamps on the
 * wall go by one after another, and with the dark behind it the glass gives back the carriage: only, in
 * the glass, the others at the table have been dead a long time, and there is somebody behind the
 * viewer's chair who is not in the room. It is a place on the line, so all of it follows from the time,
 * and nothing in it from the hand.
 */

import { haltAt } from './outside'

/** When the first is, how long from one to the next, and how long the train is in it: clear of the halts. */
const FIRST = 150
const EVERY = 420
export const TUNNEL = 17
/** How long its mouth takes to go the length of the carriage, and the carriage's half length. */
export const MOUTH = 0.42
export const HALF_LONG = 4.2
/** Seconds between the lamps on its wall, and how long the light of one lasts. */
const [APART, LASTS] = [1.55, 0.4]
/** When somebody is seen behind the chair, and when they touch their hat. */
const [BEHIND, SALUTES] = [4.2, 9.6]
export const APART_BY = APART
/** When a bell is struck, and what it is tuned to: for the stranger, and for the hat. */
export const BELLS_AT = [
  [BEHIND, 146.8],
  [SALUTES + 0.2, 220],
] as const
/** How long what is left on the glass takes to go. */
const FADES = 26

export interface Tunnel {
  /** Seconds since the mouth reached the front of the carriage. */
  since: number
  /** How far along the carriage the dark has come, and then how far along it has gone again, in metres. */
  from: number
  to: number
  /** How much of the carriage is under the hill. */
  dark: number
  /** The lamp on the wall now going by: where along the carriage, and how bright. */
  lamp: { x: number; bright: number }
  /** How much of what is in the glass is what is in the room: all of it in the light of a lamp. */
  living: number
  /** How much there is of whoever is behind the chair, and how far their hat is lifted. */
  stranger: number
  hat: number
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))

/** When the tunnel begins that the train is in at a moment, or null on open line. */
export function tunnelFrom(t: number): number | null {
  if (t < FIRST) return null
  const began = FIRST + EVERY * Math.floor((t - FIRST) / EVERY)
  return t < began + TUNNEL ? began : null
}

export function tunnelAt(t: number, called: number | null = null): Tunnel | null {
  const began = called !== null && t >= called && t < called + TUNNEL ? called : tunnelFrom(t)
  if (began === null) return null
  const since = t - began
  // The train goes toward +x, so a mouth comes from there.
  const edge = (at: number) => HALF_LONG - ((since - at) / MOUTH) * 2 * HALF_LONG
  const [from, to] = [edge(0), edge(TUNNEL - MOUTH)]
  const dark = ease(since / MOUTH) * (1 - ease((since - TUNNEL + MOUTH) / MOUTH))
  const n = Math.floor((since - 1) / APART)
  const u = since - 1 - n * APART
  const on = n >= 0 && since < TUNNEL - 1
  const bright = on && u < LASTS ? Math.sin((Math.PI * u) / LASTS) ** 2 : 0
  return {
    since,
    from,
    to,
    dark,
    lamp: { x: HALF_LONG + 1 - (u / LASTS) * 2 * (HALF_LONG + 1), bright },
    living: Math.max(clamp(bright * 1.6), 1 - ease((since - 1.3) / 1.4), ease((since - TUNNEL + 1.3) / 0.7)), // biome-ignore format: one choice
    stranger: ease((since - BEHIND) / 1.2) * (1 - ease((since - TUNNEL + 2.2) / 0.7)),
    hat: ease((since - SALUTES) / 0.7) * (1 - ease((since - SALUTES - 2.3) / 0.8)),
  }
}

/** How much there is of the hand that was on the outside of the glass, once the train is out again. */
export function printAt(t: number, called: number | null = null): number {
  const last = t < FIRST ? null : FIRST + EVERY * Math.floor((t - FIRST) / EVERY)
  const began = called !== null && t >= called && t < called + TUNNEL + FADES ? called : last
  if (began === null) return 0
  const after = t - began - TUNNEL
  return after < -0.6 ? 0 : 1 - ease(after / FADES)
}

/** Whether the line is clear of lamps, roads and stations for the whole of the tunnel begun at `t`. */
export const clearOfHalts = (t: number): boolean =>
  Math.abs(haltAt(t).past) > 60 && Math.abs(haltAt(t + TUNNEL).past) > 60
/** The first few of them, for the tests and the bench. */
export const tunnelsBegin = (many: number): number[] =>
  Array.from({ length: many }, (_, n) => FIRST + n * EVERY)

/** When somebody first turns up in the dressing room's glass, how often after that, and for how long. */
const [CALLS, AGAIN, STANDS] = [16, 55, 8.5]
/** Whoever is in the dressing room's glass and not in the room: how much of them, and how far the hat is lifted. */
export function visitAt(t: number): { since: number; stranger: number; hat: number } | null {
  if (t < CALLS) return null
  const since = (t - CALLS) % AGAIN
  if (since >= STANDS) return null
  return {
    since,
    stranger: ease(since / 1.8) * (1 - ease((since - STANDS + 1.4) / 1.4)),
    hat: ease((since - 3.4) / 0.7) * (1 - ease((since - 5.4) / 0.8)),
  }
}

/** An ace and an eight: the hand somebody was once shot over, and the one thing the stranger comes for. */
export const deadMans = (hand: readonly string[]): boolean =>
  hand.length === 2 && ['A', '8'].every((rank) => hand.some((card) => card.startsWith(rank)))

/** How long after such a hand is turned up the train goes under. */
const HEEDED = 3.4
/** When a tunnel comes for a hand shown at `at`, or null if the line has one of its own about then. */
export function omenAt(at: number): number | null {
  const t = at + HEEDED
  const free = [-FADES, 0, TUNNEL].every((by) => tunnelFrom(t + by) === null)
  return free && clearOfHalts(t) ? t : null
}
