import { describe, expect, it } from 'vitest'
import { marksShown, type SeatMark } from '@/lib/seat-marks'

const call = (amount: number): SeatMark => ({ flag: { label: 'CALL', tone: 'commit' }, amount })
const fold: SeatMark = { flag: { label: 'FOLD', tone: 'quiet' }, amount: 0 }
const none = new Map<number, SeatMark>()

describe('marks over heads', () => {
  it('says nothing of what has not been seen yet', () => {
    const known = new Map([
      [1, call(500)],
      [2, fold],
    ])
    expect([...marksShown(none, known, { pending: [2], behind: true }).keys()]).toEqual([1])
    expect([...marksShown(none, known, { pending: [], behind: false }).keys()]).toEqual([1, 2])
  })

  it('keeps the last street up until the table has caught up with it', () => {
    const before = new Map([[1, call(500)]])
    expect(marksShown(before, none, { pending: [], behind: true }).size).toBe(1)
    expect(marksShown(before, none, { pending: [], behind: false }).size).toBe(0)
  })

  it('goes straight through where there is no room to wait for, and is the same when nothing changed', () => {
    const known = new Map([[1, call(500)]])
    const shown = marksShown(none, known, null)
    expect(shown.size).toBe(1)
    expect(marksShown(shown, new Map([[1, call(500)]]), null)).toBe(shown)
  })
})
