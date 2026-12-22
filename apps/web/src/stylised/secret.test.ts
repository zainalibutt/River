import { describe, expect, it } from 'vitest'
import { STYLISED_CAST } from './cast'
import { chair } from './director'
import { poseAt } from './motion'
import {
  dealerSees,
  frontAt,
  type Ghost,
  ghostAt,
  ghostLooks,
  hitsLamp,
  LENGTH,
  PASSENGER,
  pressed,
  salute,
  untilMidnight,
} from './secret'
import { bellsAt } from './secret-sound'
import { type Act, DEMO_HAND, dealerLooks, looksFor, SEATS, type Spot } from './stage'

const STEP = 1 / 120

describe('the other train', () => {
  it('is nothing at all before it is called and after it has gone', () => {
    for (const calm of [false, true]) {
      expect(ghostAt(-0.01, calm)).toBeNull()
      expect(ghostAt(LENGTH, calm)).toBeNull()
      for (const t of [0, LENGTH - 0.001]) {
        const { dim, sky, train } = ghostAt(t, calm) as Ghost
        expect(Math.max(dim, sky, train)).toBeLessThan(0.001)
      }
    }
  })

  it('comes and goes without a jump, and only ever forwards', () => {
    for (const calm of [false, true]) {
      let last = ghostAt(0, calm) as Ghost
      for (let t = STEP; t < LENGTH; t += STEP) {
        const now = ghostAt(t, calm) as Ghost
        for (const part of ['dim', 'sky', 'train', 'hand', 'hat'] as const)
          expect(Math.abs(now[part] - last[part]), `${part} at ${t.toFixed(2)}`).toBeLessThan(0.03)
        expect(now.front).toBeGreaterThanOrEqual(last.front)
        expect(now.front - last.front).toBeLessThan(calm ? 0.001 : 0.09)
        last = now
      }
    }
  })

  it('is alongside while the hat is off, and out of sight at both ends', () => {
    for (const t of [11.5, 12.3, 13.3]) expect(Math.abs(frontAt(t) - PASSENGER)).toBeLessThan(1)
    expect((ghostAt(12.5) as Ghost).hat).toBeGreaterThan(0.95)
    expect(frontAt(1.4)).toBeLessThan(-9)
    expect(frontAt(23.5) - 36).toBeGreaterThan(9)
  })

  it('has a bell for each of the four, one after another, before anybody lifts a hat', () => {
    const bells = bellsAt()
    expect(bells).toHaveLength(4)
    for (const [i, at] of bells.entries()) expect(at).toBeGreaterThan(bells[i - 1] ?? 3)
    expect(bells.at(-1)).toBeLessThan(11)
  })

  it('turns every idle head and gives it back, with no head jerked round', () => {
    const start = 3
    for (const seat of SEATS) {
      const own = looksFor(seat.index, [])
      const looks = ghostLooks(seat.index, [], own, start)
      const { manner } = STYLISED_CAST[seat.id]
      let last = poseAt(manner, [], looks, start)
      for (let t = start + STEP; t < start + LENGTH; t += STEP) {
        const pose = poseAt(manner, [], looks, t)
        expect(Math.abs(pose.hy - last.hy), `${seat.id} at ${t.toFixed(2)}`).toBeLessThan(2.2)
        last = pose
      }
      expect(looks.at(-1)).toMatchObject({ yaw: own.at(-1)?.yaw, pitch: own.at(-1)?.pitch })
    }
  })

  it('leaves alone whoever the table is waiting for', () => {
    const acts: Act[] = [{ at: 1, kind: 'turn', seat: 2 }]
    const own = looksFor(2, acts)
    expect(ghostLooks(2, acts, own, 5)).toEqual(own)
    expect(ghostLooks(1, acts, looksFor(1, acts), 5).length).toBeGreaterThan(1)
  })

  it('has the dealer touch his cap only when his hands are free, and break off if they are wanted', () => {
    const { manner } = STYLISED_CAST.albin
    const at = 12.5
    expect(salute([], 0)).toHaveLength(1)
    expect(salute([{ at: at - 1, gesture: 'sweep' }], 0)).toHaveLength(1)
    for (let after = 0.02; after < 2.6; after += 0.09) {
      // What he was doing when he was asked, and what he does from then on, are one movement.
      const asked = at + after + 0.4
      const before = salute([], 0)
      const since = salute(
        [
          {
            at: at + after,
            gesture: 'listen',
            keys: [
              [0, {}],
              [3, {}],
            ],
          },
        ],
        0,
      )
      const [was, is] = [before, since].map((beats) => poseAt(manner, beats, [], asked))
      if (was === undefined || is === undefined) throw new Error('nobody there')
      expect(Math.hypot(was.rx - is.rx, was.ry - is.ry, was.rz - is.rz), `${after}`).toBeLessThan(
        0.03,
      )
      expect(poseAt(manner, since, [], asked + 0.8).ry).toBeLessThan(0.05)
    }
    const looks = dealerSees(dealerLooks(DEMO_HAND), 20)
    expect(looks.every((look, i) => look.at >= (looks[i - 1]?.at ?? -9))).toBe(true)
  })
})

describe('the lamp', () => {
  const toward = (from: Spot, to: Spot): Spot => [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  it('is touched on the glass and nowhere else', () => {
    const eye = chair().at
    expect(hitsLamp(eye, toward(eye, [0, 2.1, 0]))).toBe(true)
    expect(hitsLamp(eye, toward(eye, [0.5, 2.1, 0.1]))).toBe(true)
    for (const elsewhere of [
      [0, 0.8, 0],
      [0, 1.4, -1.2],
      [2.4, 1.6, -1],
      [-1.0, 1.52, -1.8],
    ] as const)
      expect(hitsLamp(eye, toward(eye, elsewhere))).toBe(false)
    // Behind the viewer is not in front of them.
    expect(hitsLamp(eye, toward([0, 2.1, 0], eye))).toBe(false)
  })

  it('wants three quick ones', () => {
    const ring = (times: number[]) => {
      let presses: number[] = []
      return times.map((at) => {
        const next = pressed(presses, at)
        presses = next.presses
        return next.rung
      })
    }
    expect(ring([0, 400, 800])).toEqual([false, false, true])
    expect(ring([0, 2000, 4000, 4500])).toEqual([false, false, false, true])
    expect(ring([0, 200, 400, 600])).toEqual([false, false, true, false])
  })
})

describe('midnight', () => {
  it("is the viewer's own", () => {
    expect(untilMidnight(new Date(2026, 11, 22, 23, 59, 30))).toBe(30_000)
    expect(untilMidnight(new Date(2026, 11, 31, 0, 0, 0))).toBe(86_400_000)
  })
})
