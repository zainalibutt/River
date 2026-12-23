import { afterAll, describe, expect, it } from 'vitest'
import { handful } from './chips'
import { inOrder } from './dealer-order'
import { boardUp, burnedAt, dealerBeats, STREET, stintsOf } from './dealing'
import { EngineTable } from './engine-table'
import { columnsFor, type Disc, discsAt } from './heaps'
import { LiveTable } from './live'
import { boardAt, pilesAt } from './pieces'
import { type Act, arrange, contact, DEMO_HAND, DEMO_LENGTH, DEMO_STACKS } from './stage'

arrange(6)
afterAll(() => arrange(6))
const worth = (discs: readonly Disc[]) => discs.reduce((sum, disc) => sum + disc.value, 0)
const total = (stacks: readonly number[]) => stacks.reduce((sum, stack) => sum + stack, 0)
/** The same acts in some other order, always the same one. */
const muddled = (hand: readonly Act[], by: number) =>
  hand
    .map((act, i) => ({ act, k: Math.sin(i * 12.9898 + by * 78.233) }))
    .sort((a, b) => a.k - b.k)
    .map(({ act }) => act)
const STACKS = [5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000]

describe('a hand told in the wrong order', () => {
  it('is put right, and one with nothing wrong is left exactly as it is', () => {
    const told = inOrder(DEMO_HAND)
    // Every act is the very one that was told, at its own time.
    expect(new Set(told)).toEqual(new Set(DEMO_HAND))
    for (const act of told) expect(DEMO_HAND).toContain(act)
    expect(inOrder([...told])).toEqual(told)
    const right = [...told]
    expect(inOrder(right)).toBe(right)
    expect(inOrder(muddled(DEMO_HAND, 1)).map(({ at }) => at)).toEqual(told.map(({ at }) => at))
  })

  it('has every chip where it would have been', () => {
    for (const by of [1, 2, 3]) {
      const hand = muddled(DEMO_HAND, by)
      for (let t = 0; t < DEMO_LENGTH; t += 0.4) {
        expect(discsAt(hand, DEMO_STACKS, t), `${t}`).toEqual(discsAt(DEMO_HAND, DEMO_STACKS, t))
        expect(pilesAt(hand, DEMO_STACKS, t), `${t}`).toEqual(pilesAt(DEMO_HAND, DEMO_STACKS, t))
      }
    }
  }, 60_000)

  it('sweeps up a bet that was only heard of after the sweep', () => {
    const bet: Act = { at: 1, kind: 'bet', seat: 1, amount: 400 }
    const gather: Act = { at: 5, kind: 'gather' }
    const pot = (hand: readonly Act[]) =>
      pilesAt(hand, STACKS, 9).filter(({ rest }) => rest === undefined)
    expect(pot([gather, bet])).toEqual(pot([bet, gather]))
    expect(total(pot([gather, bet]).map(({ amount }) => amount))).toBe(400)
  })

  it('has as many streets up, the same cards burned, and the same work for the conductor', () => {
    const hand = muddled(DEMO_HAND, 2)
    for (let t = 0; t < DEMO_LENGTH; t += 0.25) {
      expect(boardUp(hand, t), `${t}`).toBe(boardUp(DEMO_HAND, t))
      for (const nth of [0, 1, 2])
        expect(burnedAt(hand, nth, t), `${nth} at ${t}`).toEqual(burnedAt(DEMO_HAND, nth, t))
    }
    const told = (acts: readonly Act[]) => stintsOf(acts).map(({ at, left }) => [at, left])
    expect(told(hand)).toEqual(told(DEMO_HAND))
    expect(dealerBeats(hand).length).toBe(dealerBeats(DEMO_HAND).length)
  })
})

describe('a sweep begun with a bet still on its way', () => {
  const bets: Act[] = [
    { at: 0, kind: 'bet', seat: 0, amount: 300 },
    { at: 3, kind: 'bet', seat: 1, amount: 900, big: true },
  ]
  const { grip, release } = contact(bets[1] as Act)

  it('waits for it, and nothing appears that was not there', () => {
    for (const at of [3.01, grip + 0.01, (grip + release) / 2, release - 0.01]) {
      const hand: Act[] = [
        ...bets,
        { at, kind: 'gather' },
        { at: at + 1.5, kind: 'win', seat: 0, big: false },
      ]
      let last = discsAt(hand, STACKS, 0)
      for (let t = 0; t < 12; t += 1 / 120) {
        const now = discsAt(hand, STACKS, t)
        expect(worth(now), `${t}`).toBe(total(STACKS))
        expect(total(pilesAt(hand, STACKS, t).map(({ amount }) => amount))).toBe(total(STACKS))
        // Change is put on top of others: along the felt no chip is anywhere that none was near.
        for (const disc of now) {
          const near = Math.min(...last.map((was) => Math.hypot(was.x - disc.x, was.z - disc.z)))
          if (near >= 0.05) expect(near, `sweep at ${at}, ${t.toFixed(3)}`).toBeLessThan(0.05)
        }
        last = now
      }
      const swept = pilesAt([...bets, { at, kind: 'gather' }], STACKS, 11)
      expect(swept.find(({ rest }) => rest === undefined)?.amount).toBe(1200)
      expect(swept.some(({ rest }) => rest === 'bet')).toBe(false)
    }
  }, 60_000)
})

describe('the hand before', () => {
  it('takes no cards out of this one', () => {
    const over = 100
    const later = DEMO_HAND.map((act) => ({ ...act, at: act.at + over }))
    const first = later[0]?.at ?? over
    // As it is remembered at a table: without its deal.
    const past = DEMO_HAND.filter((act) => act.kind !== 'deal')
    const boards = (acts: readonly Act[]) =>
      stintsOf(acts)
        .filter(({ at }) => at > first)
        .map(({ at, left }) => [at, left])
    for (const before of [past, DEMO_HAND])
      expect(boards([...before, ...later]).slice(-6)).toEqual(boards(later).slice(-6))
    for (let t = first; t < over + 32; t += 0.5)
      expect(boardUp([...DEMO_HAND, ...later], t), `${t}`).toBe(boardUp(later, t))
  })
})

describe('a street in his hands', () => {
  it('has a back on both sides until he begins to turn it over', () => {
    for (const act of DEMO_HAND) {
      if (act.kind !== 'board') continue
      const { turn } = STREET[act.from === 0 ? 'flop' : act.from === 3 ? 'turn' : 'river']
      let [hidden, open] = [0, 0]
      for (let i = act.from; i < act.from + act.count; i++)
        for (let t = act.at; t < act.at + 6; t += 1 / 60) {
          const card = boardAt(DEMO_HAND, i, t)
          if (card === null) continue
          if (t < act.at + turn) {
            expect(card.shown, `${i} at ${(t - act.at).toFixed(2)}`).toBe(false)
            hidden++
          } else if (card.flip > 0) {
            expect(card.shown).toBe(true)
            open++
          }
        }
      expect(Math.min(hidden, open)).toBeGreaterThan(5)
    }
  })
})

describe('an amount', () => {
  it('is the same chips whatever was asked for before it', () => {
    for (const amount of [400, 1500, 5000, 7900])
      for (const inPlay of [8000, 9000, 12_000, 15_999, 30_000, 45_000])
        expect(columnsFor(amount, inPlay), `${amount} of ${inPlay}`).toEqual(
          handful(amount, inPlay),
        )
  })
})

describe('a table being played', () => {
  it('tells everything in order, with every bet down before it is swept', () => {
    for (const others of [5, 8]) {
      arrange(others)
      const live = new LiveTable()
      const engine = new EngineTable(live, 'late')
      // Seconds late, so that a great deal arrives at once.
      for (let t = 0; t < 400; t += 3.7) {
        for (let said = 0; said < 400 && engine.play(t); said++);
        const { hand } = live.state
        hand.forEach((act, i) => {
          expect(act.at).toBeGreaterThanOrEqual(hand[i - 1]?.at ?? 0)
          if (act.kind !== 'gather') return
          for (const bet of hand.slice(0, i))
            if (bet.kind === 'bet' || bet.kind === 'allin')
              expect(contact(bet).release).toBeLessThanOrEqual(act.at)
        })
      }
    }
    arrange(6)
  })
})
