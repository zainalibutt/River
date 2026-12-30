import { tableSound } from '@/lib/table-sound'
import { room } from './acoustics'
import { made, THING_RATE } from './ambience'
import { loadRecording } from './ambience-track'

/** Each recording is sent for on its first use. A failed read can be tried again. */
function recording(name: string, loop = false) {
  return played((context) => loadRecording(context, name), loop)
}

/** A glass that has gone off the sill, from somewhere below. */
const clink = built(() => made('clink', 0.37))

/** Something small worked out here, the first time that it is wanted. */
function built(samples: () => Float32Array<ArrayBuffer>) {
  return played(async (context) => {
    const all = samples()
    const buffer = context.createBuffer(1, all.length, THING_RATE)
    buffer.copyToChannel(all, 0)
    return buffer
  })
}

/** The end of a cigar being drawn on: a breath, and the leaf ticking in it. */
function embers() {
  const out = new Float32Array(Math.ceil(1.15 * THING_RATE))
  let [seed, low, tick] = [11, 0, 0]
  const next = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 1073741823.5 - 1
  }
  for (let i = 0; i < out.length; i++) {
    const t = i / THING_RATE
    const pull = Math.sin((Math.PI * t) / 1.15) ** 1.4
    low += (next() - low) * 0.16
    if (next() > 0.9994 - 0.0012 * pull) tick = 0.5 + 0.5 * Math.abs(next())
    tick *= 0.93
    out[i] = pull * (low * 0.22 + tick * next() * 0.5)
  }
  return out
}

/** Steel against steel, close to: a knock with nothing in it, and a few short notes. */
function struck(notes: readonly number[], fall: number, knock: number, long = 0.16) {
  const out = new Float32Array(Math.ceil(long * THING_RATE))
  let [seed, low] = [7, 0]
  for (let i = 0; i < out.length; i++) {
    const t = i / THING_RATE
    seed = (seed * 16807) % 2147483647
    low += (seed / 1073741823.5 - 1 - low) * 0.42
    let sum = low * knock * Math.exp(-t / 0.0035)
    notes.forEach((hz, n) => {
      sum += (Math.sin(2 * Math.PI * hz * t + n) * Math.exp((-t * (1 + n * 0.5)) / fall)) / (n + 2)
    })
    out[i] = sum * Math.min(1, t / 0.0004) * Math.min(1, (long - t) / 0.02)
  }
  return out
}

function played(fetched: (context: BaseAudioContext) => Promise<AudioBuffer | null>, loop = false) {
  let pending: Promise<AudioBuffer | null> | undefined
  return (pan = 0, volume = 1) => {
    const out = tableSound.output()
    if (!out || tableSound.isMuted() || out.context.state !== 'running') return
    const { context, master } = out
    const at = context.currentTime
    let cancelled = false
    let playing: AudioBufferSourceNode | undefined
    let level: GainNode | undefined
    pending ??= fetched(context).then((buffer) => {
      if (!buffer) pending = undefined
      return buffer
    })
    void pending.then((buffer) => {
      if (!buffer || cancelled || tableSound.isMuted() || context.state !== 'running') return
      if (!loop && context.currentTime - at > 0.25) return
      const source = context.createBufferSource()
      const gain = context.createGain()
      const place = context.createStereoPanner()
      source.buffer = buffer
      source.loop = loop
      place.pan.value = Math.max(-0.7, Math.min(0.7, pan))
      gain.gain.value = volume
      source.connect(gain).connect(place).connect(room(context, master).near)
      source.onended = () => place.disconnect()
      source.start()
      playing = source
      level = gain
    })
    return () => {
      cancelled = true
      level?.gain.setTargetAtTime(0, context.currentTime, 0.025)
      playing?.stop(context.currentTime + 0.15)
    }
  }
}

export const carriage = {
  paw: recording('cat-paws'),
  land: recording('cat-jump'),
  purr: recording('cat-purr', true),
  meow: recording('cat-meow'),
  clink,
  ratchet: built(() => struck([3150, 5230, 7400], 0.006, 0.7, 0.06)),
  hammer: built(() => struck([1480, 2630, 4420], 0.016, 1, 0.14)),
  /** Two pounds of it, put down on leather. */
  down: built(() => struck([118, 194, 1210], 0.034, 0.5, 0.22)),
  ember: built(embers),
  /** Laid back in its dish. */
  laid: built(() => struck([640, 1130, 2210], 0.02, 0.35, 0.12)),
  lighterOpen: recording('lighter-open'),
  lighterStrike: recording('lighter-strike'),
  lighterShut: recording('lighter-shut'),
  watchOpen: recording('watch-open'),
  watchTick: recording('watch-tick', true),
  watchShut: recording('watch-shut'),
  fingerGuns: recording('finger-guns'),
  wave: recording('wave'),
  sale: recording('till-sale'),
  drawerOpen: recording('drawer-open'),
  drawerShut: recording('drawer-shut'),
  pressMain: recording('press-main'),
}
