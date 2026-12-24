import type { SeatActionFlag } from '@/components/table-pieces'

/** What is said over somebody's head once they have done it. */
export interface SeatMark {
  flag: SeatActionFlag
  amount: number
}

/** How far the people at the table have got with what the game already knows. */
export interface Shown {
  /** Seats that have still to be seen doing what they did. */
  pending: readonly number[]
  /** Whether anything at all is still on its way. */
  behind: boolean
}

/**
 * The marks to be seen now. The game knows what somebody did before their hand has moved, and
 * wipes the slate for the next card while the last bet is still in the air: a mark waits for the
 * one, and stays for the other. Returns what it was given when nothing has changed.
 */
export function marksShown(
  before: ReadonlyMap<number, SeatMark>,
  known: ReadonlyMap<number, SeatMark>,
  shown: Shown | null,
): ReadonlyMap<number, SeatMark> {
  const next = new Map<number, SeatMark>()
  if (shown?.behind) for (const [seat, mark] of before) next.set(seat, mark)
  for (const [seat, mark] of known) if (!shown?.pending.includes(seat)) next.set(seat, mark)
  const same =
    next.size === before.size &&
    [...next].every(([seat, mark]) => {
      const was = before.get(seat)
      return was?.flag.label === mark.flag.label && was.amount === mark.amount
    })
  return same ? before : next
}
