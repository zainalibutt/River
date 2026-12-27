/**
 * Who comes and who goes at a table that anybody may sit down at.
 *
 * Some of the regulars stay all night, some for a few hands, and now and then somebody comes in, puts the
 * whole of it in the middle and leaves again. The house champion never gets up. Everything here is chance
 * and how long somebody has been sitting: nothing about anybody's cards decides who leaves.
 */

import type { Rng } from '@river/engine'
import type { RoomEvent, ShownCards } from './protocol.js'

export interface Visit {
  /** Hands they have been here for, and how many they mean to stay for. */
  hands: number
  stays: number
  /** Here for one hand, all of it. */
  plunger: boolean
}

/** No table is left with fewer opponents than this, nor with more chairs waiting. */
const [FEWEST, WAITING] = [2, 2]
/** How often somebody goes after a hand they had everything in, and how often an empty chair is taken. */
const [SHAKEN, TAKEN] = [0.3, 0.5]

const between = (rng: Rng, low: number, high: number) => low + Math.floor(rng() * (high - low + 1))

/** `opening` for those already sitting when the first person comes in, none of whom is passing through. */
export function visitFor(rng: Rng, opening: boolean): Visit {
  const kind = opening ? 0.2 + rng() * 0.8 : rng()
  if (kind < 0.09) return { hands: 0, stays: 1, plunger: true }
  if (kind < 0.2) return { hands: 0, stays: between(rng, 1, 2), plunger: false }
  if (kind < 0.55) return { hands: 0, stays: between(rng, 3, 9), plunger: false }
  return { hands: 0, stays: between(rng, 12, 70), plunger: false }
}

/** Counts the hand that has just ended, and says who gets up after it: one at a time, or nobody. */
export function whoLeaves(
  visits: Map<string, Visit>,
  regular: string,
  allIn: ReadonlySet<string>,
  rng: Rng,
): string | null {
  for (const visit of visits.values()) visit.hands += 1
  if (visits.size <= FEWEST) return null
  const ready = [...visits].filter(
    ([id, visit]) =>
      id !== regular && (visit.hands >= visit.stays || (allIn.has(id) && rng() < SHAKEN)),
  )
  // Whoever came to put it all in goes first, and the rest in no order.
  return (
    (ready.find(([, visit]) => visit.plunger) ?? ready[Math.floor(rng() * ready.length)])?.[0] ??
    null
  )
}

/** How many of the table's chairs are to have somebody in them for the next hand. */
export function chairsFilled(wanted: number, seated: number, rng: Rng): number {
  const empty = wanted - seated
  if (empty <= 0) return wanted
  if (empty > WAITING) return wanted - WAITING
  return rng() < TAKEN ? seated + 1 : seated
}

/** How often one of the house's players turns over a hand they did not have to, by how it ended. */
const SHOWS = { won: 0.24, lost: 0.12 } as const

/**
 * Who shows a hand nobody has to see, once it is over, and how much of it. It goes by how the hand
 * ended and by nothing else: never by what the cards are, which would say something of the next.
 */
export function whoShows(
  events: readonly RoomEvent[],
  isBot: (playerId: string) => boolean,
  luck: () => number,
): { playerId: string; which: ShownCards } | null {
  const won = events.find((event) => event.kind === 'uncontested')
  const told = events.find((event) => event.kind === 'showdown')
  const [playerId, often] =
    won?.kind === 'uncontested'
      ? [won.playerId, SHOWS.won]
      : [told?.kind === 'showdown' ? told.mucked?.at(-1) : undefined, SHOWS.lost]
  if (playerId === undefined || !isBot(playerId) || luck() >= often) return null
  const much = luck()
  return { playerId, which: much < 0.6 ? 'both' : much < 0.8 ? 'first' : 'second' }
}
