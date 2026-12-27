/**
 * Which chairs are lit, and how warmly. Whoever is to act has a lamp on them; whoever has folded sits back
 * in the dark; a chair with nobody in it is furniture. Only what the whole table has seen goes into it.
 */

import { MathUtils } from 'three'
import { type Act, HERO } from './stage'

const [EMPTY, OUT, HELD, TURN] = [0.4, 0.62, 1, 2.1]
const [UP, DOWN] = [0.28, 0.24]
const ease = MathUtils.smoothstep

const ends = (act: Act): boolean => act.kind !== 'mood' && act.kind !== 'look'

export function warmthOf(
  hand: readonly Act[],
  present: readonly number[],
): (place: number, t: number) => number {
  const said = hand.filter(ends)
  /** The viewer is asked while others are still finishing, so theirs lasts until they answer. */
  const over = (seat: number, i: number) =>
    (seat === HERO
      ? said.slice(i + 1).find((act) => !('seat' in act) || act.seat === HERO)
      : said[i + 1]
    )?.at ?? Number.POSITIVE_INFINITY
  /** Every time that somebody was the one to act, and when that was over. */
  const turns = said.flatMap((act, i) =>
    act.kind === 'turn' ? [{ seat: act.seat, from: act.at, to: over(act.seat, i) }] : [],
  )
  const folds = new Map(said.flatMap((act) => (act.kind === 'fold' ? [[act.seat, act.at]] : [])))
  const here = new Set(present)
  return (place, t) => {
    if (!here.has(place)) return EMPTY
    const fold = folds.get(place)
    const rest = fold === undefined ? HELD : HELD + (OUT - HELD) * ease(t, fold + 0.5, fold + 1.2)
    let on = 0
    for (const { seat, from, to } of turns)
      if (seat === place && from <= t)
        on = Math.max(on, ease(t, from, from + UP) * (1 - ease(t, to, to + DOWN)))
    // The viewer has the dial to tell them; their own chair is nearest the eye.
    const full = place === HERO ? 1 + (TURN - 1) * 0.5 : TURN
    return rest + (full - rest) * on
  }
}
