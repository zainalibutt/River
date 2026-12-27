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
  /** Whether the last thing anybody did has only just been done. */
  fresh?: boolean
  /** The seat seen to be the one to act. */
  acting?: number | null
}

const same = (one: SeatMark, other: SeatMark | undefined) =>
  other?.flag.label === one.flag.label && other.amount === one.amount

/**
 * The marks to be seen now. The game knows what somebody did before their hand has moved, and
 * wipes the slate for the next card while the last bet is still in the air: a mark waits for the
 * one, and stays for the other. `heard` is everything said since the table last caught up: whoever
 * closes a street is wiped from the slate before they are seen to move, and is owed their mark.
 * Returns what it was given when nothing has changed.
 */
export function marksShown(
  before: ReadonlyMap<number, SeatMark>,
  known: ReadonlyMap<number, SeatMark>,
  shown: Shown | null,
  heard: ReadonlyMap<number, SeatMark> = known,
): ReadonlyMap<number, SeatMark> {
  const next = new Map<number, SeatMark>()
  if (shown?.behind || shown?.fresh) {
    for (const [seat, mark] of before) {
      // What is still to be seen cannot have been said already.
      const early = shown.pending.includes(seat) && same(mark, known.get(seat))
      if (!early) next.set(seat, mark)
    }
    for (const [seat, mark] of heard) if (!shown.pending.includes(seat)) next.set(seat, mark)
  }
  for (const [seat, mark] of known) if (!shown?.pending.includes(seat)) next.set(seat, mark)
  const unchanged =
    next.size === before.size && [...next].every(([seat, mark]) => same(mark, before.get(seat)))
  return unchanged ? before : next
}
