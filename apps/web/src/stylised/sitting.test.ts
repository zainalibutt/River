import { beforeEach, describe, expect, it } from 'vitest'
import { companyOf } from '@/lib/seat-cast'
import { CAST_IDS, STYLISED_CAST } from './cast'
import { ATTITUDES, attitudeAt, type Beat, gazeAt, poseAt, seatTogether, settlesAt } from './motion'
import { type Act, arrange, DEMO_HAND, looksFor, SEATS } from './stage'

const hands = (a: ReturnType<typeof poseAt>, b: ReturnType<typeof poseAt>) =>
  Math.max(
    Math.hypot(a.rx - b.rx, a.ry - b.ry, a.rz - b.rz),
    Math.hypot(a.lx - b.lx, a.ly - b.ly, a.lz - b.lz),
  )

describe('how people sit while they wait', () => {
  // On their own, with nobody beside them to give way to.
  beforeEach(() => seatTogether([]))

  it('takes each of them through every way of theirs, and never one twice running', () => {
    for (const id of CAST_IDS) {
      const { manner } = STYLISED_CAST[id]
      const ways = manner.attitudes ?? []
      expect(ways.length, id).toBeGreaterThan(1)
      for (let round = 0; round < 6; round++) {
        const from = round * (ways.length + 1)
        const seen = new Set(ways.map((_, i) => attitudeAt(manner, from + i)))
        expect(seen, `${id}, round ${round}`).toEqual(new Set(ways))
      }
      for (let n = 1; n < 24; n++) {
        const way = attitudeAt(manner, n)
        if (way !== undefined) expect(way, `${id}, ${n}`).not.toBe(attitudeAt(manner, n - 1))
        expect(settlesAt(manner, n)).toBeGreaterThan(settlesAt(manner, n - 1))
      }
    }
  })

  it('holds the pose it settles into for a good part of its time', () => {
    for (const id of CAST_IDS) {
      const { manner } = STYLISED_CAST[id]
      let held = 0
      let all = 0
      for (let n = 0; n < 12; n++) {
        const way = attitudeAt(manner, n)
        if (way === undefined) continue
        const at: Partial<Record<string, number>> = ATTITUDES[way]
        for (let t = settlesAt(manner, n) + 2.6; t < settlesAt(manner, n + 1); t += 0.5) {
          const pose = poseAt(manner, [], [], t)
          all++
          if (Math.hypot(pose.rx - (at.rx ?? 0), pose.ry - (at.ry ?? 0)) < 0.03) held++
        }
      }
      expect(held / all, id).toBeGreaterThan(0.45)
    }
  })

  it('lets go of any of them without a jump, whatever the table asks and whenever', () => {
    for (const id of CAST_IDS) {
      const { manner } = STYLISED_CAST[id]
      for (let n = 0; n < 4; n++) {
        const from = settlesAt(manner, n)
        // As they start to settle, half way there, and once they are comfortable.
        for (const [i, wait] of [0.2, 1.3, 5].entries()) {
          const gesture = (['check', 'fold', 'bet'] as const)[i] ?? 'check'
          const called: Beat[] = [{ at: from + wait, gesture }]
          let last = poseAt(manner, called, [], from)
          for (let t = from; t < from + wait + 4; t += 1 / 120) {
            const pose = poseAt(manner, called, [], t)
            expect(hands(pose, last), `${id} ${gesture} at ${t.toFixed(2)}`).toBeLessThan(0.03)
            last = pose
          }
        }
      }
    }
  })
})

describe('neighbours at a full table', () => {
  it('never shift within two seconds of each other, and never sit alike side by side', () => {
    let settled = 0
    let turns = 0
    for (const room of ['b', 'f', 'k', 'night', 'train', 'river']) {
      arrange(8, companyOf(room))
      for (const seat of SEATS.slice(0, -1)) {
        const next = SEATS[seat.index + 1]
        if (next === undefined) continue
        const [a, b] = [STYLISED_CAST[seat.id].manner, STYLISED_CAST[next.id].manner]
        for (let n = 0; n < 60; n++) {
          const [from, to] = [settlesAt(a, n), settlesAt(a, n + 1)]
          const way = attitudeAt(a, n)
          turns++
          if (way !== undefined) settled++
          for (let m = Math.max(0, n - 3); m < n + 4; m++) {
            const [since, until] = [settlesAt(b, m), settlesAt(b, m + 1)]
            const pair = `${room}: ${seat.id} ${n}, ${next.id} ${m}`
            expect(Math.abs(from - since), pair).toBeGreaterThan(2)
            if (way !== undefined && since < to && until > from)
              expect(attitudeAt(b, m), pair).not.toBe(way)
          }
        }
      }
    }
    // And each of them goes from one to the next without a jump, wherever they sit.
    for (const { id } of SEATS) {
      const { manner } = STYLISED_CAST[id]
      let last = poseAt(manner, [], [], 0)
      for (let t = 0; t < 150; t += 1 / 60) {
        const pose = poseAt(manner, [], [], t)
        expect(hands(pose, last), `${id} at ${t.toFixed(2)}`).toBeLessThan(0.05)
        last = pose
      }
    }
    // Giving way is the exception: most of the time they are still sitting some way of their own.
    expect(settled / turns).toBeGreaterThan(0.55)
    arrange(6)
  })
})

describe('where people look', () => {
  it('never depends on what has not happened yet', () => {
    const hand = [...DEMO_HAND].sort((a, b) => a.at - b.at)
    for (const others of [5, 8]) {
      arrange(others)
      for (const { index } of SEATS) {
        const whole = looksFor(index, hand)
        for (let i = 1; i < hand.length - 1; i++) {
          const soFar: readonly Act[] = hand.slice(0, i)
          const next = hand[i]?.at ?? 0
          const before = (look: { at: number }) => look.at < next
          expect(looksFor(index, soFar).filter(before), `${index} before ${next}`).toEqual(
            whole.filter(before),
          )
        }
      }
    }
    arrange(6)
  })

  it('looks away from somebody taking their time, and back again', () => {
    arrange(5)
    const slow: Act[] = [
      { at: 0, kind: 'bet', seat: 1, amount: 300 },
      { at: 3, kind: 'turn', seat: 2 },
    ]
    for (const { index } of SEATS) {
      const during = looksFor(index, slow).filter((look) => look.at > 3)
      expect(during.length, `${index}`).toBeGreaterThan(2)
      // All of it is off the moment they act.
      const done: Act[] = [...slow, { at: 6, kind: 'check', seat: 2 }]
      const after = looksFor(index, done).filter((look) => look.at > 7)
      expect(after, `${index}`).toEqual([])
    }
    arrange(6)
  })

  it('moves the eyes before the head', () => {
    const looks = [{ at: 1, yaw: 40, pitch: 10 }]
    const { eyes, head } = gazeAt(looks, 1.13)
    expect(eyes.yaw).toBeCloseTo(40)
    expect(head.yaw).toBeLessThan(1)
    expect(gazeAt(looks, 2).head.yaw).toBeCloseTo(40)
  })
})
