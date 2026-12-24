import { tableSound } from '@/lib/table-sound'
import { room } from './acoustics'
import { loadRecording } from './ambience-track'

/** Each recording is sent for on its first use. A failed read can be tried again. */
function recording(name: string, loop = false) {
  let pending: Promise<AudioBuffer | null> | undefined
  return (pan = 0, volume = 1) => {
    const out = tableSound.output()
    if (!out || tableSound.isMuted() || out.context.state !== 'running') return
    const { context, master } = out
    const at = context.currentTime
    let cancelled = false
    let playing: AudioBufferSourceNode | undefined
    let level: GainNode | undefined
    pending ??= loadRecording(context, name).then((buffer) => {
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
