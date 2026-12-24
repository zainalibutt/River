import { describe, expect, it } from 'vitest'
import { servedAt } from './dealing'
import { entrance, entranceHush, entranceLooks } from './entrance'
import { type Act, fromSeat, HERO } from './stage'

const places = [HERO, 0, 1, 2, 3, 4, 5]
const deal: Act = { kind: 'deal', at: 3, places }
const item = { id: 'suit-last-word', tier: 5, wornAt: 1 }
const first = Math.max(...places.map((p) => servedAt(3, p))) + 2
const usual = [
  { at: -1, yaw: 12, pitch: 4 },
  { at: first + 0.5, yaw: 39, pitch: 8 },
]
const seen = new Set<string>()

describe('The Entrance', () => {
  it('waits for the first deal after dressing, and remembers each piece separately', () => {
    expect(entrance([], places, item, seen)).toBeNull()
    expect(entrance([deal], places, { ...item, wornAt: 4 }, seen)).toBeNull()
    expect(entrance([deal], places, item, new Set([item.id]))).toBeNull()
    expect(entrance([deal], places, item, new Set(['suit-chairman']))?.at).toBeCloseTo(first)
    expect(entrance([deal], [HERO], item, seen)).toBeNull()
  })
  it('starts with a neighbour and follows across the table after four tenths', () => {
    const result = entrance([deal], places, item, seen)
    if (!result) throw new Error('Nobody looked')
    const [x, , z] = fromSeat(HERO, 0, 0, 0)
    const distance = (seat: number) => {
      const [a, , b] = fromSeat(seat, 0, 0, 0)
      return Math.hypot(a - x, b - z)
    }
    const others = places.slice(1).sort((a, b) => distance(a) - distance(b))
    expect([...result.looks.keys()]).toEqual([others[0], others.at(-1)])
    const [near, far] = [...result.looks.values()]
    expect(near?.[0]?.at).toBeCloseTo(first)
    expect(near?.[1]?.pitch).toBeGreaterThan(near?.[0]?.pitch ?? 0)
    expect(near?.[2]?.pitch).toBe(near?.[0]?.pitch)
    expect(far?.[0]?.at).toBeCloseTo(first + 0.4)
    expect(entranceLooks(usual, others[0] ?? -1, result).at(-1)).toEqual({
      ...usual[1],
      at: first + 0.9,
    })
    expect(entranceLooks(usual, HERO, result)).toBe(usual)
  })
  it('waits through any turn and cancels the second look if another begins', () => {
    const turn: Act = { kind: 'turn', at: first - 0.1, seat: 1 }
    expect(entrance([deal, turn], places, item, seen)).toBeNull()
    const acts: Act[] = [deal, turn, { kind: 'check', seat: 1, at: first + 1 }]
    expect(entrance(acts, places, item, seen)?.at).toBeGreaterThan(first + 1)
    const interrupted = entrance([deal, { ...turn, at: first + 0.2 }], places, item, seen)
    expect(interrupted?.looks.size).toBe(1)
    expect(interrupted?.cap[0]?.until).toBeCloseTo(first + 0.2)
    expect(entranceHush(interrupted, first + 0.21)).toBe(0)
  })
  it('gives Lost Luggage one tactful glance, then adds a nod, quiet and the cap by tier', () => {
    const lost = entrance([deal], places, { ...item, id: 'suit-lost-luggage', tier: 1 }, seen)
    expect(lost?.looks.size).toBe(1)
    expect([...(lost?.looks.values() ?? [])][0]?.at(-1)?.yaw).toBe(0)
    for (const tier of [1, 2, 3, 4, 5]) {
      const result = entrance([deal], places, { ...item, tier }, seen)
      expect([...(result?.looks.values() ?? [])][0]).toHaveLength(tier >= 3 ? 5 : 3)
      expect(entranceHush(result, first + 0.5)).toBe(tier >= 4 ? 1 : 0)
      expect(entranceHush(result, first + 1)).toBe(0)
      expect(result?.cap.length).toBe(tier === 5 ? 1 : 0)
    }
  })
})
