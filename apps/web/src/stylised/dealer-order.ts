/**
 * What has happened, in the order it happened.
 *
 * Chips are added up and the pack is counted down by reading a list of acts once from the top. A
 * table being played writes that list in order; whatever else it comes from, everything that reads
 * one reads it through here, so that a piece of news told late lands where it belongs.
 */

import { type Act, contact } from './stage'

/** How long after the last bet is let go of before it is drawn in, and how long that takes. */
const [AFTER, DRAWN] = [0.05, 0.9]

const known = new WeakMap<readonly Act[], readonly Act[]>()
const byTime = (a: Act, b: Act) => a.at - b.at
/** Whether each comes no sooner than the one before it. */
const runs = (hand: readonly Act[]) =>
  hand.every((act, i) => act.at >= (hand[i - 1]?.at ?? Number.NEGATIVE_INFINITY))

/**
 * The same acts by time, those of one moment as they were told. The bets are drawn in only once the
 * last of them has been let go of, and nobody puts in or is paid before that is done. A list that has
 * nothing wrong with it is handed back as it is.
 */
export function inOrder(hand: readonly Act[]): readonly Act[] {
  let acts = known.get(hand)
  if (acts === undefined) {
    acts = waited(runs(hand) ? hand : [...hand].sort(byTime))
    known.set(hand, acts)
  }
  return acts
}

function waited(hand: readonly Act[]): readonly Act[] {
  let landed = Number.NEGATIVE_INFINITY
  let clear = Number.NEGATIVE_INFINITY
  let late = false
  const acts = hand.map((act): Act => {
    const chips = act.kind === 'bet' || act.kind === 'allin'
    let at = act.at
    if (chips || act.kind === 'win' || act.kind === 'gather') at = Math.max(at, clear)
    if (act.kind === 'gather' && landed > at) {
      at = landed + AFTER
      clear = at + DRAWN
    }
    const told = at === act.at ? act : { ...act, at }
    if (told !== act) late = true
    if (chips) landed = Math.max(landed, contact(told).release)
    return told
  })
  return late ? acts.sort(byTime) : hand
}

/** What has happened up to a moment in the hand being played then, and nothing of the ones before it. */
export function handAt(hand: readonly Act[], t: number): readonly Act[] {
  const acts = inOrder(hand).filter((act) => act.at <= t)
  let from = 0
  let won = false
  acts.forEach(({ kind }, i) => {
    if (kind === 'win') won = true
    // The last hand is remembered without its deal: chips or cards after a pot is won are another's.
    else if (kind === 'deal' || (won && /^(bet|allin|gather|board)$/.test(kind))) {
      from = i
      won = false
    }
  })
  return acts.slice(from)
}
