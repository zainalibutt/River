/**
 * The small noises of a card table, made in the browser.
 *
 * Clay on clay, chips dragged over felt, a card's edge, knuckles on the rail: each is a few
 * bursts of filtered noise or a short ring, shaped by how long the thing it belongs to takes.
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
  const ring = (when: number, pitch: number, peak: number, fall: number, drop = 1) => {
    const source = context.createOscillator()
    source.frequency.setValueAtTime(pitch, when)
    source.frequency.exponentialRampToValueAtTime(pitch * drop, when + fall)
    const shape = context.createGain()
    shape.gain.setValueAtTime(0, when)
    shape.gain.linearRampToValueAtTime(peak, when + 0.0015)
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
      // A bent card let go: its edge leaves the finger, and the whole of it is flat at once.
      burst(at, 2600, 0.9, 0.3, 0.012)
      burst(at + 0.006, 6200, 0.8, 0.34, 0.01, 0.0005)
      ring(at + 0.006, 240, 0.12, 0.035, 0.75)
      last = 0.08
      break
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
      // A card on cloth: the flat of it, the air going out from under, and the felt taking it.
      ring(at, 150, 0.2, 0.06, 0.75)
      burst(at, 2100, 0.8, 0.34, 0.026)
      burst(at + 0.004, 5200, 0.7, 0.1, 0.05)
      burst(at + 0.012, 700, 0.8, 0.12, 0.06)
      last = 0.14
      break
    case 'flick': {
      // Off the pack under a thumb: the edge catches, lets go, and springs flat.
      burst(at, 3100, 1.4, 0.24, 0.02, 0.012)
      burst(at + 0.022, 5600, 0.8, 0.5, 0.014, 0.0006)
      ring(at + 0.022, 880, 0.05, 0.02, 0.7)
      burst(at + 0.036, 2500, 1, 0.2, 0.03)
      last = 0.12
      break
    }
    case 'glide': {
      // Low over the felt, turning as it goes.
      const { band } = burst(at, 3400, 0.8, 0.16, length * 0.7, length * 0.3)
      band.frequency.setValueAtTime(4600, at)
      band.frequency.linearRampToValueAtTime(2300, at + length)
      const flutter = burst(at, 1500, 2.4, 0.07, length * 0.6, length * 0.35)
      flutter.band.frequency.setValueAtTime(1900, at)
      flutter.band.frequency.linearRampToValueAtTime(1200, at + length)
      last = length * 1.1
      break
    }
    case 'whisk': {
      const { band } = burst(at, 1400, 1.1, 0.4, length, length * 0.35)
      band.frequency.setValueAtTime(1300, at)
      band.frequency.exponentialRampToValueAtTime(4800, at + length * 0.6)
      last = length * 1.4
      break
    }
  }
  // Nothing is left hanging off the master once it has been heard.
  if ('close' in context)
    setTimeout(() => place.disconnect(), (at - context.currentTime + last + 0.4) * 1000)
}
