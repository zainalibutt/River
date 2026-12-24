import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ARRIVAL, arrivalAt, THROUGH } from './arrival'
import { BEATS, barOf } from './band'
import { HEAD, NEAR, SILL } from './carriage'
import { chair, cuesFor, shotAt } from './director'
import { type Act, arrange, SEATS } from './stage'
import {
  anybody,
  BEARDS,
  BOUGHT_OUTFITS,
  BUILDS,
  CUTS,
  EARRINGS,
  OUTFITS,
  OWN,
  PINS,
  PLAIN,
  pieces,
  readLook,
  SPECTACLES,
} from './wardrobe'

const far = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)))

describe('the way in', () => {
  it('starts out over the valley and ends exactly where the viewer sits', () => {
    expect(far(arrivalAt(0).at, [0, 0, 0])).toBeGreaterThan(80)
    const [home, end] = [chair(), arrivalAt(ARRIVAL)]
    expect(far(end.at, home.at)).toBeLessThan(1e-9)
    expect(far(end.aim, home.aim)).toBeLessThan(1e-9)
    expect(end.fov).toBeCloseTo(home.fov, 9)
  })

  it('is one shot: no cut, no jolt, and at rest before it hands over', () => {
    const step = 1 / 60
    let was = arrivalAt(0)
    let speed = 0
    for (let t = step; t <= ARRIVAL; t += step) {
      const now = arrivalAt(t)
      const moved = far(now.at, was.at) / step
      expect(moved, `speed at ${t.toFixed(2)}`).toBeLessThan(24)
      expect(Math.abs(moved - speed), `jolt at ${t.toFixed(2)}`).toBeLessThan(t < 0.1 ? 24 : 1.2)
      ;[was, speed] = [now, moved]
    }
    expect(speed).toBeLessThan(0.02)
  })

  it('comes in by the window and not through the wall', () => {
    let crossed = 0
    for (let t = 0; t <= ARRIVAL; t += 1 / 240) {
      const [x = 0, y = 0, z = 0] = arrivalAt(t).at
      const [, , after = 0] = arrivalAt(t + 1 / 240).at
      // Outside, it keeps clear of the train and of everything standing out from its side.
      if (t < THROUGH - 0.6)
        expect(z, `beside the train at ${t.toFixed(2)}`).toBeGreaterThan(NEAR + 1)
      if (z < NEAR || after >= NEAR) continue
      crossed++
      expect(Math.abs(x)).toBeLessThan(0.7)
      expect(y).toBeGreaterThan(SILL + 0.15)
      expect(y).toBeLessThan(HEAD - 0.15)
    }
    expect(crossed).toBe(1)
  })

  it('goes over heads once it is inside', () => {
    for (let t = THROUGH; t <= ARRIVAL; t += 1 / 60)
      for (const seat of SEATS)
        expect(far(arrivalAt(t).at, [seat.x, 1.28, seat.z])).toBeGreaterThan(0.45)
  })
})

describe('the camera between two people all in', () => {
  it.each([5, 8])(
    'turns from one to the other without a jolt, whichever two of %i they are',
    (n) => {
      arrange(n)
      const step = 1 / 60
      const look = (cues: ReturnType<typeof cuesFor>, t: number) => {
        const { at, aim } = shotAt(cues, t, false)
        const to = aim.map((value, i) => value - (at[i] ?? 0))
        return to.map((value) => value / Math.hypot(...to))
      }
      for (const a of SEATS)
        for (const b of SEATS) {
          if (a === b) continue
          const hand: Act[] = [
            { at: 10, kind: 'allin', seat: a.index, amount: 5000 },
            { at: 12.4, kind: 'allin', seat: b.index, amount: 5000 },
          ]
          const cues = cuesFor(hand)
          let was = look(cues, 9)
          let speed = [0, 0, 0]
          let worst = 0
          for (let t = 9 + step; t < 20; t += step) {
            const now = look(cues, t)
            const turning = now.map((value, i) => (value - (was[i] ?? 0)) / step)
            worst = Math.max(worst, far(turning, speed))
            ;[was, speed] = [now, turning]
          }
          expect(worst, `${a.index} then ${b.index}`).toBeLessThan(3)
        }
      arrange(5)
    },
  )
})

describe('the wardrobe', () => {
  it('has every piece the game can ask for, in both files', () => {
    const wanted = [
      ['hands', 'legs', 'wrist:plain'],
      CUTS.filter((cut) => cut !== 'none').map((cut) => `cut:${cut}`),
      // The evening dress is not made yet, and is worn as the gown until it is.
      OUTFITS.filter((outfit) => outfit !== 'nocturne').map((outfit) => `outfit:${outfit}`),
      BOUGHT_OUTFITS.filter((outfit) => outfit !== 'nocturne').map((outfit) => `legs:${outfit}`),
      SPECTACLES.slice(1).map((kind) => `eyes:${kind}`),
      BEARDS.slice(1).map((beard) => `beard:${beard}`),
      PINS.slice(1).map((pin) => `pin:${pin}`),
      EARRINGS.slice(1).map((ears) => `ears:${ears}`),
    ].flat()
    for (const build of BUILDS) {
      const file = readFileSync(`apps/web/public/assets/stylised/${build}.glb`)
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'))
      const root = json.nodes.find((node: { name?: string }) => node.name === 'root')
      expect(Object.keys(root.extras.pieces).sort()).toEqual([...wanted].sort())
    }
  })

  it('dresses nobody in two of anything, or in half of something', () => {
    let seed = 1
    const luck = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let n = 0; n < 400; n++) {
      const worn = anybody(luck)
      for (const upright of [false, true]) {
        const on = [...pieces(worn, upright)]
        for (const kind of ['cut:', 'outfit:'])
          expect(on.filter((piece) => piece.startsWith(kind))).toHaveLength(1)
        // A gown brings its own arms; without one there is a pair of hands.
        expect(on.includes('hands')).toBe(worn.outfit !== 'gown')
        expect(on.includes('legs')).toBe(worn.outfit !== 'gown' || !upright)
      }
      expect(readLook(JSON.parse(JSON.stringify(worn)))).toEqual(worn)
    }
  })

  it('reads back what an older visit kept, and shrugs at anything it does not know', () => {
    expect(readLook({ build: 'quinn', jacket: 3, hair: 0, skin: 5 })).toEqual({
      ...OWN.quinn,
      jacket: 3,
      hair: 0,
      skin: 5,
    })
    for (const odd of [null, 7, 'avery', [], {}]) expect(readLook(odd)).toEqual(PLAIN)
    expect(readLook({ cut: 'wig', jacket: 99, hair: -1, skin: 1.5, outfit: 4 })).toEqual(PLAIN)
  })
})

describe('the record at the bar', () => {
  it('plays the same bar the same way, in time, and never runs over it', () => {
    for (let bar = 0; bar < 200; bar++) {
      const notes = barOf(bar)
      expect(notes).toEqual(barOf(bar))
      expect(notes.map(({ at }) => at)).toEqual(notes.map(({ at }) => at).sort((a, b) => a - b))
      for (const { at } of notes) expect(at >= 0 && at < BEATS).toBe(true)
      expect(notes.filter(({ who }) => who === 'bass')).toHaveLength(3)
    }
  })

  it('is not the same eight bars all night', () => {
    const rounds = new Set(
      Array.from({ length: 12 }, (_, round) =>
        JSON.stringify(Array.from({ length: 8 }, (_, bar) => barOf(round * 8 + bar))),
      ),
    )
    expect(rounds.size).toBe(12)
  })
})
