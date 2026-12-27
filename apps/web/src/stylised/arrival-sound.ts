/**
 * What the way in sounds like: the wind over the valley, a whistle a long way off, the engine going by
 * close enough to feel, and then the glass, which shuts all of it out.
 */

import { room } from './acoustics'

/** The moments of the shot that can be heard, in seconds along it. */
export interface Heard {
  /** When the engine is beside the camera, and when the camera goes through the glass. */
  pass: number
  through: number
  end: number
}

/** Puts the whole of it on the context's clock from `from`. Returns a function that shuts it off. */
export function soundArrival(
  context: BaseAudioContext,
  out: AudioNode,
  from: number,
  { pass, through, end }: Heard,
): () => void {
  const outside = context.createBiquadFilter()
  outside.type = 'lowpass'
  outside.frequency.setValueAtTime(9000, from)
  outside.frequency.setValueAtTime(9000, from + through - 0.12)
  outside.frequency.exponentialRampToValueAtTime(260, from + through + 0.3)
  const level = context.createGain()
  level.gain.setValueAtTime(0, from)
  level.gain.linearRampToValueAtTime(1, from + 1.4)
  level.gain.setValueAtTime(1, from + through - 0.1)
  level.gain.linearRampToValueAtTime(0.3, from + through + 0.35)
  level.gain.linearRampToValueAtTime(0, from + end)
  outside.connect(level).connect(out)

  const buffer = context.createBuffer(2, context.sampleRate * 3, context.sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const until = from + end + 0.1
  const air = (type: BiquadFilterType, pitch: number, q: number) => {
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const band = context.createBiquadFilter()
    band.type = type
    band.frequency.value = pitch
    band.Q.value = q
    const loud = context.createGain()
    loud.gain.value = 0
    source.connect(band).connect(loud).connect(outside)
    source.start(from, (pitch % 100) / 50)
    source.stop(until)
    return { band, loud }
  }
  const move = (param: AudioParam, points: readonly (readonly [number, number])[]) => {
    for (const [i, [t, value]] of points.entries())
      if (i === 0) param.setValueAtTime(value, from + t)
      else param.linearRampToValueAtTime(value, from + t)
  }

  // The wind: two gusts that rise and fall against each other, and a roar as the train comes close.
  const wind = air('bandpass', 420, 0.8)
  move(wind.band.frequency, [[0, 360], [1.8, 620], [3.4, 420], [pass, 900], [pass + 2, 560], [through, 760]]) // biome-ignore format: one line
  move(wind.loud.gain, [[0, 0.1], [1.8, 0.2], [3.4, 0.12], [pass, 0.24], [pass + 2, 0.18], [through, 0.3]]) // biome-ignore format: one line
  const whine = air('bandpass', 1500, 9)
  move(whine.band.frequency, [[0, 1200], [2.2, 1750], [4, 1300], [pass + 1, 2100], [through, 1700]]) // biome-ignore format: one line
  move(whine.loud.gain, [
    [0, 0.03],
    [2.2, 0.08],
    [4, 0.03],
    [pass + 1, 0.07],
    [through, 0.05],
  ])
  const roar = air('lowpass', 170, 0.7)
  move(roar.loud.gain, [
    [0, 0.1],
    [3, 0.35],
    [pass, 1.5],
    [pass + 1.6, 0.8],
    [through, 0.9],
  ])

  /** One breath out of the chimney. */
  const chuff = (when: number, loud: number, bright: number) => {
    const source = context.createBufferSource()
    source.buffer = buffer
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.setValueAtTime(300 + 900 * bright, when)
    band.frequency.exponentialRampToValueAtTime(190 + 260 * bright, when + 0.15)
    band.Q.value = 0.7
    const shape = context.createGain()
    shape.gain.setValueAtTime(0, when)
    shape.gain.linearRampToValueAtTime(loud, when + 0.012)
    shape.gain.exponentialRampToValueAtTime(0.001, when + 0.19)
    source.connect(band).connect(shape).connect(outside)
    source.start(when, (when * 0.37) % 2)
    source.stop(when + 0.21)
  }
  // Four to a turn of the wheels, the first of each four the heaviest, nearest as it goes by.
  for (let t = 0.15, n = 0; t < through; t += 0.19, n++) {
    const near = Math.exp(-(((t - pass) / 1.5) ** 2))
    chuff(from + t, (0.1 + 0.95 * near) * (n % 4 === 0 ? 1 : 0.68), 0.2 + 0.8 * near)
  }

  // The whistle: a chord of steam, let go twice, with the valley giving it back.
  const whistle = (at: number, long: number) => {
    const steam = context.createGain()
    const when = from + at
    steam.gain.setValueAtTime(0, when)
    steam.gain.linearRampToValueAtTime(0.055, when + 0.09)
    steam.gain.setValueAtTime(0.05, when + long - 0.08)
    steam.gain.exponentialRampToValueAtTime(0.0008, when + long + 0.45)
    for (const [pitch, share] of [
      [466, 1],
      [554, 0.85],
      [698, 0.7],
      [831, 0.5],
    ] as const) {
      const pipe = context.createOscillator()
      pipe.type = 'triangle'
      pipe.frequency.setValueAtTime(pitch * 0.94, when)
      pipe.frequency.exponentialRampToValueAtTime(pitch, when + 0.12)
      pipe.frequency.setValueAtTime(pitch, when + long - 0.05)
      pipe.frequency.exponentialRampToValueAtTime(pitch * 0.92, when + long + 0.4)
      const part = context.createGain()
      part.gain.value = share
      pipe.connect(part).connect(steam)
      pipe.start(when)
      pipe.stop(when + long + 0.5)
    }
    steam.connect(outside)
    let echo: AudioNode = steam
    for (const [late, left] of [
      [0.43, 0.42],
      [0.61, 0.34],
    ] as const) {
      const delay = context.createDelay(1)
      delay.delayTime.value = late
      const far = context.createBiquadFilter()
      far.type = 'lowpass'
      far.frequency.value = 900
      const less = context.createGain()
      less.gain.value = left
      echo.connect(delay).connect(far).connect(less)
      less.connect(outside)
      echo = less
    }
  }
  whistle(1.05, 0.42)
  whistle(1.72, 1.15)

  // Carriage after carriage, two knocks to a joint, once the engine is past.
  for (let t = pass + 0.55, n = 0; t < through; t += n % 2 === 0 ? 0.11 : 0.3, n++) {
    const when = from + t
    const hit = context.createBufferSource()
    hit.buffer = buffer
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 230 + (n % 2) * 40
    band.Q.value = 3.2
    const shape = context.createGain()
    shape.gain.setValueAtTime(0, when)
    shape.gain.linearRampToValueAtTime(1.5, when + 0.005)
    shape.gain.exponentialRampToValueAtTime(0.001, when + 0.15)
    hit.connect(band).connect(shape).connect(outside)
    hit.start(when, (n * 0.31) % 2)
    hit.stop(when + 0.17)
  }

  // And the glass, which is only a change of air: a soft thump, and it is a room again.
  const thump = context.createOscillator()
  const soft = context.createGain()
  const when = from + through - 0.03
  thump.frequency.setValueAtTime(120, when)
  thump.frequency.exponentialRampToValueAtTime(46, when + 0.22)
  soft.gain.setValueAtTime(0, when)
  soft.gain.linearRampToValueAtTime(0.4, when + 0.015)
  soft.gain.exponentialRampToValueAtTime(0.001, when + 0.4)
  thump.connect(soft).connect(room(context, out).near)
  thump.start(when)
  thump.stop(when + 0.45)

  return () => {
    const now = context.currentTime
    for (const gain of [level.gain, soft.gain]) {
      gain.cancelScheduledValues(now)
      gain.setTargetAtTime(0, now, 0.12)
    }
    setTimeout(() => {
      level.disconnect()
      soft.disconnect()
    }, 900)
  }
}
