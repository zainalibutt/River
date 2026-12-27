/**
 * The other people on the train, a long way down the carriage and never a word of it to be made out.
 *
 * Nobody was recorded. Each voice is a throat and a mouth worked out a sample at a time: a pitch that
 * leans on some syllables and sinks through the sentence, a mouth that opens and closes on it, breath,
 * and the stops and hisses in between, all drawn by chance. What makes it sound like talk is the
 * manners: they take turns, wait, agree under their breath, and now and then somebody laughs.
 *
 * It knows the time and how hushed the room is, and nothing about the cards.
 */

export interface Speaker {
  /** Which of the tables they are at: people only answer their own. */
  table: number
  /** Hertz, where the voice sits when it is not doing anything. */
  pitch: number
  /** How far it goes up and down, as a share of that. */
  lively: number
  /** The length of the throat against a grown man's: smaller is longer, and darker. */
  mouth: number
  /** How much air there is in it. */
  breath: number
  /** Syllables a second. */
  pace: number
  /** Where they are heard from, -1 to 1, and how loud they are by the time they get here. */
  pan: number
  near: number
}

/** Two at the bar and whoever pours for them, three across the aisle, two far down on the other side. */
export const SPEAKERS: readonly Speaker[] = [
  { table: 0, pitch: 108, lively: 0.2, mouth: 0.98, breath: 0.2, pace: 4.5, pan: -0.14, near: 1 },
  {
    table: 0,
    pitch: 192,
    lively: 0.24,
    mouth: 1.16,
    breath: 0.34,
    pace: 4.9,
    pan: 0.06,
    near: 0.9,
  },
  {
    table: 0,
    pitch: 91,
    lively: 0.13,
    mouth: 0.93,
    breath: 0.24,
    pace: 3.9,
    pan: -0.02,
    near: 0.75,
  },
  {
    table: 1,
    pitch: 121,
    lively: 0.26,
    mouth: 1.02,
    breath: 0.18,
    pace: 5.1,
    pan: -0.62,
    near: 0.85,
  },
  {
    table: 1,
    pitch: 209,
    lively: 0.22,
    mouth: 1.19,
    breath: 0.4,
    pace: 4.6,
    pan: -0.5,
    near: 0.75,
  },
  { table: 1, pitch: 98, lively: 0.17, mouth: 0.95, breath: 0.22, pace: 4.1, pan: -0.7, near: 0.8 },
  { table: 2, pitch: 176, lively: 0.2, mouth: 1.13, breath: 0.36, pace: 4.4, pan: 0.6, near: 0.72 },
  {
    table: 2,
    pitch: 114,
    lively: 0.18,
    mouth: 0.99,
    breath: 0.26,
    pace: 4.3,
    pan: 0.52,
    near: 0.72,
  },
]

export type Said = 'says' | 'agrees' | 'laughs'
export interface Line {
  at: number
  who: number
  said: Said
  /** Seconds. */
  long: number
  loud: number
  seed: number
}

/** Chance that can be asked for again: the same number in, the same evening out. */
export function dice(seed: number): () => number {
  let s = Math.floor(seed * 4294967296) >>> 0 || 1
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), s | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * How busy the room is at a moment, 0 to 1. Three slow tides that never come round together, so there
 * are spells when everybody is talking and spells when hardly anybody is.
 */
export function bustle(t: number, seed: number): number {
  const tide = (every: number, n: number) =>
    Math.sin((t / every + ((seed * (n * 7.31 + 1)) % 1)) * Math.PI * 2)
  const x = 0.5 + 0.27 * tide(47, 1) + 0.2 * tide(83.3, 2) + 0.16 * tide(29.7, 3)
  return Math.min(1, Math.max(0, x))
}

/**
 * Everybody's evening. Asked for a stretch at a time, in order, it says who speaks when; `busy` is how
 * busy the room is at a moment and `hush` how far it has gone quiet, both 0 to 1.
 */
export function company(
  seed: number,
  from = 0,
): (until: number, busy: (t: number) => number, hush: number) => Line[] {
  const roll = dice(seed)
  const tables = [...new Set(SPEAKERS.map(({ table }) => table))].map((table) => ({
    who: SPEAKERS.flatMap((one, i) => (one.table === table ? [i] : [])),
    next: from + 0.4 + roll() * 2.6,
    // How many turns are left before this lot run out of things to say.
    left: 2 + Math.floor(roll() * 5),
    last: -1,
  }))
  return (until, busy, hush) => {
    const lines: Line[] = []
    for (const table of tables)
      while (table.next < until) {
        const at = table.next
        const alive = busy(at) * (1 - 0.75 * hush)
        if (table.left <= 0) {
          // A lull: longer when the whole room is quiet, and longer still when it is watching.
          table.next = at + (2 + 9 * roll()) * (1.5 - alive) * (1 + 1.5 * hush)
          table.left = 2 + Math.floor(roll() * (3 + 6 * alive))
          continue
        }
        table.left--
        const others = table.who.filter((i) => i !== table.last)
        const who = others[Math.floor(roll() * others.length)] ?? table.who[0] ?? 0
        const amused = hush < 0.3 && roll() < 0.035 + 0.05 * alive
        const long = amused ? 0.9 + 0.8 * roll() : 0.8 + 2.7 * roll() ** 1.3
        const loud = 0.75 + 0.3 * alive + 0.2 * roll() - 0.3 * hush
        lines.push({ at, who, said: amused ? 'laughs' : 'says', long, loud, seed: roll() })
        const heard = table.who.filter((i) => i !== who)
        const other = heard[Math.floor(roll() * heard.length)] ?? who
        // Somebody listening says so, under the end of it; or laughs too, a moment behind.
        if (amused ? roll() < 0.6 : long > 1.6 && roll() < 0.3)
          lines.push({
            at: at + (amused ? 0.25 + 0.3 * roll() : long * (0.6 + 0.3 * roll())),
            who: other,
            said: amused ? 'laughs' : 'agrees',
            long: amused ? 0.7 + 0.6 * roll() : 0.35 + 0.25 * roll(),
            loud: loud * (amused ? 0.8 : 0.6),
            seed: roll(),
          })
        // Goes on after a breath, or leaves it to somebody else.
        table.last = roll() < 0.35 ? -1 : who
        const over = lines.reduce(
          (end, line) => (table.who.includes(line.who) ? Math.max(end, line.at + line.long) : end),
          at,
        )
        table.next = over + 0.18 + 0.9 * roll() ** 2 * (1.6 - alive) + (amused ? 0.5 : 0)
      }
    return lines.sort((a, b) => a.at - b.at)
  }
}

/** Nothing over this gets to the far end of a carriage, so nothing over half of it need be made. */
export const VOICE_RATE = 16000

/** Where the mouth rings for each vowel, in hertz, for a grown man. The slack ones come up most. */
const VOWELS: readonly (readonly [number, number, number])[] = [
  [500, 1450, 2480],
  [520, 1380, 2450],
  [480, 1550, 2500],
  [300, 2200, 2900],
  [400, 1950, 2550],
  [560, 1800, 2500],
  [690, 1650, 2450],
  [710, 1130, 2450],
  [580, 880, 2420],
  [450, 1050, 2300],
  [320, 900, 2250],
  [620, 1200, 2400],
]
type Edge = 'open' | 'stop' | 'hum' | 'hiss' | 'glide'
/** Where the second ring heads as the lips, the tongue's tip or its back close. */
const SHUT = [880, 1720, 2050]

interface Beat {
  from: number
  long: number
  vowel: readonly [number, number, number]
  /** What it opens from, and where the mouth was shut. */
  edge: Edge
  shut: number
  /** Leant on: higher, louder and longer. */
  lean: number
}

/** A sentence's worth of mouth movements, filling `long` seconds. */
function beats(roll: () => number, { pace }: Speaker, long: number): Beat[] {
  const out: Beat[] = []
  let t = 0
  let since = Math.floor(roll() * 2)
  while (t < long - 0.09) {
    const lean = since >= 1 && roll() < 0.3 + 0.25 * since ? 0.65 + 0.35 * roll() : 0
    since = lean > 0 ? 0 : since + 1
    const last = long - t < 0.42
    const span = ((0.72 + 0.4 * roll() + 0.45 * lean) / pace) * (last ? 1.45 : 1)
    const kind = roll()
    const edge: Edge =
      kind < 0.34
        ? 'stop'
        : kind < 0.54
          ? 'hum'
          : kind < 0.72
            ? 'hiss'
            : kind < 0.9
              ? 'glide'
              : 'open'
    out.push({
      from: t,
      long: Math.min(span, long - t),
      vowel: VOWELS[Math.floor(roll() ** (lean > 0 ? 0.8 : 1.7) * VOWELS.length)] ?? [
        500, 1450, 2480,
      ],
      edge,
      shut: SHUT[Math.floor(roll() * 3)] ?? 1720,
      lean,
    })
    t += span
    // Somewhere in a long sentence there is a comma.
    if (t > 0.9 && long - t > 0.7 && roll() < 0.13) t += 0.12 + 0.16 * roll()
  }
  return out
}

/** A laugh is one breath let go in pieces, each lower and softer than the last. */
function chuckle(roll: () => number, long: number): Beat[] {
  const out: Beat[] = []
  const vowel = VOWELS[roll() < 0.6 ? 1 : 11] ?? [520, 1380, 2450]
  for (let t = 0, n = 0; t < long - 0.08; n++) {
    const span = (0.17 + 0.03 * roll()) * (1 + 0.05 * n)
    out.push({
      from: t,
      long: Math.min(span, long - t),
      vowel,
      edge: 'open',
      shut: 1450,
      lean: 0.9,
    })
    t += span
  }
  return out
}

/** One ring of the mouth: what goes in comes out loudest near `hz`. */
class Ring {
  private a = 0
  private b = 0
  private c = 0
  private one = 0
  private two = 0
  tune(hz: number, wide: number) {
    const r = Math.exp((-Math.PI * wide) / VOICE_RATE)
    this.c = -r * r
    this.b = 2 * r * Math.cos((2 * Math.PI * hz) / VOICE_RATE)
    this.a = 1 - this.b - this.c
  }
  pass(x: number): number {
    const y = this.a * x + this.b * this.one + this.c * this.two
    this.two = this.one
    this.one = y
    return y
  }
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))

/** The folds open slowly, shut quickly, and stay shut a while: the mouth rings on the shutting. */
const FOLDS = Float32Array.from({ length: 1025 }, (_, i) => {
  const k = i / 1024
  if (k < 0.42) return 0.5 - 0.5 * Math.cos((Math.PI * k) / 0.42)
  return k < 0.6 ? Math.cos((Math.PI / 2) * ((k - 0.42) / 0.18)) : 0
})

/** One line, as it would be heard beside whoever says it, no louder than 1. The room does the rest. */
export function utter(line: Line): Float32Array<ArrayBuffer> {
  const work = uttering(line)
  for (;;) {
    const { done, value } = work.next()
    if (done === true) return value
  }
}

/** The same, a tenth of a second of it at a time, for whoever has a picture to keep up as well. */
export function* uttering({
  who,
  said,
  long,
  seed,
}: Line): Generator<undefined, Float32Array<ArrayBuffer>> {
  const speaker = SPEAKERS[who] ?? (SPEAKERS[0] as Speaker)
  const roll = dice(seed)
  const laughs = said === 'laughs'
  const agrees = said === 'agrees'
  const all: Beat[] = laughs
    ? chuckle(roll, long)
    : agrees
      ? [{ from: 0, long, vowel: [270, 1100, 2300], edge: 'hum', shut: 1100, lean: 0.3 }]
      : beats(roll, speaker, long)
  const n = Math.ceil((long + 0.12) * VOICE_RATE)
  const out = new Float32Array(n)
  const [low, mid, high, top] = [new Ring(), new Ring(), new Ring(), new Ring()]
  const hiss = new Ring()
  // A question goes up at the end; most things do not.
  const asks = !laughs && roll() < 0.18
  const key = speaker.pitch * (0.95 + 0.14 * roll()) * (laughs ? 1.45 : 1)
  const waver = roll() * 9
  let lip = 0
  let [phase, wobble, was, dull, f1, f2, f3] = [0, 0, 0, 0, 500, 1450, 2480]
  let [sung, air, voiced, breath, tone] = [0, 0, 0, 0, key]
  let at = 0
  // The mouth moves slowly next to the sound it makes: it is asked where it is every four milliseconds.
  const HOLD = 64
  let grit = Math.floor(seed * 1e9) | 1
  for (let i = 0; i < n; i++) {
    if (i % 1600 === 1599) yield
    if (i % HOLD === 0) {
      const t = i / VOICE_RATE
      while (at < all.length - 1 && t >= (all[at + 1]?.from ?? 0)) at++
      const beat = all[at]
      if (beat === undefined) break
      const next = all[at + 1]
      const into = t - beat.from
      const k = into / beat.long
      const through = t / long
      // Opening from whatever it was shut on, and beginning to close on what comes next.
      const shut =
        beat.edge === 'open' ? 0 : 1 - ease(into / (beat.edge === 'glide' ? 0.09 : 0.055))
      const closing = next === undefined || next.edge === 'open' ? 0 : 0.7 * ease((k - 0.68) / 0.32)
      const hum = beat.edge === 'hum' ? 1 - ease((into - 0.045) / 0.03) : 0
      const over = into > beat.long
      const [v1, v2, v3] = beat.vowel
      const to = (vowel: number, edge: number, by: number) => vowel + (edge - vowel) * by
      const w1 = to(to(v1, 260, shut * 0.8), 300, closing * 0.7)
      const w2 = to(to(v2, beat.shut, shut), next?.shut ?? v2, closing * 0.6)
      f1 += 0.28 * (w1 * speaker.mouth - f1)
      f2 += 0.24 * (w2 * speaker.mouth - f2)
      f3 += 0.24 * (v3 * speaker.mouth - f3)
      low.tune(f1, 80 + 70 * hum + 60 * speaker.breath)
      mid.tune(f2, 110 + 90 * hum)
      high.tune(f3, 170)
      top.tune(3400 * speaker.mouth, 260)
      hiss.tune(Math.min(6500, 2500 + beat.shut * 1.1), 1100)
      // Down through the sentence, up on what matters, and off the end of it.
      const lean = beat.lean * Math.sin(Math.PI * clamp(k * 0.85 + 0.12))
      let song = 1.1 - 0.24 * through + speaker.lively * lean
      if (asks) song += 0.34 * ease((through - 0.78) / 0.2)
      else song -= 0.09 * ease((through - 0.82) / 0.18)
      if (laughs) song = 1.12 - 0.38 * through + 0.1 * Math.sin(Math.PI * k)
      if (agrees) song = 0.96 + 0.16 * Math.cos(k * 5.2)
      // No throat holds a note still.
      song +=
        0.012 *
        (Math.sin(t * 12.7 * 6.28 + waver) +
          Math.sin(t * 7.1 * 6.28 + waver * 3) +
          0.8 * Math.sin(t * 4.7 * 6.28))
      tone += 0.3 * (key * song - tone)
      let loud = (0.6 + 0.4 * beat.lean) * (1 - 0.3 * through)
      let wind = speaker.breath
      let spit = 0
      if (beat.edge === 'stop') {
        loud *= ease((into - 0.05) / 0.028)
        spit = into > 0.042 && into < 0.062 ? 0.07 : 0
      } else if (beat.edge === 'hiss') {
        loud *= 0.12 + 0.88 * ease((into - 0.06) / 0.035)
        spit = 0.05 * ease(into / 0.025) * (1 - ease((into - 0.06) / 0.03))
      } else if (hum > 0) loud *= 1 - 0.45 * hum
      loud *= 1 - 0.75 * closing * closing
      if (laughs) {
        loud = Math.sin(Math.PI * clamp(k / 0.62)) ** 0.8 * (1 - 0.62 * through)
        wind = 0.55 + 0.8 * clamp((k - 0.5) * 3)
        if (k > 0.62) loud = 0.1 * (1 - through)
      }
      if (agrees) loud = Math.sin(Math.PI * clamp(k)) ** 0.7
      loud *= over ? 0 : ease((long - t) / 0.09)
      ;[sung, air, breath] = [loud, spit, wind]
      wobble = 1 + 0.011 * (roll() * 2 - 1)
    }
    voiced += 0.012 * (sung - voiced)
    phase += (tone * wobble) / VOICE_RATE
    if (phase >= 1) phase -= 1
    const flow = FOLDS[(phase * 1024) | 0] ?? 0
    const push = (flow - was) * 6
    was = flow
    grit = (Math.imul(grit, 1664525) + 1013904223) | 0
    const rush = grit / 2147483648
    // Quiet voices are duller as well as quieter.
    dull += (0.55 + 0.4 * voiced) * (push + rush * breath * 0.1 * (0.25 + flow) - dull)
    // The lips throw the higher half of it further than the lower.
    const lips = dull * voiced
    out[i] = top.pass(high.pass(mid.pass(low.pass(lips - 0.62 * lip)))) + hiss.pass(rush * air)
    lip = lips
  }
  let peak = 0
  for (const x of out) peak = Math.max(peak, Math.abs(x))
  if (peak > 0) for (let i = 0; i < n; i++) out[i] = ((out[i] ?? 0) / peak) * 0.9
  return out
}
