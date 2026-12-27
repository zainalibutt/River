import { describe, expect, it } from 'vitest'
import { CHIPS, handful, kindOf, worthAt } from './chips'
import { frameOf } from './dealer-hands'
import { EACH, handsAt, PACK, packAt, ROWS } from './dealer-work'
import { boarded, burnedAt, shufflesIn, stintsOf } from './dealing'
import { EngineTable } from './engine-table'
import { LiveTable } from './live'
import { holeAt } from './pieces'
import { FELT } from './rig'
import { type Act, arrange, DEMO_HAND, DEMO_LENGTH, drawnInAt, HERO, SEATS } from './stage'

const cards = new Float32Array(PACK * EACH)
const upTo = (hand: readonly Act[], t: number) => hand.filter((act) => act.at <= t)

describe('the conductor', () => {
  it('has every card of the pack in one place and only one, all through a hand', () => {
    for (const others of [5, 8]) {
      arrange(others)
      const stints = stintsOf(DEMO_HAND)
      const drawn = drawnInAt(DEMO_HAND) ?? Number.POSITIVE_INFINITY
      for (let t = 1.7; t < Math.min(drawn, DEMO_LENGTH); t += 0.05) {
        let out = 0
        for (const seat of [...SEATS.map(({ index }) => index), HERO])
          for (const which of [0, 1]) if (holeAt(DEMO_HAND, seat, which, t, 0) !== null) out++
        for (const act of DEMO_HAND)
          if (act.kind === 'board')
            for (let i = act.from; i < act.from + act.count; i++)
              if (boarded(DEMO_HAND, act, i, t) !== null) out++
        for (const nth of [0, 1, 2]) if (burnedAt(DEMO_HAND, nth, t) !== null) out++
        expect(packAt(stints, t, cards) + out, `${others} at ${t.toFixed(2)}`).toBe(PACK)
      }
    }
    arrange(6)
  })

  it('moves neither hand nor pack faster than a hand goes, told of things only as they happen', () => {
    const win = DEMO_HAND.findLast((act) => act.kind === 'win') as Act
    const next = (gap: number): Act[] => [
      ...DEMO_HAND.filter((act) => act.kind !== 'deal' && act.at <= win.at),
      { at: win.at + gap, kind: 'deal' },
    ]
    for (const [hand, from, to] of [
      [DEMO_HAND, 0, DEMO_LENGTH + 4],
      ...[3, 4.4, 5.8, 7.1].map((gap) => [next(gap), win.at, win.at + gap + 2] as const),
    ] as const) {
      let last: { r: readonly number[]; l: readonly number[] } | null = null
      const before = new Float32Array(PACK * EACH)
      let had = 0
      for (let t = from; t < to; t += 1 / 120) {
        const stints = stintsOf(upTo(hand, t))
        const { r, l } = handsAt(stints, t)
        const now = { r: frameOf('r', r).p, l: frameOf('l', l).p }
        for (const side of ['r', 'l'] as const) {
          const [a, b] = [now[side], last?.[side] ?? now[side]]
          const far = Math.hypot(a[0] - (b[0] ?? 0), a[1] - (b[1] ?? 0), a[2] - (b[2] ?? 0))
          expect(far, `${side} at ${t.toFixed(2)}`).toBeLessThan(0.03)
        }
        last = now
        // The bottom card is never given away: where it goes, the pack goes.
        const has = packAt(stints, t, cards)
        const mid = Math.floor(ROWS / 2) * 3
        if (had > 0 && has > 0)
          expect(
            Math.hypot(...[0, 1, 2].map((k) => (cards[mid + k] ?? 0) - (before[mid + k] ?? 0))),
            `pack at ${t.toFixed(2)}`,
          ).toBeLessThan(0.035)
        before.set(cards)
        had = has
      }
    }
  })

  it('is as steady when nobody wrote the hand, whoever is dealt out of it', () => {
    for (const others of [5, 8]) {
      arrange(others)
      const live = new LiveTable()
      const engine = new EngineTable(live, 'c')
      let last: (readonly number[])[] | null = null
      for (let t = 0; t < 75; t += 1 / 60) {
        for (let said = 0; said < 400 && engine.play(t); said++);
        const { r, l } = handsAt(stintsOf([...live.state.past, ...live.state.hand]), t)
        const now = [frameOf('r', r).p, frameOf('l', l).p]
        now.forEach(([x, y, z], side) => {
          const [a = x, b = y, c = z] = last?.[side] ?? []
          expect(Math.hypot(x - a, y - b, z - c), `${others} at ${t.toFixed(2)}`).toBeLessThan(0.06)
        })
        last = now
      }
    }
    arrange(6)
  }, 60_000)

  it('keeps the pack out of the felt', () => {
    const stints = stintsOf(DEMO_HAND)
    for (let t = 0; t < DEMO_LENGTH + 8; t += 0.06) {
      const has = packAt(stints, t, cards)
      for (let i = 0; i < has; i++)
        for (let row = 0; row < ROWS; row++)
          expect(cards[i * EACH + row * 3 + 1], `${t.toFixed(2)}`).toBeGreaterThan(FELT - 0.001)
    }
  }, 60_000)

  it('says when there is something to hear in a shuffle, in the order it is done', () => {
    const [shuffle] = shufflesIn(DEMO_HAND)
    expect(shuffle).toBeDefined()
    if (shuffle === undefined) return
    const { riffle, bridge, squares, cuts, down } = shuffle.heard
    const order = [...riffle, ...bridge, ...squares, ...cuts, down]
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })
})

describe('the two chips', () => {
  it('are worth one thing each for as long as the same money is on the table', () => {
    for (const inPlay of [900, 12_345, 70_000, 4_500_000, 99_999_999_999]) {
      const worth = worthAt(inPlay)
      for (const share of [0.0007, 0.01, 0.11, 0.5, 1]) {
        const amount = Math.max(1, Math.floor(inPlay * share))
        const columns = handful(amount, inPlay)
        expect(columns.reduce((sum, { value, count }) => sum + value * count, 0)).toBe(amount)
        const odd = columns.filter(({ value }) => kindOf(value, worth) === 'odd')
        // What does not come out even is one chip by itself, worth less than a small one.
        expect(odd.length).toBeLessThanOrEqual(1)
        for (const { value, count } of odd) {
          expect(count).toBe(1)
          expect(value).toBeLessThan(worth.small)
        }
      }
    }
    expect(CHIPS.small.wide).toBeLessThan(0.75 * CHIPS.big.wide)
  })

  it('show who has more: a deeper stack is a bigger one, and a short one has no big chips', () => {
    for (const inPlay of [250_000, 900_000, 1_700_000]) {
      const room = (share: number) =>
        handful(inPlay * share, inPlay).reduce(
          (sum, { value, count }) =>
            sum + count * (kindOf(value, worthAt(inPlay)) === 'big' ? 2.2 : 1),
          0,
        )
      const sizes = [0.02, 0.05, 0.11, 0.22, 0.45, 0.9].map(room)
      for (const [i, size] of sizes.entries())
        if (i > 0) expect(size, `${inPlay} ${i}`).toBeGreaterThan(1.12 * (sizes[i - 1] ?? 0))
      expect(
        handful(inPlay * 0.02, inPlay).some(({ value }) => value === worthAt(inPlay).big),
      ).toBe(false)
    }
  })
})
