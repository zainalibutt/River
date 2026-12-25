import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  LOOPS,
  lengthened,
  lineAfter,
  phraseAfter,
  STAY,
  startMusic,
  TENSION,
  tenseAt,
  underTheme,
  VERY,
  type Wanted,
  WIN,
  wonAt,
} from './ambience-track'
import { type Act, DEMO_HAND, HERO } from './stage'

const deal: Act = { at: 0, kind: 'deal', places: [0, 1, 2] }
const bet = (at: number, seat: number, amount: number, kind: 'bet' | 'allin' = 'bet'): Act => ({
  at,
  kind,
  seat,
  amount,
})

describe('the tension', () => {
  const shove = [deal, bet(1, 0, 50), bet(2, 1, 100), bet(3, 2, 2000, 'allin')]
  it('waits until nobody left in has anything more to decide', () => {
    expect(tenseAt(shove, 4)).toBe(false)
    const folded: Act[] = [...shove, { at: 5, kind: 'fold', seat: 0 }]
    expect(tenseAt(folded, 6)).toBe(false)
    // Called by somebody with chips to spare: there is nobody left for them to bet against.
    const called = [...folded, bet(7, 1, 1900)]
    expect(tenseAt(called, 6.9)).toBe(false)
    expect(tenseAt(called, 7)).toBe(true)
    // A third who has only the small blind in has still to answer.
    expect(tenseAt([...shove, bet(7, 1, 1900)], 8)).toBe(false)
  })
  it('is not for a shove that everybody ran from', () => {
    const ran: Act[] = [
      ...shove,
      { at: 5, kind: 'fold', seat: 0 },
      { at: 6, kind: 'fold', seat: 1 },
    ]
    expect(tenseAt(ran, 7)).toBe(false)
  })
  it('comes for a very big pot, and lets go at the first hand shown or at the win', () => {
    const rich = [deal, bet(1, 0, 50), bet(1.4, 1, 50 * VERY), bet(2, 2, 50 * VERY)]
    // However much one of them pushes in, it is nothing until somebody answers it.
    expect(tenseAt(rich, 1.5)).toBe(false)
    expect(tenseAt(rich, 2)).toBe(true)
    expect(tenseAt([...rich, { at: 9, kind: 'reveal', seat: 1 }], 9)).toBe(false)
    expect(tenseAt([...rich, { at: 9, kind: 'win', seat: 1, big: true }], 9)).toBe(false)
  })
  it('knows nothing of what is still to come', () => {
    for (let t = 0; t < 90; t += 0.5)
      expect(tenseAt(DEMO_HAND, t)).toBe(
        tenseAt(
          DEMO_HAND.filter((act) => act.at <= t),
          t,
        ),
      )
    expect(tenseAt([], 5)).toBe(false)
    expect(tenseAt([deal, { at: 1, kind: 'look', seat: HERO, until: 9 }], 5)).toBe(false)
  })
})

describe('a big win', () => {
  it('is heard from the win, and is nothing to the next hand', () => {
    const won: Act[] = [deal, { at: 9, kind: 'win', seat: 1, big: true }]
    expect(wonAt(won, 8.9)).toBeNull()
    expect(wonAt(won, 20)).toBe(9)
    expect(wonAt([deal], 20)).toBeNull()
    expect(wonAt([deal, { at: 9, kind: 'win', seat: 1, big: false }], 20)).toBeNull()
  })
})

describe('the pieces', () => {
  it('come round on a bar line, and are all there in both formats and not too heavy', () => {
    for (const { first, in: from, out, bar } of LOOPS)
      for (const bars of [(out - from) / bar, (from - first) / bar])
        expect(bars - Math.round(bars)).toBeCloseTo(0, 6)
    let all = 0
    for (const { name } of [...LOOPS, TENSION, WIN, { name: 'arriving' }])
      for (const kind of ['ogg', 'm4a']) {
        const file = path.join(__dirname, '../../public/audio/carriage', `${name}.${kind}`)
        expect(existsSync(file)).toBe(true)
        if (kind === 'ogg') all += statSync(file).size
      }
    expect(all).toBeLessThan(4e6)
  })
  it('let the theme down on the end of a phrase it has room to be let down from', () => {
    for (let into = 0; into < 20; into += 0.5) {
      const bars = (phraseAfter(into) - 2.4) / (240 / 88)
      expect(bars % 2).toBeCloseTo(1, 6)
      expect(phraseAfter(into)).toBeLessThan(44)
    }
  })
  it('bring the middle of the theme round again, and lose nothing of either end', () => {
    const rate = 1000
    const sound = Float32Array.from({ length: 28.7 * rate }, (_, i) => Math.sin(i / 40) * 0.5)
    const made = lengthened(sound, rate)
    const more = (made.length - sound.length) / rate
    expect(more).toBeCloseTo((8 * 240) / 88, 1)
    expect(made.subarray(0, 10_000)).toEqual(sound.subarray(0, 10_000))
    expect(made.subarray(-9000)).toEqual(sound.subarray(-9000))
    expect(Math.max(...made)).toBeLessThan(0.75)
  })
  it('keep the bar', () => {
    expect(underTheme(2.4, 2)).toBe(0)
    expect(underTheme(5.4, 2)).toBeCloseTo(1, 9)
    expect(underTheme(1.4, 2)).toBeCloseTo(1, 9)
    expect(lineAfter(10, 2, 10)).toBe(10)
    expect(lineAfter(10, 2, 13)).toBe(14)
  })
})

/** A context that only remembers what was asked of it. */
function pretend(
  missing: (url: string) => boolean = () => false,
  slow: (url: string) => Promise<void> | null = () => null,
) {
  const asked: string[] = []
  const param = () => ({
    value: 0,
    aim: 0,
    setTargetAtTime(to: number) {
      this.aim = to
    },
    setValueCurveAtTime(curve: Float32Array) {
      this.aim = Math.round(curve.at(-1) ?? 0)
    },
  })
  const gains: { gain: ReturnType<typeof param> }[] = []
  const context = {
    currentTime: 0,
    createGain: () => {
      const node = { gain: param(), connect: (to: unknown) => to, disconnect: () => {} }
      gains.push(node)
      return node
    },
    createBufferSource: () => ({
      onended: null as (() => void) | null,
      connect: (to: unknown) => to,
      start: () => {},
      stop(this: { onended: (() => void) | null }, at = 0) {
        ends.push([at, () => this.onended?.()])
      },
    }),
    decodeAudioData: async () => ({ numberOfChannels: 1, sampleRate: 1000, getChannelData: () => new Float32Array(29_000) }), // biome-ignore format: one thing
    createBuffer: () => ({ copyToChannel: () => {} }),
  }
  const ends: [number, () => void][] = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url.split('/').at(-1) ?? '')
    await slow(url)
    return { ok: !missing(url), arrayBuffer: async () => new ArrayBuffer(8) }
  })
  const want: Wanted = {
    on: true,
    room: 1,
    film: null,
    seated: true,
    near: false,
    tense: false,
    won: null,
    since: 0,
  }
  const music = startMusic(
    context as unknown as BaseAudioContext,
    {} as unknown as AudioNode,
    () => want,
  )
  const run = async (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.25) {
      context.currentTime += 0.25
      music.tick()
      for (const end of ends.filter(([at]) => at <= context.currentTime)) {
        ends.splice(ends.indexOf(end), 1)
        end[1]()
      }
      for (let i = 0; i < 12; i++) await Promise.resolve()
    }
  }
  return { asked, want, music, run, all: gains[0], loops: gains[1] }
}

describe('playing them', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('sends for nothing before there is somebody in the chair, or while the music is off', async () => {
    const { asked, want, run } = pretend()
    want.seated = false
    await run(3)
    want.seated = true
    want.on = false
    await run(3)
    expect(asked).toEqual([])
  })
  it('takes the pieces in turn, one over the end of another', async () => {
    const { music, run } = pretend()
    await run(5)
    expect(music.playing()).toEqual(['evening'])
    await run(STAY)
    expect(music.playing()).toEqual(['evening', 'small-hours'])
    await run(20)
    expect(music.playing()).toEqual(['small-hours'])
    await run(STAY + 10)
    expect(music.playing()).toEqual(['last-orders'])
    await run(STAY + 20)
    expect(music.playing()).toEqual(['evening'])
  })
  it('finishes the phrase of the theme once they are seated, and only then goes under it', async () => {
    // Seen to the end, and skipped after three seconds.
    for (const film of [12.5, 3]) {
      const { music, want, run } = pretend()
      Object.assign(want, { seated: false, film: 0 })
      await run(1)
      expect(music.playing()).toEqual(['arriving'])
      want.film = 5
      await run(film - 1)
      Object.assign(want, { film: null, seated: true })
      const left = phraseAfter(film) - film
      expect(left).toBeGreaterThanOrEqual(25)
      await run(left - 1)
      expect(music.playing()).toEqual(['arriving'])
      await run(3)
      expect(music.playing()).toEqual(['arriving', 'evening'])
      await run(16)
      expect(music.playing()).toEqual(['evening'])
    }
  })
  it('gives the theme up at once to a big hand', async () => {
    const { music, want, run } = pretend()
    Object.assign(want, { seated: false, film: 0 })
    await run(5)
    Object.assign(want, { film: null, seated: true, near: true, tense: true })
    await run(4)
    expect(music.playing()).not.toContain('arriving')
    expect(music.playing()).toContain('all-in')
  })
  it('holds its breath, lets it go, and cheers once and never over a new hand', async () => {
    const { asked, music, want, run, loops } = pretend()
    await run(5)
    // One format of the one piece that is wanted, and nothing on the chance of it.
    expect(asked).toEqual(['evening.ogg'])
    want.near = true
    await run(1)
    expect(asked).toEqual(['evening.ogg', 'all-in.ogg', 'big-win.ogg'])
    const full = loops?.gain.aim ?? 0
    want.tense = true
    await run(2)
    expect(music.playing()).toContain('all-in')
    expect(loops?.gain.aim).toBeLessThan(full / 5)
    Object.assign(want, { tense: false, won: 40, since: 0.1 })
    await run(1)
    expect(music.playing()).toContain('big-win')
    await run(3)
    expect(music.playing()).toEqual(['evening', 'big-win'])
    want.won = null
    await run(2)
    expect(music.playing()).toEqual(['evening'])
    // Seen only after it was over, as by a tab that has been away.
    Object.assign(want, { won: 90, since: 6 })
    await run(1)
    expect(music.playing()).toEqual(['evening'])
    expect(loops?.gain.aim).toBeCloseTo(full, 6)
  })
  it('cheers as soon as the file is there, unless the moment has gone', async () => {
    for (const late of [false, true]) {
      let come = () => {}
      const coming = new Promise<void>((resolve) => {
        come = resolve
      })
      const { music, want, run } = pretend(undefined, (url) =>
        url.includes('big-win') ? coming : null,
      )
      await run(3)
      Object.assign(want, { won: 40, since: 0 })
      await run(1)
      expect(music.playing()).not.toContain('big-win')
      want.since = late ? 6 : 1.5
      come()
      await run(1)
      expect(music.playing().includes('big-win')).toBe(!late)
      // Once is enough.
      want.since += 1
      await run(2)
      expect(music.playing().filter((name) => name === 'big-win')).toHaveLength(late ? 0 : 1)
    }
  })
  it('has the theme for every film, and nothing else under it', async () => {
    const { music, want, run, loops } = pretend()
    for (let n = 0; n < 2; n++) {
      Object.assign(want, { seated: false, film: 0 })
      await run(2)
      expect(music.playing()).toContain('arriving')
      expect(loops?.gain.aim).toBe(0)
      Object.assign(want, { film: null, seated: true })
      await run(60)
      expect(music.playing()).toEqual(['evening'])
    }
  })
  it('leaves nothing going once it is stopped', async () => {
    vi.useFakeTimers()
    const { asked, music, want, run } = pretend()
    await run(5)
    Object.assign(want, { near: true, tense: true })
    await run(2)
    expect(music.playing()).toHaveLength(2)
    music.stop()
    const sent = asked.length
    vi.advanceTimersByTime(2500)
    await run(1)
    expect(music.playing()).toEqual([])
    expect(asked).toHaveLength(sent)
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })
  it('is silent at once when it is turned off', async () => {
    const { want, run, all } = pretend()
    await run(3)
    expect(all?.gain.aim).toBe(1)
    want.on = false
    await run(0.25)
    expect(all?.gain.aim).toBe(0)
  })
  it('says so when there is none to be had, and plays what there is when some is missing', async () => {
    const none = pretend(() => true)
    expect(none.music.failed()).toBe(false)
    await none.run(4)
    expect(none.music.failed()).toBe(true)
    const some = pretend((url) => url.includes('evening'))
    await some.run(4)
    expect(some.music.failed()).toBe(false)
    expect(some.music.playing()).toEqual(['small-hours'])
  })
})
