/**
 * The small noises of a card table, made in the browser.
 *
 * Clay on clay, chips dragged over felt, a card's edge, knuckles on the rail: each is a few
 * bursts of filtered noise or a short ring, shaped by how long the thing it belongs to takes.
 * A recording has one length; a push has whatever length the arm gave it.
 */

export type Voice = 'click' | 'slide' | 'rattle' | 'settle' | 'knock' | 'land' | 'whisk' | 'scrape'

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
  /** Two clay chips meeting: a tick, and two short notes that do not agree with each other. */
  const clay = (when: number, n: number, hard: number) => {
    const pitch = 2500 + 1300 * wander(seed, n)
    burst(when, 3600 + 900 * wander(seed + 1, n), 1.2, 0.5 * hard, 0.018)
    ring(when, pitch, 0.13 * hard, 0.04)
    ring(when, pitch * 1.47, 0.07 * hard, 0.026)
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
      ring(at, 165, 0.2, 0.05, 0.8)
      burst(at, 2100, 0.8, 0.4, 0.032)
      last = 0.1
      break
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
