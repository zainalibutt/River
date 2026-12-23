import { describe, expect, it } from 'vitest'
import { accidents, made, type Thing } from './ambience'
import { bustle, company, type Line, SPEAKERS, utter, VOICE_RATE } from './murmur'

const evening = (seed: number, seconds: number, hush = 0) => {
  const talk = company(seed)
  const lines: Line[] = []
  for (let t = 0; t < seconds; t += 0.2) lines.push(...talk(t, (at) => bustle(at, seed), hush))
  return lines
}

describe('the talk behind the table', () => {
  it('is several people, who take turns, and is the same evening for the same number', () => {
    const lines = evening(0.31, 600)
    expect(evening(0.31, 600)).toEqual(lines)
    expect(evening(0.32, 600)).not.toEqual(lines)
    expect(new Set(lines.map((line) => line.who)).size).toBe(SPEAKERS.length)
    // Nobody talks over themselves.
    for (const who of SPEAKERS.keys()) {
      const own = lines.filter((line) => line.who === who).sort((a, b) => a.at - b.at)
      for (const [i, line] of own.entries())
        expect(line.at).toBeGreaterThan((own[i - 1]?.at ?? -9) + (own[i - 1]?.long ?? 0) - 0.05)
    }
    // Somebody laughs now and then, and not all night.
    const laughs = lines.filter((line) => line.said === 'laughs').length
    expect(laughs).toBeGreaterThan(3)
    expect(laughs).toBeLessThan(60)
  })

  it('has busy spells and quiet ones', () => {
    const lines = evening(0.31, 600).filter((line) => line.said === 'says')
    const talking = Array.from({ length: 60 }, (_, i) =>
      lines.reduce(
        (sum, { at, long }) =>
          sum + Math.max(0, Math.min(at + long, (i + 1) * 10) - Math.max(at, i * 10)),
        0,
      ),
    ).sort((a, b) => a - b)
    expect(talking[54]).toBeGreaterThan(2 * (talking[5] ?? 0))
  })

  it('dies down when everybody is watching', () => {
    const said = (hush: number) =>
      evening(0.6, 600, hush).reduce((sum, { long, loud }) => sum + long * loud, 0)
    expect(said(1)).toBeLessThan(0.6 * said(0))
  })

  it('is a voice and not a word said twice: never clipped, never silent, never the same', () => {
    const line: Line = { at: 0, who: 0, said: 'says', long: 1.8, loud: 1, seed: 0.4 }
    for (const who of SPEAKERS.keys())
      for (const said of ['says', 'agrees', 'laughs'] as const) {
        const data = utter({ ...line, who, said })
        let [peak, sum] = [0, 0]
        for (const x of data) {
          peak = Math.max(peak, Math.abs(x))
          sum += x * x
        }
        expect(peak).toBeCloseTo(0.9, 3)
        expect(Math.sqrt(sum / data.length)).toBeGreaterThan(0.03)
        expect(Math.abs(data.at(-1) ?? 1)).toBeLessThan(0.01)
      }
    const [one, other] = [utter(line), utter({ ...line, seed: 0.41 })]
    expect(utter(line)).toEqual(one)
    expect(one.some((x, i) => Math.abs(x - (other[i] ?? 0)) > 0.1)).toBe(true)
    expect(one.length).toBeGreaterThan(1.8 * VOICE_RATE)
  })
})

describe('the small noises', () => {
  const things = ['clink', 'ice', 'glass', 'bottle', 'coat', 'wood', 'door'] as const
  it('come of their own accord, spaced out, all of them sooner or later', () => {
    const small = accidents(0.2)
    const all = []
    for (let t = 0; t < 900; t += 0.2) all.push(...small(t, () => 0.6, 0))
    for (const thing of things) {
      const own = all.filter((one) => one.thing === thing)
      expect(own.length, thing).toBeGreaterThan(3)
      for (const [i, { at }] of own.entries()) if (i > 0) expect(at - (own[i - 1]?.at ?? 0)).toBeGreaterThan(3.9) // biome-ignore format: one rule
    }
    expect(all.length).toBeLessThan(900 / 2.5)
  })
  it('are never clipped and never the same twice', () => {
    for (const thing of things as readonly Thing[]) {
      const [one, other] = [made(thing, 0.3), made(thing, 0.7)]
      expect(one.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0)).toBeLessThanOrEqual(0.91)
      expect(one.some((x, i) => Math.abs(x - (other[i] ?? 0)) > 0.05)).toBe(true)
      expect(Math.abs(one.at(-1) ?? 1)).toBeLessThan(0.01)
    }
  })
})
