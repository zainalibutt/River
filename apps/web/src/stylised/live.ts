/**
 * A table that is still being played.
 *
 * The scene draws a hand from a list of what has happened and when. In the lab that list is
 * written in advance; here it is written as the news arrives. The table decides nothing and
 * nothing waits on it: each piece of news is given the first moment it could start without
 * two things on the felt contradicting each other, and a new deal clears whatever was left.
 */

import { type Act, contact, HERO } from './stage'

export interface Faces {
  board: readonly string[]
  /** Hands the whole table has been shown. */
  shown: Readonly<Record<number, readonly [string, string]>>
  /** The viewer's own, if the viewer's client has been given them. */
  own: readonly [string, string] | null
}

export interface TableState {
  hand: readonly Act[]
  /** The end of the last hand, so nobody's head snaps round when the next one starts. */
  past: readonly Act[]
  /** What every place had behind, and what was in the middle, before the first act. */
  stacks: readonly number[]
  pot: number
  faces: Faces
}

const PLACES = HERO + 1
const GATHER = 0.9
const BIG = 0.3
/** The share of a stack that is pushed in with the shoulder behind it. */
const WEIGHTY = 0.25

export const emptyTable = (): TableState => ({
  hand: [],
  past: [],
  stacks: new Array(PLACES).fill(0),
  pot: 0,
  faces: { board: [], shown: {}, own: null },
})

/** Where a seat at the real table sits in the carriage: the viewer near, the rest in order round to their right. */
export function placeOf(seat: number, hero: number | null, seats: number): number | null {
  // Watching, the last seat takes the empty chair nearest the camera.
  if (hero === null) return seat < seats - 1 ? seat : seat === seats - 1 ? HERO : null
  if (seat === hero) return HERO
  const after = (((seat - hero) % seats) + seats) % seats
  return after - 1 < HERO ? after - 1 : null
}

export class LiveTable {
  state: TableState = emptyTable()
  version = 0
  /** Chips may be put in from here on: the last sweep has finished. */
  private clear = 0
  /** Everything already under way has landed by here. */
  private landed = 0
  /** When the last cards to be turned over began to be, and when they are down and the hand is off them. */
  private turning = Number.NEGATIVE_INFINITY
  private turned = 0
  /** When each seat last lets go of something: two hands cannot do three things. */
  private free = new Map<number, number>()

  private put(act: Act): void {
    // Kept in time order: the chips are added up by reading the list once from the top.
    const hand = [...this.state.hand, act].sort((a, b) => a.at - b.at)
    this.state = { ...this.state, hand }
    this.version++
  }

  /** A new hand: who is in it, and what each place has behind before a chip goes in. */
  begin(
    now: number,
    places: readonly number[],
    stacks: readonly number[],
    own: Faces['own'] = null,
    pot = 0,
  ): void {
    const past = [...this.state.past, ...this.state.hand].filter(
      (act) => act.at > now - 14 && act.at <= now && act.kind !== 'deal',
    )
    this.state = {
      past,
      hand: [{ at: now, kind: 'deal', places: [...places] }],
      stacks: Array.from({ length: PLACES }, (_, i) => stacks[i] ?? 0),
      pot,
      faces: { board: [], shown: {}, own },
    }
    this.clear = now
    this.landed = now
    this.turning = Number.NEGATIVE_INFINITY
    this.turned = now
    this.free.clear()
    this.version++
  }

  /** Who turned out to be in the hand: the table can announce a hand before it says. */
  dealt(now: number, places: readonly number[]): void {
    const deal = this.state.hand.find((act) => act.kind === 'deal')
    if (deal?.kind !== 'deal') return
    const known = deal.places ?? []
    const late = places.filter((place) => !known.includes(place))
    if (late.length === 0) return
    // Cards already on the felt stay where they lie; with none out yet, the deal starts now.
    const at = known.length === 0 ? now : deal.at
    const hand = this.state.hand.map((act) =>
      act === deal ? { ...deal, at, places: [...known, ...late] } : act,
    )
    this.state = { ...this.state, hand: hand.sort((a, b) => a.at - b.at) }
    this.version++
  }

  turn(now: number, seat: number): void {
    this.put({ at: Math.max(now, this.clear), kind: 'turn', seat })
  }

  commit(now: number, seat: number, amount: number, shove = false): void {
    const put = this.state.hand.reduce(
      (total, act) =>
        (act.kind === 'bet' || act.kind === 'allin') && act.seat === seat
          ? total + act.amount
          : total,
      0,
    )
    const behind = (this.state.stacks[seat] ?? 0) - put
    const paid = Math.min(amount, behind)
    if (paid <= 0) return
    // The game calls it all in only when somebody raises. A call for the last chip is one as well.
    const last = shove || paid === behind
    const act = {
      at: Math.max(now, this.clear, this.free.get(seat) ?? 0),
      kind: last ? ('allin' as const) : ('bet' as const),
      seat,
      amount: paid,
      ...(!last && paid >= behind * WEIGHTY ? { big: true } : {}),
    }
    const { release } = contact(act)
    this.free.set(seat, release)
    this.landed = Math.max(this.landed, release)
    this.put(act)
  }

  check(now: number, seat: number): void {
    this.put({ at: Math.max(now, this.clear), kind: 'check', seat })
  }

  fold(now: number, seat: number): void {
    if (this.state.hand.some((act) => act.kind === 'fold' && act.seat === seat)) return
    this.put({ at: Math.max(now, this.clear), kind: 'fold', seat })
  }

  mood(now: number, seat: number, gesture: Extract<Act, { kind: 'mood' }>['gesture']): void {
    this.put({ at: now, kind: 'mood', seat, gesture })
  }

  /** The bets go to the middle, once the last of them has been let go of. */
  sweep(now: number): void {
    const at = Math.max(now, this.landed + 0.05)
    this.clear = at + GATHER
    this.landed = this.clear
    this.put({ at, kind: 'gather' })
  }

  /** `last` when nothing is left to bet on: the cards need not wait for the chips to be drawn in. */
  board(now: number, cards: readonly string[], last = false): void {
    const from = this.state.faces.board.length
    if (cards.length <= from) return
    const at = Math.max(now, last ? this.landed - GATHER : this.landed)
    this.state = { ...this.state, faces: { ...this.state.faces, board: [...cards] } }
    this.landed = Math.max(this.landed, at + (last ? 1.8 : 1.1))
    this.clear = Math.max(this.clear, at + 0.6)
    this.put({ at, kind: 'board', from, count: cards.length - from })
  }

  reveal(now: number, seat: number, cards: readonly [string, string]): void {
    if (this.state.faces.shown[seat] !== undefined) return
    // One player and then the next, close behind: two at once and neither is seen.
    const at = Math.max(now, this.landed, this.turning + 0.45)
    const act = { at, kind: 'reveal' as const, seat }
    this.turning = at
    this.turned = Math.max(this.turned, contact(act).release + 0.25)
    this.state = {
      ...this.state,
      faces: { ...this.state.faces, shown: { ...this.state.faces.shown, [seat]: cards } },
    }
    this.put(act)
  }

  /** The middle pays out. Side pots to one player arrive as one pile. */
  award(now: number, awards: readonly { seat: number; amount: number }[]): void {
    const bySeat = new Map<number, number>()
    for (const { seat, amount } of awards)
      if (amount > 0) bySeat.set(seat, (bySeat.get(seat) ?? 0) + amount)
    // Nobody cheers with their cards still in their hand.
    const at = Math.max(now, this.landed, this.turned)
    const inPlay = this.state.stacks.reduce((a, b) => a + b, this.state.pot)
    for (const [seat, amount] of bySeat)
      this.put({ at, kind: 'win', seat, amount, big: amount >= inPlay * BIG })
  }

  /** The table's own count, which is right by definition: whatever we have differently, we had wrong from the start. */
  settle(stacks: readonly number[], middle: number | null): void {
    const ends = [...this.state.stacks]
    let pot = this.state.pot
    for (const act of this.state.hand) {
      if (act.kind === 'bet' || act.kind === 'allin') {
        ends[act.seat] = (ends[act.seat] ?? 0) - act.amount
        pot += act.amount
      } else if (act.kind === 'win') {
        const won = Math.min(pot, act.amount ?? pot)
        ends[act.seat] = (ends[act.seat] ?? 0) + won
        pot -= won
      }
    }
    const off = ends.map((end, place) => (stacks[place] ?? 0) - end)
    const short = middle === null ? 0 : middle - pot
    if (short === 0 && off.every((by) => by === 0)) return
    this.state = {
      ...this.state,
      stacks: this.state.stacks.map((stack, place) => stack + (off[place] ?? 0)),
      pot: Math.max(0, this.state.pot + short),
    }
    this.version++
  }
}
