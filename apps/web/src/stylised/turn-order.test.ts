import { describe, expect, it } from 'vitest'
import { LiveTable, unseen } from './live'
import { contact } from './stage'

const seats = [0, 1, 2, 3, 4]
const stacks = [10_000, 10_000, 10_000, 10_000, 10_000]

describe('who acts when', () => {
  it('never lets anybody act over the top of the player before them', () => {
    const table = new LiveTable()
    table.begin(10, seats, stacks)
    // The news comes faster than it can be shown.
    table.commit(14, 0, 400)
    table.check(14.1, 1)
    table.fold(14.2, 2)
    table.commit(14.3, 3, 900)
    table.fold(14.4, 4)
    const acted = table.state.hand.filter((act) => /^(bet|allin|check|fold)$/.test(act.kind))
    expect(acted.map((act) => ('seat' in act ? act.seat : -1))).toEqual([0, 1, 2, 3, 4])
    acted.slice(1).forEach((act, i) => {
      const before = acted[i]
      if (before === undefined) return
      const done = before.kind === 'bet' ? contact(before).release : before.at + 0.5
      expect(act.at).toBeGreaterThanOrEqual(done)
    })
  })

  it('turns nothing over until the last of them has been seen to', () => {
    const table = new LiveTable()
    table.begin(10, seats, stacks)
    table.check(16, 4)
    table.sweep(16.05)
    table.board(16.05, ['As', 'Kd', '7c'])
    const board = table.state.hand.find((act) => act.kind === 'board')
    expect(board?.at).toBeGreaterThan(16.5)
  })

  it('lets the last act of a street stand before the bets are taken in', () => {
    const table = new LiveTable()
    table.begin(10, seats, stacks)
    table.commit(16, 3, 400)
    table.commit(16, 4, 400)
    table.sweep(16.05)
    const last = table.state.hand.findLast((act) => act.kind === 'bet')
    const swept = table.state.hand.find((act) => act.kind === 'gather')
    if (last?.kind !== 'bet' || swept === undefined) throw new Error('nothing was done')
    expect(swept.at - contact(last).release).toBeGreaterThan(0.6)
  })

  it('answers the viewer at once', () => {
    const table = new LiveTable()
    table.begin(10, [...seats, 8], [...stacks, 0, 0, 0, 10_000])
    table.commit(20, 0, 400)
    table.check(20.1, 8)
    expect(table.state.hand.find((act) => act.kind === 'check')?.at).toBeCloseTo(20.1, 1)
  })

  it('knows who has still to be seen doing what they did', () => {
    const table = new LiveTable()
    table.begin(10, seats, stacks)
    table.commit(20, 0, 400)
    table.check(20.1, 1)
    const { hand } = table.state
    expect(unseen(hand, 20.1)).toEqual({ places: [1], behind: true, fresh: true })
    expect(unseen(hand, 40)).toEqual({ places: [], behind: false, fresh: false })
  })
})
