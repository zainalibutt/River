/** Porter keeps his own hours. The only news he gets is what the room heard or saw. */

import { STREET, streetOf } from './dealing'
import { chance } from './motion'
import { score } from './sound'
import type { Act } from './stage'

const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x))
  return k * k * (3 - 2 * k)
}
const between = (t: number, from: number, full: number, going: number, gone: number) =>
  ease((t - from) / (full - from)) * (1 - ease((t - going) / (gone - going)))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const NEVER = Number.NEGATIVE_INFINITY
const TAU = 2 * Math.PI

/** Written once when the hand changes. The river counts when it turns face up. */
export function catCues(acts: readonly Act[], seed = 37) {
  const heard = acts
    .filter((a) => a.kind !== 'look' && (a.kind !== 'mood' || a.gesture !== 'peek'))
    .sort((a, b) => a.at - b.at)
  const chips = score(heard).filter((h) => h.effect === 'made:chip' || h.effect === 'made:click')
  const stops: { at: number; until: number }[] = []
  const busts: number[] = []
  let river = NEVER
  for (const act of heard) {
    const last = stops.at(-1)
    if (act.kind === 'mood' && act.gesture === 'bust') busts.push(act.at)
    if (act.kind === 'board' && act.from + act.count >= 5) {
      river = act.at + STREET[streetOf(act.from)].turned
      if (last) last.until = Math.min(last.until, river)
    }
    if (act.kind === 'win' || act.kind === 'deal') {
      if (last) last.until = Math.min(last.until, act.at)
      river = NEVER
    }
    if (act.kind === 'allin' && (!last || last.until <= act.at))
      stops.push({ at: act.at, until: river === NEVER ? Infinity : Math.max(act.at + 0.8, river) })
  }
  return { seed, heard, chips, stops, busts }
}

const QUIET = catCues([])
type Cues = ReturnType<typeof catCues>

/** When in his round he goes along the sill, to the end nearest his place at the table. */
const WALK = 3
/** At the table: when he jumps down to it, and when he goes back. */
const TABLE = [
  { from: 7.4, to: 33 },
  { from: 104, to: 141 },
] as const
const LEAP = 0.62
/** Which way he faces: along the sill, over the table at the viewer, and out of the window. */
const [ALONG, OVER, OUT] = [-Math.PI / 2, 0.14, -Math.PI] as const
function resting() {
  return {
    bar: false,
    visible: true,
    along: 0,
    /** How far he has come from the sill to the table, how high he is on the way, and which way he faces. */
    table: 0,
    hop: 0,
    heading: ALONG as number,
    /** When he went to the table, and when he leaves it or left it. */
    trips: TABLE.map(({ from, to }) => ({ from: from as number, to: to as number })),
    drop: 0,
    out: 0,
    landed: NEVER,
    sit: 0,
    loaf: 0,
    sleep: 0,
    back: 0,
    stand: 0,
    wash: 0,
    lick: 0,
    held: 0,
    breath: 0,
    flick: 0,
    lid: 0,
    ear: 0,
    yaw: 0,
    pitch: 0,
    window: 0,
    viewer: 0,
    /** Round to the glass, up on his haunches at it, and each front paw as it bats. */
    turned: 0,
    rear: 0,
    bat: [0, 0] as [number, number],
    /** Each front paw out to his cork, and where that has got to: to a side, and up. */
    dab: [0, 0] as [number, number],
    cork: { x: 0, up: 0, over: 0 },
    /** Front down and back up, after a rest. */
    stretch: 0,
    /** The paw that is out to somebody's glass, and the glass: how far it has gone, and for how long it has been falling. */
    poke: 0,
    pushed: 0,
    fell: NEVER,
    feet: Array.from({ length: 4 }, () => ({ forward: 0, up: 0 })),
  }
}
export type CatPose = ReturnType<typeof resting>

const STRIDE = 0.15
const STEP = STRIDE / 0.3
const STEPS = 4
const VISIT = 232

/** Hind, fore, then the other side. Only a lifted paw goes on to the next mark. */
function cross(p: CatPose, seconds: number) {
  const beat = seconds / STEP
  const run = Math.max(0, Math.min(STEPS, beat))
  p.along = 0.33 - STRIDE * run
  for (let i = 0; i < 4; i++) {
    const foot = p.feet[i]
    if (!foot) continue
    const at = beat - (i + 0.5) / 4 + 1 / 6
    const n = Math.floor(at)
    const swing = n < 0 || n >= STEPS ? 0 : Math.min(1, (at - n) * 3)
    const mark = Math.max(0, Math.min(STEPS, n + ease(swing)))
    foot.forward = STRIDE * (mark - run)
    foot.up = 0.026 * 4 * swing * (1 - swing)
  }
}

function lastAt(acts: readonly Act[], t: number) {
  for (let i = acts.length - 1; i >= 0; i--) {
    const act = acts[i]
    if (!act) continue
    if (act.at <= t) return act.at
  }
  return 0
}

/** A leap clears the lip before he drops. Only below the counter can he change ends. */
function visit(p: CatPose, t: number, cues: Cues, passing: number) {
  const n = Math.max(0, Math.floor(t / VISIT))
  const start = n * VISIT
  const s = t - start
  const [one, two] = p.trips
  if (!one || !two) return 0
  one.to = TABLE[0].to
  two.from = TABLE[1].from
  let off = 144 + 8 * chance(cues.seed, n)
  let down = 200
  // A held paw has to come down before he can set off.
  for (let i = 0; i < cues.stops.length; i++) {
    const stop = cues.stops[i]
    if (!stop || stop.at > t || stop.at < start || washing(stop.at) <= 0.5) continue
    const at = stop.at - start
    const free = stop.until - start + 1.6
    if (at < one.to) one.to = Math.max(one.to, free)
    if (at < two.from) two.from = Math.max(two.from, free)
    if (at < off) off = Math.max(off, free + 4)
    else if (at < down) down = Math.max(down, free)
  }
  two.to = off - 3
  const bar = off + 8 + 6 * chance(cues.seed + 1, n)
  const home = down + 8 + 6 * chance(cues.seed + 2, n)
  const warning = passing - 4 - start
  const alone = n > 0 && lastAt(cues.heard, t) === 0
  const stay =
    alone ||
    (warning >= off - 14 && warning <= bar + 1) ||
    (warning >= down - 14 && warning <= home + 1)
  p.bar = !stay && s > off + 1 && s < down + 1
  p.landed = stay ? NEVER : start + (p.bar ? bar : home)
  const air = stay
    ? 0
    : p.bar
      ? Math.max(0, bar - s, s - down)
      : Math.max(0, Math.min(s - off, home - s))
  p.visible = air < 0.64
  p.out = (p.bar ? 0.34 : 0.16) * ease(air / 0.24)
  p.drop = p.visible ? air * (0.94 - 4.7 * air) : -1.3
  // In a quiet carriage he keeps to the sill; once along it he is at that end until he goes to the bar.
  const walk = !alone && s < Math.max(down, bar) ? s - WALK : -1
  cross(p, walk)
  let leaping = 0
  p.table = 0
  p.hop = 0
  p.heading = ALONG
  for (const { from, to } of p.trips) {
    if (alone || to - from < 14 || s < from - 1 || s > to + 2) continue
    const [there, back] = [s - from, s - to].map((x) => Math.max(0, Math.min(1, x / LEAP)))
    if (there === undefined || back === undefined) continue
    p.table = there - back
    p.hop = 4 * (0.3 * there * (1 - there) + 0.26 * back * (1 - back))
    p.heading = mix(ALONG, OVER, ease((s - from + 0.2) / 0.7))
    p.heading = mix(p.heading, OUT, ease((s - to + 0.75) / 0.8))
    // He comes round in the air, and lands along the sill and not with his nose to the pane.
    p.heading = mix(p.heading, ALONG, ease((s - to - 0.12) / 0.5))
    leaping = Math.max(
      between(s, from - 0.7, from - 0.15, from + LEAP + 0.1, from + LEAP + 0.7),
      between(s, to - 0.95, to - 0.4, to + LEAP + 0.5, to + LEAP + 1.2),
    )
  }
  return Math.max(
    leaping,
    between(walk, -0.85, -0.08, STEPS * STEP + 0.08, STEPS * STEP + 0.86),
    ease(air * 8),
  )
}

/** When he has the snow to see to, stretches after his sleep, and finds somebody's glass. */
const [SNOW, STRETCH, GLASS] = [42, 67.6, 72 + 20]
/** The taps that it takes, from when he first looks at it; before the last he looks at the viewer. */
const TAPS = [1.4, 3.1, 6.6] as const
const PUSHED = [0.35, 0.72, 1] as const
/** When somebody has stood it up again: while he is at the bar. */
const RIGHTED = 190
/**
 * His cork: when a game with it starts after he has come to the table, each pat of it and with which
 * paw, when he has it in the air and off which, and when he looks to see who was watching.
 */
const GAMES = [13.6, 5] as const
const PATS = [1, 1.62, 2.1, 2.9, 3.3] as const
const TOSSED = [4.6, 5.24] as const
const [SMUG, GAME] = [6.3, 8.4]

interface Bother {
  at: number
  until: number
}
/** What he does for his own amusement, when nothing better has come along by then; if it does, he leaves off. */
function plays(p: CatPose, s: number, bothers: readonly Bother[], seed: number) {
  p.dab = [0, 0]
  p.cork = { x: 0, up: 0, over: 0 }
  /** When something first takes him from what he would be at from here to there. */
  const cut = (from: number, to: number) => {
    let first = Infinity
    for (const { at, until } of bothers)
      if (at < to && until > from) first = Math.min(first, at <= from ? NEVER : at)
    return first
  }
  const left = (at: number) => 1 - ease((s - at) / 0.45)
  const going = (from: number, long: number) => {
    const at = cut(from, from + long)
    return at === NEVER
      ? 0
      : between(Math.min(s, at), from, from + 0.5, from + long - 0.6, from + long) * left(at)
  }
  p.stretch = going(STRETCH, 4.6)
  p.turned = going(SNOW, 13)
  p.rear = p.turned * between(s, SNOW + 1.1, SNOW + 1.7, SNOW + 11, SNOW + 11.8)
  for (const side of [0, 1] as const) {
    p.bat[side] = 0
    for (let i = side; i < 9; i += 2) {
      const at = SNOW + 2 + i * 0.98 + 0.4 * chance(seed + 9, i)
      p.bat[side] += p.rear * between(s, at, at + 0.13, at + 0.2, at + 0.5)
    }
  }
  p.poke = 0
  p.pushed = 0
  p.fell = NEVER
  const until = cut(GLASS, GLASS + 9.4)
  const then = Math.min(s, until)
  for (const [i, tap] of TAPS.entries()) {
    const at = GLASS + tap
    p.poke = Math.max(p.poke, between(then, at - 0.45, at, at + 0.12, at + 0.6) * left(until))
    p.pushed += ((PUSHED[i] ?? 1) - (PUSHED[i - 1] ?? 0)) * ease((then - at + 0.05) / 0.16)
  }
  const over = GLASS + TAPS[2] + 0.06
  if (then > over) p.fell = s - over
  if (s > RIGHTED) [p.pushed, p.fell] = [0, NEVER]
  const minding = going(GLASS, 9.4)
  let daring = between(then, GLASS + 4, GLASS + 4.3, GLASS + 6, GLASS + 6.3) * left(until)
  let corking = 0
  for (const [i, trip] of p.trips.entries()) {
    const from = trip.from + (GAMES[i] ?? 0)
    if (s < from || s > trip.to) continue
    const [ended, k] = [cut(from, from + GAME), going(from, GAME)]
    const now = Math.min(s, ended) - from
    corking = k
    for (const [n, pat] of PATS.entries()) {
      const side = n % 2 === 0 ? 1 : 0
      p.dab[side] = Math.max(p.dab[side], k * between(now, pat - 0.2, pat, pat + 0.08, pat + 0.4))
      const to = n === PATS.length - 1 ? 0 : side ? -1 : 1
      p.cork.x = mix(p.cork.x, to, 1 - (1 - ease((now - pat + 0.03) / 0.9)) ** 2)
    }
    for (const [n, toss] of TOSSED.entries()) {
      const air = Math.max(0, Math.min(1, (now - toss) / 0.64))
      p.cork.up += 4 * air * (1 - air)
      p.cork.over += air * (n ? -2 : 1.5)
      const both = k * between(now, toss - 0.16, toss, toss + 0.1, toss + 0.34)
      p.bat = [Math.max(p.bat[0], both), Math.max(p.bat[1], both)]
    }
    p.rear = Math.max(p.rear, 0.6 * k * between(now, 4.15, 4.6, 5.8, 6.3))
    daring = Math.max(daring, k * between(now, SMUG, SMUG + 0.3, GAME - 0.6, GAME - 0.2))
  }
  return {
    minding,
    corking,
    /** Straight at whoever is watching, with a paw on it. */
    daring,
    playing: Math.max(p.stretch, p.turned, minding, corking),
  }
}

const washing = (t: number) => {
  const s = t % VISIT
  return s >= 144 ? 0 : between(s % 72, 9, 10, 19, 20)
}

/** Seconds on the table clock. A bench needs only catPose(t). The carriage lends him the same pose each frame. */
export function catPose(
  t: number,
  cues = QUIET,
  passing: number | null = null,
  clicked = NEVER,
  p = resting(),
): CatPose {
  const { seed, chips, stops, busts } = cues
  const since = passing === null ? Infinity : t - passing

  const moving = visit(p, t, cues, passing ?? Infinity)
  const s = (t % VISIT) % 72
  const quiet =
    t -
    Math.max(
      lastAt(cues.heard, t),
      clicked <= t ? clicked : NEVER,
      since >= -4 ? t - since - 4 : NEVER,
    )
  p.window = between(since, -4, -3.48, 11, 12.2)
  const round = t % VISIT
  const began = t - round
  const bothers: Bother[] = stops.map((s) => ({ at: s.at - began, until: s.until - began + 1 }))
  for (const at of busts) bothers.push({ at: at - began, until: at - began + 4 })
  if (passing !== null) bothers.push({ at: passing - began - 4, until: passing - began + 13 })
  // What there is to do on the sill waits until he is back on it.
  const kept = p.trips[0]?.to ?? 0
  if (kept > TABLE[0].to) bothers.push({ at: TABLE[0].to, until: kept + 2 })
  const { minding, corking, daring, playing } = plays(p, round, bothers, seed)
  p.viewer = Math.max(between(t - clicked, 0, 0.16, 1.32, 1.5), daring)
  let away = 0
  for (let i = busts.length - 1; i >= 0; i--) {
    const age = t - (busts[i] ?? NEVER)
    if (age > 4) break
    away = Math.max(away, between(age, 0, 0.42, 3.2, 4))
  }
  let listen = 0
  let turn = 0
  p.ear = 0
  for (let i = chips.length - 1; i >= 0; i--) {
    const hit = chips[i]
    if (!hit) continue
    const age = t - hit.at
    if (age > 2.4) break
    if (age < 0) continue
    p.ear = Math.max(p.ear, between(age, 0.04, 0.16, 0.46, 0.82))
    const look = between(age, 0.21, 0.57, 1.5, 2.4)
    if (look > listen) {
      listen = look
      turn = Math.atan2(hit.pan * 2 - mix(p.along, -0.35, p.table), mix(1.9, 1.1, p.table))
    }
  }
  p.held = 0
  for (let i = stops.length - 1; i >= 0; i--) {
    const stop = stops[i]
    if (!stop) continue
    if (stop.at > t) continue
    if (washing(stop.at) > 0.5) {
      p.held = 1 - ease((t - stop.until) / 0.52)
    }
    break
  }
  const awake = Math.max(p.viewer, p.window, away, listen, p.held, moving, playing)
  p.back = ease((quiet - 598) / 2) * (1 - awake) * (1 - p.table)
  p.stand = Math.max(
    moving,
    p.window,
    p.stretch,
    between(s, 31, 32.2, 38, 39.3) * (1 - Math.max(p.held, p.back)),
  )
  p.loaf =
    Math.max(between(s, 22, 23.6, 28, 30), between(s, 43, 45, 67, 69), p.back) *
    (1 - Math.max(p.stand, p.held, playing)) *
    (1 - p.table)
  p.sleep = Math.max(between(s, 49, 51, 63, 66), p.back) * (1 - awake) * (1 - p.table)
  p.wash = Math.max(washing(t), p.held) * (1 - Math.max(p.stand, p.back))
  p.sit = 1 - p.loaf - p.stand
  p.lick = p.wash * (1 - awake) * (0.5 + 0.5 * Math.cos((TAU * t) / 0.79))
  p.breath = Math.sin(TAU * (t / 3.1 + chance(seed, 0)))
  const n = Math.floor(t / 8)
  const tip = t - n * 8 - 2 - 3 * chance(seed + 3, n)
  p.flick = Math.sin(7 * tip) * between(tip, 0, 0.18, 0.39, 0.86)
  const blink = (t % 6) - 1 - 3.4 * chance(seed + 4, Math.floor(t / 6))
  p.lid = Math.max(
    p.sleep,
    between(blink, 0, 0.34, 0.48, 0.99) * (1 - awake),
    p.viewer * 0.24,
    0.56 * p.lick,
  )
  const idle = 1.08 + 0.16 * Math.sin(t * 0.74 + seed) - 0.83 * moving
  const wash = p.wash * (1 - Math.max(p.held, listen))
  // On the sill he has the room to one side of him, and at the table all of it before him.
  const about = 0.62 * Math.sin(t * 0.53 + seed) + 0.2 * Math.sin(t * 1.31)
  const [here, room] = [mix(idle, about * (1 - moving), p.table), (Math.PI / 2) * (1 - p.table)]
  p.yaw = mix(mix(here, mix(0.54, 0.2, p.table), wash), p.bar ? 0.26 : room + turn, listen)
  p.yaw = mix(p.yaw, mix(-0.36, -1.1, p.table), away)
  p.yaw = mix(
    p.yaw,
    (p.bar ? -0.42 : -0.81) - 0.85 * ease((since + 4) / 12) + 0.4 * p.table,
    p.window,
  )
  p.pitch = mix(-0.09 + wash * (0.6 + 0.32 * p.lick) + 0.35 * p.sleep, 0.23, listen)
  p.pitch = mix(p.pitch, -0.18, Math.max(away, p.window))
  p.ear *= 1 - p.window
  // At the snow his head goes after each flake; over the glass, down to it, and after it when it goes.
  p.yaw = mix(p.yaw, 0.5 * (p.bat[1] - p.bat[0]) + 0.22 * Math.sin(t * 1.7), p.turned)
  p.pitch = mix(p.pitch, -0.42 + 0.2 * (p.bat[0] + p.bat[1]), p.turned)
  p.yaw = mix(p.yaw, 0.42, minding)
  p.pitch = mix(p.pitch, p.fell > 0 ? 0.75 : 0.5, minding)
  p.pitch = mix(p.pitch, -0.3, p.stretch)
  // Down at the cork from side to side, and up after it.
  p.yaw = mix(p.yaw, 0.34 * p.cork.x, corking)
  p.pitch = mix(p.pitch, 0.5 - 0.95 * p.cork.up, corking)
  return p
}
