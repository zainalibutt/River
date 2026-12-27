import { afterAll, describe, expect, it } from 'vitest'
import { LiveTable } from './live'
import { arrange, HERO } from './stage'

arrange(6)
afterAll(() => arrange(6))
const STACKS = Array.from({ length: 9 }, () => 5000)

describe('the blinds', () => {
  for (const [small, big] of [
    [1, 2],
    [5, HERO],
    [HERO, 0],
  ] as const)
    it(`go in while the cards come round, and are read after: ${small} and ${big}`, () => {
      const table = new LiveTable()
      table.begin(10, [0, 1, 2, 3, 4, 5, HERO], STACKS)
      table.own(['Ah', 'Kd'])
      table.commit(10.2, small, 50)
      table.commit(10.2, big, 100)
      table.turn(10.3, 3)
      const { hand } = table.state
      const deal = hand.find((act) => act.kind === 'deal')?.at ?? 0
      for (const seat of [small, big]) {
        const bet = hand.find((act) => act.kind === 'bet' && act.seat === seat)
        const reads = hand.find(
          (act) =>
            (act.kind === 'look' || (act.kind === 'mood' && act.gesture === 'peek')) &&
            act.seat === seat,
        )
        expect(bet?.at).toBeLessThan(deal + 1.6)
        expect(reads?.at).toBeGreaterThan((bet?.at ?? 0) + 0.8)
      }
      expect([...hand].sort((a, b) => a.at - b.at)).toEqual(hand)
    })

  it('are only the first chips anybody puts in: a raise waits for its owner to have read', () => {
    const table = new LiveTable()
    table.begin(10, [0, 1, 2], STACKS)
    table.turn(10.3, 1)
    table.commit(10.4, 1, 300)
    const at = (kind: string) => table.state.hand.find((act) => act.kind === kind)?.at ?? 0
    expect(at('bet')).toBeGreaterThan(at('turn'))
    expect(at('bet')).toBeGreaterThan(at('mood'))
  })
})
