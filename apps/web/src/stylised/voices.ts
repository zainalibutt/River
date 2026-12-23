/**
 * The small noises of a card table, made in the browser.
 *
 * Clay on clay, chips dragged over felt, a card's edge, knuckles on the rail: each is a few
 * bursts of filtered noise or a short ring, shaped by how long the thing it belongs to takes.
 * Cards are soft: everything they touch is thick cloth, so what is heard is the cloth.
 * A recording has one length; a push has whatever length the arm gave it.
 */

export type Voice =
  | 'click'
  | 'slide'
  | 'rattle'
  | 'settle'
  | 'knock'
  | 'land'
  | 'whisk'
  | 'scrape'
  | 'flick'
  | 'glide'
  | 'chip'
  | 'spin'
  | 'snap'
  | 'turn'
  | 'thump'
  | 'edge'
  | 'fall'
  | 'cloth'
  | 'creak'

export interface Sounding {
  volume: number
  /** -1 the viewer's left, 1 their right. */
  pan: number
  /** For the voices that last as long as something does. */
  length: number
  /** The same one twice is the same sound twice; different ones differ a little. */
  seed: number
}

/** Brings the voices level with the game's recordings, which are cut much hotter. */
const LOUD = 3

const hiss = new WeakMap<BaseAudioContext, AudioBuffer>()
function noise(context: BaseAudioContext): AudioBuffer {
  const made = hiss.get(context)
  if (made !== undefined) return made
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  hiss.set(context, buffer)
  return buffer
}

const wander = (seed: number, n: number) => {
  const x = Math.sin(seed * 91.7 + n * 47.3) * 9631.7
  return x - Math.floor(x)
}

/** Plays one voice at a moment on the context's own clock. */
export function sound(
  context: BaseAudioContext,
  out: AudioNode,
  voice: Voice,
  at: number,
  { volume, pan, length, seed }: Sounding,
): void {
  const place = context.createStereoPanner()
  place.pan.value = Math.max(-0.7, Math.min(0.7, pan))
  const level = context.createGain()
  level.gain.value = volume * LOUD
  level.connect(place).connect(out)

  /** Noise through one band, up in a moment and gone in `fall` seconds. */
  const burst = (
    when: number,
    pitch: number,
    q: number,
    peak: number,
    fall: number,
    rise = 0.001,
  ) => {
    const source = context.createBufferSource()
    source.buffer = noise(context)
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = pitch
    band.Q.value = q
    const shape = context.createGain()
    shape.gain.setValueAtTime(0, when)
    shape.gain.linearRampToValueAtTime(peak, when + rise)
    shape.gain.exponentialRampToValueAtTime(0.0008, when + rise + fall)
    source.connect(band).connect(shape).connect(level)
    source.start(when, wander(seed, when) * 1.5)
    source.stop(when + rise + fall + 0.02)
    return { source, band, shape }
  }
  /** A struck thing's own note. */
  const ring = (
    when: number,
    pitch: number,
    peak: number,
    fall: number,
    drop = 1,
    rise = 0.0015,
  ) => {
    const source = context.createOscillator()
    source.frequency.setValueAtTime(pitch, when)
    source.frequency.exponentialRampToValueAtTime(pitch * drop, when + fall)
    const shape = context.createGain()
    shape.gain.setValueAtTime(0, when)
    shape.gain.linearRampToValueAtTime(peak, when + rise)
    shape.gain.exponentialRampToValueAtTime(0.0008, when + fall)
    source.connect(shape).connect(level)
    source.start(when)
    source.stop(when + fall + 0.02)
  }
  /**
   * Two clay chips meeting: a tick, the notes of a small thick disc, which do not agree with each
   * other, and under them the dull weight of it. No two chips are quite the same.
   */
  const clay = (when: number, n: number, hard: number) => {
    const size = 0.86 + 0.3 * wander(seed, n)
    burst(when, 4300 + 1500 * wander(seed + 1, n), 0.9, 0.42 * hard, 0.011, 0.0006)
    for (const [mode, share, falls] of [
      [1980, 0.1, 0.05],
      [3240, 0.12, 0.036],
      [4710, 0.07, 0.026],
      [6900, 0.03, 0.015],
    ] as const)
      ring(when, mode * size, share * hard * (0.7 + 0.6 * wander(seed + mode, n)), falls)
    ring(when, 330 * size, 0.1 * hard, 0.03, 0.8)
  }

  /**
   * A card, or a hand with one under it, coming down on deep cloth: no edge to the front of it, a low
   * push as the padding gives, the nap brushed flat, and last and least the paper.
   */
  const suede = (when: number, deep: number) => {
    const size = 0.92 + 0.16 * wander(seed, 11)
    ring(when, (132 - 26 * deep) * size, 0.3 + 0.16 * deep, 0.1 + 0.07 * deep, 0.6, 0.006)
    ring(when, (236 - 34 * deep) * size, 0.13, 0.06 + 0.02 * deep, 0.72, 0.005)
    burst(when, 290 * size, 0.55, 0.5 + 0.12 * deep, 0.06 + 0.03 * deep, 0.007)
    burst(when + 0.004, 980 * size, 0.5, 0.13, 0.085, 0.012)
    burst(when + 0.003, 3100, 0.7, 0.05, 0.02, 0.003)
  }

  let last = length
  switch (voice) {
    case 'scrape':
      // Brass feet over carpet: low, dull, and a creak as the weight comes off or goes on.
      burst(at, 190, 0.8, 0.5, length * 0.6, length * 0.4)
      burst(at + length * 0.1, 520, 1.6, 0.16, length * 0.5, length * 0.35)
      burst(at + length * 0.75, 1250, 14, 0.1, 0.16, 0.05)
      break
    case 'click':
      clay(at, 0, 1)
      burst(at, 420, 1, 0.35, 0.03)
      last = 0.1
      break
    case 'chip':
      // One of many, landing on the others.
      clay(at, 0, 1)
      last = 0.1
      break
    case 'spin': {
      // The last one rings round its edge as it lies down: quicker, lower and softer until it is flat.
      const taps = 9
      for (let n = 0; n < taps; n++) {
        const s = 1 - (1 - n / taps) ** (1 / 0.55)
        clay(at + length * s, n, 0.6 * (1 - n / taps) ** 0.8 * (0.75 + 0.4 * wander(seed + 5, n)))
      }
      break
    }
    case 'snap':
      // A bent card let go: flat all at once, with the cloth under it to take the edge off.
      burst(at, 1900, 0.8, 0.13, 0.02, 0.004)
      burst(at + 0.007, 3400, 0.7, 0.11, 0.016, 0.002)
      suede(at + 0.007, 0.25)
      last = 0.2
      break
    case 'turn': {
      // Over it goes: the paper bends, a breath of air comes out from under it, and it is face up.
      const { band } = burst(at, 1500, 0.8, 0.2, length * 0.55, length * 0.45)
      band.frequency.setValueAtTime(1250, at)
      band.frequency.linearRampToValueAtTime(2700, at + length)
      burst(at + length * 0.3, 620, 0.7, 0.14, length * 0.6, length * 0.3)
      last = length * 1.1
      break
    }
    case 'cloth': {
      // A sleeve and a back against velvet, in two strokes, neither with an edge to it.
      const stroke = (when: number, long: number, peak: number) => {
        burst(when, 900 + 350 * wander(seed, 1), 0.6, peak, long * 0.6, long * 0.4)
        burst(when, 2700, 0.7, peak * 0.35, long * 0.5, long * 0.45)
      }
      stroke(at, length * 0.55, 0.3)
      stroke(at + length * 0.42, length * 0.58, 0.2)
      break
    }
    case 'creak': {
      // The frame of a chair taking somebody's weight: a dry, narrow note that slips twice.
      const pitch = 330 + 190 * wander(seed, 2)
      for (const [after, note, peak] of [
        [0, 1, 0.5],
        [length * 0.45, 0.88, 0.32],
      ] as const) {
        const { band } = burst(at + after, pitch * note, 20, peak, length * 0.4, length * 0.16)
        band.frequency.setValueAtTime(pitch * note, at + after)
        band.frequency.linearRampToValueAtTime(pitch * note * 0.86, at + after + length * 0.5)
      }
      break
    }
    case 'slide': {
      // Loudest while the chips are going fastest, a little past the middle of the push.
      const drag = (pitch: number, q: number, peak: number) => {
        const { band, shape } = burst(at, pitch, q, 0.001, length)
        shape.gain.cancelScheduledValues(at)
        shape.gain.setValueAtTime(0.0001, at)
        shape.gain.linearRampToValueAtTime(peak, at + length * 0.42)
        shape.gain.linearRampToValueAtTime(peak * 0.7, at + length * 0.66)
        shape.gain.linearRampToValueAtTime(0.0001, at + length)
        band.frequency.setValueAtTime(pitch * 0.8, at)
        band.frequency.linearRampToValueAtTime(pitch * 1.25, at + length * 0.45)
        band.frequency.linearRampToValueAtTime(pitch * 0.7, at + length)
      }
      drag(720, 0.7, 0.5)
      drag(2400, 0.9, 0.12)
      break
    }
    case 'rattle': {
      let when = at
      for (let n = 0; when < at + length && n < 40; n++) {
        const through = (when - at) / length
        clay(
          when,
          n,
          (0.25 + 0.5 * wander(seed + 2, n)) * Math.sin(Math.PI * Math.min(1, through + 0.12)),
        )
        when += 0.022 + 0.05 * wander(seed + 3, n)
      }
      break
    }
    case 'settle':
      for (const [n, gap] of [0, 0.034, 0.082].entries())
        clay(at + gap, n, [0.9, 0.55, 0.3][n] ?? 0.3)
      last = 0.2
      break
    case 'knock':
      ring(at, 210, 0.3, 0.09, 0.72)
      burst(at, 950, 1.2, 0.6, 0.032)
      last = 0.15
      break
    case 'land':
      suede(at, 0)
      last = 0.25
      break
    case 'thump':
      // The same with a palm behind it.
      suede(at, 1)
      last = 0.35
      break
    case 'edge': {
      // One of a riffle, let go by a thumb: the corner of a card on the corner of another, and hardly that.
      const size = 0.85 + 0.3 * wander(seed, 3)
      burst(at, 2100 * size, 1, 0.3, 0.011, 0.0012)
      burst(at + 0.001, 820 * size, 0.8, 0.24, 0.02, 0.002)
      last = 0.05
      break
    }
    case 'fall': {
      // The bridge let down: a breath of air pressed out from between them, lower as it empties.
      const { band } = burst(at, 1500, 0.6, 0.2, length * 0.8, length * 0.2)
      band.frequency.setValueAtTime(2100, at)
      band.frequency.exponentialRampToValueAtTime(620, at + length)
      burst(at + length * 0.1, 420, 0.6, 0.16, length * 0.85, length * 0.35)
      last = length * 1.2
      break
    }
    case 'flick': {
      // Off the pack under a thumb: a soft brush of paper, and away.
      burst(at, 1700, 0.8, 0.17, 0.028, 0.014)
      burst(at + 0.02, 3300, 0.7, 0.14, 0.02, 0.004)
      last = 0.12
      break
    }
    case 'glide': {
      // Over the nap of the felt, slowing as it goes.
      const { band } = burst(at, 1500, 0.6, 0.15, length * 0.7, length * 0.3)
      band.frequency.setValueAtTime(1900, at)
      band.frequency.linearRampToValueAtTime(900, at + length)
      const under = burst(at, 520, 0.7, 0.13, length * 0.6, length * 0.35)
      under.band.frequency.setValueAtTime(640, at)
      under.band.frequency.linearRampToValueAtTime(360, at + length)
      last = length * 1.1
      break
    }
    case 'whisk': {
      const { band } = burst(at, 1200, 0.8, 0.34, length, length * 0.4)
      band.frequency.setValueAtTime(1000, at)
      band.frequency.exponentialRampToValueAtTime(2900, at + length * 0.6)
      last = length * 1.4
      break
    }
  }
  // Nothing is left hanging off the master once it has been heard.
  if ('close' in context)
    setTimeout(() => place.disconnect(), (at - context.currentTime + last + 0.4) * 1000)
}
