/**
 * What the other train sounds like: hardly anything. A chord that comes up out of the rumble, a rail
 * rhythm quicker than ours and further off, two notes of a whistle a long way down the line, and one
 * bell as each of the four windows goes by.
 */

import { frontAt, LENGTH } from './secret'
import { SUITS } from './secret-glass'

/** Hertz: a fourth on a fifth, with the ninth on top, so it never settles. */
const CHORD = [146.83, 220, 293.66, 329.63, 493.88]
const BELLS = [880, 987.77, 1174.66, 1318.51]
const LOUD = 0.2

/** Seconds after being called that each of the four is level with the viewer. */
export function bellsAt(): number[] {
  return SUITS.map((s) => {
    let t = 0
    while (t < LENGTH && frontAt(t) < s) t += 0.02
    return t
  })
}

/** Starts it; what comes back stops it early. Everything is scheduled at once and ends by itself. */
export function haunt(context: BaseAudioContext, out: AudioNode, calm: boolean): () => void {
  const at = context.currentTime + 0.05
  const bus = context.createGain()
  bus.gain.setValueAtTime(0, at)
  bus.gain.linearRampToValueAtTime(LOUD, at + 4)
  bus.gain.setValueAtTime(LOUD, at + LENGTH - 6)
  bus.gain.linearRampToValueAtTime(0, at + LENGTH)
  bus.connect(out)
  const going: AudioScheduledSourceNode[] = []
  const run = (node: AudioScheduledSourceNode, from: number, to: number) => {
    node.start(from)
    node.stop(to)
    going.push(node)
  }

  for (const [i, hz] of CHORD.entries())
    for (const off of [-4, 5]) {
      const voice = context.createOscillator()
      voice.type = i < 2 ? 'triangle' : 'sine'
      voice.frequency.value = hz
      voice.detune.value = off
      const level = context.createGain()
      const [comes, goes] = [at + 0.6 + i * 1.3, at + LENGTH - 0.5 - i * 0.7]
      level.gain.setValueAtTime(0, comes)
      level.gain.linearRampToValueAtTime(0.13 / (1 + i * 0.25), comes + 3.5)
      level.gain.setValueAtTime(0.13 / (1 + i * 0.25), goes - 4)
      level.gain.linearRampToValueAtTime(0, goes)
      const side = context.createStereoPanner()
      side.pan.value = off * 0.09
      voice.connect(level).connect(side).connect(bus)
      run(voice, comes, goes + 0.1)
    }

  // Its own joints: a soft beat of filtered noise, coming from the left and leaving to the right.
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const wind = context.createBufferSource()
  wind.buffer = noise
  wind.loop = true
  const band = context.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 0.8
  band.frequency.setValueAtTime(260, at)
  band.frequency.linearRampToValueAtTime(620, at + 6)
  band.frequency.linearRampToValueAtTime(420, at + 13)
  band.frequency.linearRampToValueAtTime(900, at + 22)
  const beat = context.createGain()
  beat.gain.setValueAtTime(0, at)
  if (!calm)
    for (let t = 1.8; t < 23; t += 0.31) {
      const swell = Math.min(1, (t - 1.8) / 4) * Math.min(1, (23 - t) / 3)
      beat.gain.setValueAtTime(0.02 * swell, at + t)
      beat.gain.linearRampToValueAtTime(0.17 * swell, at + t + 0.03)
      beat.gain.exponentialRampToValueAtTime(0.02 * swell + 0.0001, at + t + 0.24)
    }
  const across = context.createStereoPanner()
  across.pan.setValueAtTime(-0.8, at)
  across.pan.linearRampToValueAtTime(0, at + 9)
  across.pan.setValueAtTime(0, at + 15)
  across.pan.linearRampToValueAtTime(0.85, at + 22)
  wind.connect(band).connect(beat).connect(across).connect(bus)
  run(wind, at, at + 23.5)

  const note = (hz: number, from: number, long: number, loud: number, pan: number) => {
    const voice = context.createOscillator()
    voice.frequency.value = hz
    const level = context.createGain()
    level.gain.setValueAtTime(0, from)
    level.gain.linearRampToValueAtTime(loud, from + 0.012)
    level.gain.exponentialRampToValueAtTime(0.0001, from + long)
    const side = context.createStereoPanner()
    side.pan.value = pan
    voice.connect(level).connect(side).connect(bus)
    run(voice, from, from + long + 0.05)
  }
  if (!calm)
    for (const [i, t] of bellsAt().entries()) {
      note(BELLS[i] ?? 880, at + t, 2.6, 0.26, 0.2)
      note((BELLS[i] ?? 880) * 2.76, at + t, 1.1, 0.07, 0.2)
    }
  // The whistle: a third, breathed rather than blown, before it comes and after it has gone.
  for (const [from, pan] of [
    [1.2, -0.7],
    [21, 0.8],
  ] as const)
    for (const [hz, loud] of [
      [392, 0.12],
      [466.16, 0.1],
      [587.33, 0.05],
    ] as const) {
      const voice = context.createOscillator()
      voice.frequency.setValueAtTime(hz * 0.985, at + from)
      voice.frequency.linearRampToValueAtTime(hz, at + from + 0.35)
      voice.frequency.setValueAtTime(hz, at + from + 1.7)
      voice.frequency.linearRampToValueAtTime(hz * 0.97, at + from + 2.4)
      const level = context.createGain()
      level.gain.setValueAtTime(0, at + from)
      level.gain.linearRampToValueAtTime(loud, at + from + 0.5)
      level.gain.setValueAtTime(loud, at + from + 1.5)
      level.gain.linearRampToValueAtTime(0, at + from + 2.4)
      const side = context.createStereoPanner()
      side.pan.value = pan
      voice.connect(level).connect(side).connect(bus)
      run(voice, at + from, at + from + 2.5)
    }

  let over = false
  const end = () => {
    if (over) return
    over = true
    bus.disconnect()
  }
  const done = context.createConstantSource()
  done.offset.value = 0
  done.connect(bus)
  done.onended = end
  run(done, at, at + LENGTH + 0.2)
  return () => {
    if (over) return
    const now = context.currentTime
    bus.gain.cancelScheduledValues(now)
    bus.gain.setTargetAtTime(0, now, 0.15)
    for (const node of going) node.stop(now + 0.8)
  }
}
