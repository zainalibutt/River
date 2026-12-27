/**
 * What a tunnel does to the ears: the air is pushed in at the mouth, the wheels come back off the walls,
 * each lamp goes by with a breath, and then all of it is let go. A low bell when there is somebody
 * behind the chair, and one that answers it when the hat is lifted.
 */

import { APART_BY, BELLS_AT, MOUTH, TUNNEL } from './tunnel'

const LOUD = 0.5

function rumble(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(2, context.sampleRate * 3, context.sampleRate)
  for (const side of [0, 1]) {
    const out = buffer.getChannelData(side)
    let low = 0
    for (let i = 0; i < out.length; i++) {
      low = 0.985 * low + 0.12 * (Math.random() * 2 - 1)
      // The end runs into the beginning, so that it goes round without a seam.
      const seam = Math.min(1, i / 4000, (out.length - i) / 4000)
      out[i] = low * Math.sqrt(seam)
    }
  }
  return buffer
}

/** Plays one tunnel, from the moment its mouth comes; returns how to stop it. */
export function under(context: BaseAudioContext, out: AudioNode, calm: boolean): () => void {
  const at = context.currentTime + 0.03
  const end = at + TUNNEL
  const bus = context.createGain()
  bus.gain.value = LOUD
  bus.connect(out)
  const all: AudioScheduledSourceNode[] = []
  const run = <T extends AudioScheduledSourceNode>(node: T, from: number, to: number): T => {
    node.start(from)
    node.stop(to)
    all.push(node)
    return node
  }

  const noise = context.createBufferSource()
  noise.buffer = rumble(context)
  noise.loop = true
  // The wheels off the walls: the roar itself, and what a brick tube makes of it.
  const roar = context.createGain()
  roar.gain.setValueAtTime(0, at)
  roar.gain.linearRampToValueAtTime(0.95, at + MOUTH)
  roar.gain.setTargetAtTime(0.42, at + MOUTH, 0.9)
  roar.gain.setValueAtTime(0.42, end - MOUTH)
  roar.gain.linearRampToValueAtTime(0, end + 0.12)
  for (const [hertz, sharp, much] of [
    [92, 1.2, 1],
    [187, 5, 0.7],
    [311, 8, 0.4],
    [640, 2, 0.12],
  ] as const) {
    // biome-ignore format: a table
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = hertz
    band.Q.value = sharp
    const level = context.createGain()
    level.gain.value = much
    noise.connect(band).connect(level).connect(roar)
  }
  roar.connect(bus)
  run(noise, at, end + 0.4)

  // The push of the air at the mouth, and its letting go.
  const push = (when: number, from: number, to: number, much: number) => {
    const thump = context.createOscillator()
    thump.frequency.setValueAtTime(from, when)
    thump.frequency.exponentialRampToValueAtTime(to, when + 0.35)
    const level = context.createGain()
    level.gain.setValueAtTime(0, when)
    level.gain.linearRampToValueAtTime(much, when + 0.02)
    level.gain.exponentialRampToValueAtTime(0.001, when + 0.6)
    thump.connect(level).connect(bus)
    run(thump, when, when + 0.65)
  }
  push(at + 0.1, 74, 34, 0.9)
  push(end - 0.1, 48, 82, 0.4)

  if (!calm)
    for (let t = 1; t < TUNNEL - 1; t += APART_BY) {
      const breath = context.createBufferSource()
      breath.buffer = noise.buffer
      const band = context.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = 1.6
      band.frequency.setValueAtTime(420, at + t - 0.08)
      band.frequency.linearRampToValueAtTime(1150, at + t + 0.2)
      band.frequency.linearRampToValueAtTime(300, at + t + 0.55)
      const level = context.createGain()
      level.gain.setValueAtTime(0, at + t - 0.08)
      level.gain.linearRampToValueAtTime(1.3, at + t + 0.2)
      level.gain.linearRampToValueAtTime(0, at + t + 0.55)
      const side = context.createStereoPanner()
      side.pan.setValueAtTime(0.7, at + t - 0.08)
      side.pan.linearRampToValueAtTime(-0.7, at + t + 0.5)
      breath.connect(band).connect(level).connect(side).connect(bus)
      run(breath, at + t - 0.08, at + t + 0.6)
    }

  for (const [when, hertz] of BELLS_AT)
    for (const [part, much, long] of [
      [1, 0.16, 5],
      [2.76, 0.07, 2.6],
      [5.4, 0.03, 1.2],
    ] as const) {
      // biome-ignore format: a table
      const bell = context.createOscillator()
      bell.frequency.value = hertz * part
      const level = context.createGain()
      level.gain.setValueAtTime(0, at + when)
      level.gain.linearRampToValueAtTime(much, at + when + 0.012)
      level.gain.exponentialRampToValueAtTime(0.0004, at + when + long)
      bell.connect(level).connect(bus)
      run(bell, at + when, at + when + long)
    }
  const timer = setTimeout(() => bus.disconnect(), (TUNNEL + 4) * 1000)
  return () => {
    clearTimeout(timer)
    for (const node of all) {
      try {
        node.stop()
      } catch {
        // Over already.
      }
    }
    bus.disconnect()
  }
}
