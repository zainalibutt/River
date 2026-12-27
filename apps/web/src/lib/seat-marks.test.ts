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

  it('shows whoever closed the street, though the slate was wiped before they moved', () => {
    const heard = new Map([[4, call(900)]])
    const waits = { pending: [4], behind: true, fresh: false }
    expect(marksShown(none, none, waits, heard).size).toBe(0)
    const seen = marksShown(none, none, { ...waits, pending: [] }, heard)
    expect(seen.get(4)?.amount).toBe(900)
    // And it can be read for a moment after the last chip is down.
    expect(marksShown(seen, none, { pending: [], behind: false, fresh: true }, heard).size).toBe(1)
    expect(marksShown(seen, none, { pending: [], behind: false, fresh: false }, none).size).toBe(0)
  })

  it('takes back what was said before the hand had moved', () => {
    const known = new Map([[3, call(500)]])
    expect(marksShown(known, known, { pending: [3], behind: true }).size).toBe(0)
    // But what they did the time before stays until the new thing is seen.
    const raised = new Map([[3, call(900)]])
    expect(marksShown(known, raised, { pending: [3], behind: true }).get(3)?.amount).toBe(500)
  })

  it('goes straight through where there is no room to wait for, and is the same when nothing changed', () => {
    const known = new Map([[1, call(500)]])
    const shown = marksShown(none, known, null)
    expect(shown.size).toBe(1)
    expect(marksShown(shown, new Map([[1, call(500)]]), null)).toBe(shown)
  })
})
