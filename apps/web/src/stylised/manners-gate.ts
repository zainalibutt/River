/**
 * When somebody at the table may play about: with what is theirs on the rail, with a gesture, with a look
 * at a neighbour's new coat. One answer for all of it, so that nothing done for pleasure is ever in the way
 * of the game or says anything about it.
 *
 * It follows from what everybody at the table has seen. A moment that is still going on has no end yet.
 */

import { FLIGHT, pitchedAt, servedAt } from './dealing'
import { gestureLength } from './motion'
import { type Act, contact, tempo } from './stage'

export type Span = readonly [from: number, to: number]

/** How long somebody has to look at their cards before nobody waits for them to any longer. */
const LOOK = 2
/** After the pot has been pushed, before anybody moves again; and after a hand has let go of its own chips. */
const [SETTLED, BACK] = [0.8, 0.7]

const NOT_YET = Number.POSITIVE_INFINITY

/** Every time that this seat should keep its hands to itself, in no order and one over another. */
export function shutFor(acts: readonly Act[], seat: number): Span[] {
  const spans: Span[] = []
  /** When it is over for everybody: the last of the pot in front of whoever won it. */
  const settled = (from: number): number => {
    let end = NOT_YET
    for (const act of acts.slice(from + 1)) {
      if (act.kind === 'deal') return Math.min(end, act.at)
      if (act.kind === 'win')
        end = Math.max(end === NOT_YET ? 0 : end, contact(act).release + SETTLED)
    }
    return end
  }
  acts.forEach((act, i) => {
    const own = 'seat' in act && act.seat === seat
    if (act.kind === 'turn' && own) {
      const over = acts
        .slice(i + 1)
        .find(
          (next) =>
            next.kind === 'deal' ||
            next.kind === 'reveal' ||
            next.kind === 'win' ||
            next.kind === 'board' ||
            (next.kind === 'turn' && next.seat !== seat) ||
            ('seat' in next && next.seat === seat && !['turn', 'mood', 'look'].includes(next.kind)),
        )
      spans.push([act.at, over?.at ?? NOT_YET])
    } else if (act.kind === 'deal' && (act.places === undefined || act.places.includes(seat))) {
      const served = servedAt(act.at, seat)
      const looked = acts.slice(i + 1).flatMap((next) => {
        if (!('seat' in next) || next.seat !== seat) return []
        if (next.kind === 'look') return [Math.max(served, next.until)]
        if (next.kind === 'mood' && next.gesture === 'peek')
          return [next.at + gestureLength('peek') / tempo(seat)]
        return []
      })
      spans.push([act.at + pitchedAt(seat, 0) + FLIGHT, Math.min(served + LOOK, ...looked)])
    }
    if (!own) return
    // On their feet for everything they have, or with their cards on the table for all to read.
    if (act.kind === 'allin' || act.kind === 'reveal') spans.push([act.at, settled(i)])
    // Their own cards held up, and their own chips on the way in or out.
    if (act.kind === 'look') spans.push([act.at, act.until])
    else if (act.kind === 'mood' && act.gesture === 'peek')
      spans.push([act.at, act.at + gestureLength('peek') / tempo(seat)])
    else if (['check', 'fold', 'bet', 'allin', 'win'].includes(act.kind))
      spans.push([act.at, contact(act).release + BACK])
  })
  return spans
}

/** Whether somebody may do something for the pleasure of it at this moment. */
export const mayPerform = (acts: readonly Act[], seat: number, now: number): boolean =>
  shutFor(acts, seat).every(([from, to]) => now < from || now >= to)

/** When something begun at a moment has to stop, as far as anybody knows yet. */
export const shutsAfter = (acts: readonly Act[], seat: number, begun: number): number =>
  shutFor(acts, seat).reduce(
    (first, [from, to]) => (to > begun ? Math.min(first, Math.max(from, begun)) : first),
    NOT_YET,
  )
