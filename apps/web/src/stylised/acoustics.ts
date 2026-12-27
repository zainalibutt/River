/**
 * The room the table is heard in.
 *
 * A sound with no walls round it is a sound effect. This is a small room of wood, velvet and people:
 * a few early knocks back off the panelling, then a short tail that loses its top almost at once.
 */

/** How far outside the carriage the viewer still is: 1 out in the snow, 0 in the room. */
export const OUTSIDE = { value: 0 }

const LONG = 0.62
const rooms = new WeakMap<AudioNode, { near: GainNode; far: GainNode }>()

/** What a clap in the carriage would sound like, left and right not quite the same. */
export function impulse(context: BaseAudioContext, luck: () => number = Math.random): AudioBuffer {
  const { sampleRate } = context
  const buffer = context.createBuffer(2, Math.ceil(sampleRate * LONG), sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    let dull = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate
      // The tail darkens as it goes: cloth and coats take the top out of it.
      const open = 0.62 * Math.exp(-t * 9) + 0.05
      dull += open * (luck() * 2 - 1 - dull)
      data[i] = dull * Math.exp(-t * 11.5) * Math.min(1, t / 0.004)
    }
    // Off the far windows, the bar and the ceiling, in the time it takes to get there and back.
    for (const [ms, loud] of [
      [7.4, 0.62],
      [11.9, -0.5],
      [16.3, 0.41],
      [23.8, 0.3],
      [31.1, -0.22],
    ] as const) {
      const at = Math.floor(((ms * (side === 0 ? 1 : 1.13)) / 1000) * sampleRate)
      for (let k = 0; k < 22; k++) data[at + k] = (data[at + k] ?? 0) + loud * (1 - k / 22) * 0.5
    }
  }
  return buffer
}

/**
 * Two ways into the room: `near`, for what is in front of the viewer and mostly heard straight, and
 * `far`, for what comes from the other end of it and is mostly heard off the walls.
 */
export function room(context: BaseAudioContext, out: AudioNode): { near: GainNode; far: GainNode } {
  const built = rooms.get(out)
  if (built !== undefined) return built
  const walls = context.createConvolver()
  walls.buffer = impulse(context)
  walls.connect(out)
  const way = (straight: number, off: number) => {
    const into = context.createGain()
    const [dry, wet] = [context.createGain(), context.createGain()]
    dry.gain.value = straight
    wet.gain.value = off
    into.connect(dry).connect(out)
    into.connect(wet).connect(walls)
    return into
  }
  const made = { near: way(0.92, 0.5), far: way(0.5, 0.95) }
  rooms.set(out, made)
  return made
}

/** Nothing in here has anything to say over ten thousand hertz, so music is made at half the usual rate. */
export const MUSIC_RATE = 24000

/**
 * Has a stretch of sound made away from the live one, and handed back whole. Forty strings and a hall are
 * more than the live one should be working out while there is also a picture to draw: if it is ever
 * late, everything crackles. Made ahead like this, it only ever plays a recording.
 */
export function ahead(
  seconds: number,
  play: (context: OfflineAudioContext) => void,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * MUSIC_RATE), MUSIC_RATE)
  play(context)
  return context.startRendering()
}
