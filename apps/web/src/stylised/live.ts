/**
 * A table that is still being played.
 *
 * The scene draws a hand from a list of what has happened and when. In the lab that list is
 * written in advance; here it is written as the news arrives. The table decides nothing and
 * nothing waits on it: each piece of news is given the first moment it could start without
 * two things on the felt contradicting each other, and a new deal clears whatever was left.
 */

import { STREET, servedAt, streetOf } from './dealing'
import { chance, LIFTED } from './motion'
import { type Act, contact, HERO, tempo } from './stage'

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
  /** As much of the last hand as was played out, for a camera that may still be in the middle of it. */
  last?: readonly Act[]
  /** What every place had behind, and what was in the middle, before the first act. */
  stacks: readonly number[]
  pot: number
  faces: Faces
}

const PLACES = HERO + 1
/** How far into a look somebody has put their cards down again, before their own quickness. */
const LOOKED = 2.1
const GATHER = 0.9
/** How long a check and a fold take to be understood, before anybody may answer them. */
const SAID = { check: 0.75, fold: 0.7 }
/** The least time that somebody is seen to be the one to act before they do. */
const LIT = 0.5
/** The least time that anything anybody does stays over their head. */
const READ = 1.9
/** And how long the last act of a street stands, with every bet still out, before the dealer takes it all in. */
const STANDS = 0.7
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

/** What has still to be seen of a hand at a moment: whose doing, by place, and whether anything is. */
export function unseen(
  hand: readonly Act[],
  now: number,
): { places: number[]; behind: boolean; fresh: boolean } {
  const places = new Set<number>()
  let [behind, fresh] = [false, false]
  for (const act of hand) {
    let end = act.at
    if (act.kind === 'deal') {
      const served = (act.places ?? []).map((place) => servedAt(act.at, place))
      end = Math.max(act.at, ...served)
    } else if (act.kind === 'gather') end += GATHER
    else if (act.kind === 'board') end += STREET[streetOf(act.from)].done
    else if (act.kind === 'check') end += SAID.check
    else if (act.kind === 'fold') end += SAID.fold
    else if (act.kind === 'bet' || act.kind === 'allin') end = contact(act).release
    else continue
    if (end > now) behind = true
    // What somebody did can be read over their head for a while after they have done it.
    if ('seat' in act && now < Math.max(end, act.at + READ)) fresh = true
    if ('seat' in act && act.at > now) places.add(act.seat)
  }
  return { places: [...places].sort((a, b) => a - b), behind, fresh }
}

/** Whose turn it is as far as anybody at the table can see, and since when. */
export function acting(hand: readonly Act[], now: number): { seat: number; since: number } | null {
  const turn = hand.findLast((act) => act.at <= now && !['mood', 'look'].includes(act.kind))
  return turn?.kind === 'turn' ? { seat: turn.seat, since: turn.at } : null
}

/** Whether it is somebody reading their own cards. */
const reading = (act: Act, seat: number): act is Extract<Act, { kind: 'look' | 'mood' }> =>
  (act.kind === 'look' || (act.kind === 'mood' && act.gesture === 'peek')) && act.seat === seat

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
  /** When whoever acted last has been seen to: nobody acts over the top of the player before them. */
  private seen = 0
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
    const before = [...this.state.past, ...this.state.hand]
    // The dealer's waiting is counted from the last pot, however long ago that was.
    const won = before.findLast((act) => act.kind === 'win' && act.at <= now)?.at ?? now
    // Nothing from the hand before that one, once this one has been won: deals are not kept, so they would run together.
    const over = this.state.hand.some((act) => act.kind === 'win' && act.at <= now)
    const from = Math.max(won - 14, over ? (this.state.hand[0]?.at ?? 0) : 0)
    const past = before.filter((act) => act.at > from && act.at <= now && act.kind !== 'deal')
    this.state = {
      past,
      // Closed by the moment it was dealt over, which stays put if the new hand turns out to start later.
      last: [
        ...this.state.hand.filter((act) => act.at <= now && act.kind !== 'deal'),
        { at: now, kind: 'deal', places: [] },
      ],
      hand: [{ at: now, kind: 'deal', places: [...places] }],
      stacks: Array.from({ length: PLACES }, (_, i) => stacks[i] ?? 0),
      pot,
      faces: { board: [], shown: {}, own },
    }
    this.clear = now
    this.seen = now
    this.landed = now
    this.turning = Number.NEGATIVE_INFINITY
    this.turned = now
    this.free.clear()
    this.version++
    this.firstLook(places)
  }

  /**
   * Everybody reads their cards before they do anything with them: as soon as they have both, in
   * their own time. When somebody looks is chance, and says nothing about what they see.
   */
  private firstLook(places: readonly number[]): void {
    const deal = this.state.hand.find((act) => act.kind === 'deal')
    if (deal === undefined) return
    for (const place of places) {
      const served = servedAt(deal.at, place)
      if (place !== HERO)
        this.glance(served + 0.08 + chance(place * 3.3 + 1, Math.round(deal.at * 10)) * 0.8, place)
      else if (this.state.faces.own !== null)
        this.put({ at: served + 0.05, kind: 'look', seat: HERO, until: served + 2.3 })
    }
  }

  private glance(at: number, seat: number): void {
    this.put({ at, kind: 'mood', seat, gesture: 'peek' })
    this.free.set(seat, at + LOOKED / tempo(seat))
  }

  /** At a moment that matters some of those still in look again, and which of them is chance too. */
  private lookAgain(at: number, share: number, but = HERO): void {
    const { hand } = this.state
    if (hand.some((act) => act.kind === 'reveal' || act.kind === 'win')) return
    const deal = hand.find((act) => act.kind === 'deal')
    const out = new Set(
      hand.flatMap((act) => (act.kind === 'fold' || act.kind === 'allin' ? [act.seat] : [])),
    )
    for (const place of deal?.kind === 'deal' ? (deal.places ?? []) : []) {
      if (place === HERO || place === but || out.has(place)) continue
      if (chance(place * 5.7 + 3, Math.round(at * 10)) >= share) continue
      const when = at + 0.25 + chance(place * 2.9 + 8, Math.round(at * 10)) * 1.1
      if ((this.free.get(place) ?? 0) <= when) this.glance(when, place)
    }
  }

  /** The viewer picks up the corners of their own cards, or puts them down. */
  look(now: number, holding: boolean): void {
    const last = this.state.hand.findLast((act) => act.kind === 'look')
    const open = last?.kind === 'look' && last.until > now ? last : null
    if (!holding) {
      if (open?.until === Number.POSITIVE_INFINITY) this.lower(open, Math.max(now, open.at))
    } else if (open === null) {
      const at = Math.max(
        now,
        last?.kind === 'look' ? last.until + 0.3 : 0,
        this.free.get(HERO) ?? 0,
      )
      this.put({ at, kind: 'look', seat: HERO, until: Number.POSITIVE_INFINITY })
    } else if (open.until !== Number.POSITIVE_INFINITY) this.lower(open, Number.POSITIVE_INFINITY)
  }
  private lower(look: Act, until: number): void {
    const hand = this.state.hand.map((act) =>
      act === look && act.kind === 'look' ? { ...act, until } : act,
    )
    this.state = { ...this.state, hand }
    this.version++
  }

  /** When a seat can next do something with its hands. The viewer's cards go down before anything else is picked up. */
  private ready(now: number, seat: number): number {
    if (seat === HERO) {
      // They have made up their mind without the look they were about to take.
      const hand = this.state.hand.filter((act) => act.kind !== 'look' || act.at <= now)
      if (hand.length < this.state.hand.length) {
        this.state = { ...this.state, hand }
        this.version++
      }
      const look = hand.findLast((act) => act.kind === 'look')
      if (look?.kind === 'look' && look.until + LIFTED.down > now) {
        const until = Math.min(look.until, Math.max(now, look.at + LIFTED.up))
        if (until < look.until) this.lower(look, until)
        this.free.set(HERO, Math.max(this.free.get(HERO) ?? 0, until + LIFTED.down + 0.05))
      }
    }
    // The viewer's own press is answered there and then; everybody else waits for the one before.
    if (seat === HERO) return Math.max(now, this.clear, this.free.get(seat) ?? 0)
    const last = this.state.hand.findLast(
      (act) => 'seat' in act && act.seat === seat && act.kind !== 'mood' && act.kind !== 'look',
    )
    const lit = last?.kind === 'turn' ? last.at + LIT : 0
    return Math.max(now, this.clear, this.free.get(seat) ?? 0, this.seen, lit)
  }

  /** The viewer's own two, once the viewer has been sent them. They go nowhere but this screen. */
  own(cards: Faces['own']): void {
    const { own } = this.state.faces
    if (own?.[0] === cards?.[0] && own?.[1] === cards?.[1]) return
    this.state = { ...this.state, faces: { ...this.state.faces, own: cards } }
    this.version++
    const deal = this.state.hand.find((act) => act.kind === 'deal')
    if (own === null && deal?.kind === 'deal' && deal.places?.includes(HERO))
      if (!this.state.hand.some((act) => act.kind === 'look')) this.firstLook([HERO])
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
    this.firstLook(late)
  }

  /** `waited` when the table is waiting for them now, whatever is still being drawn in or dealt. */
  turn(now: number, seat: number, waited = false): void {
    this.put({ at: waited ? now : Math.max(now, this.clear, this.seen), kind: 'turn', seat })
  }

  commit(now: number, seat: number, amount: number, shove = false, known = true): void {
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
    // Only where it is known what they have: of somebody who has just sat down it may not be yet.
    const last = shove || (known && paid === behind)
    const posts = this.posting(now, seat)
    const act = {
      at: posts ?? this.ready(now, seat),
      kind: last ? ('allin' as const) : ('bet' as const),
      seat,
      amount: paid,
      ...(!last && paid >= behind * WEIGHTY ? { big: true } : {}),
    }
    const { release } = contact(act)
    this.free.set(seat, release)
    this.seen = Math.max(this.seen, release)
    this.landed = Math.max(this.landed, release)
    this.put(act)
    if (posts !== null) this.readAfter(release, seat)
    if (act.kind === 'allin') this.lookAgain(release, 0.7, seat)
    else if ('big' in act) this.lookAgain(release, 0.3, seat)
  }

  /**
   * When a blind goes in, or null for anything else: with the cards still coming round, as at any table,
   * and not when its owner has read them. Nobody is asked to do anything until the blinds are out.
   */
  private posting(now: number, seat: number): number | null {
    const deal = this.state.hand.find((act) => act.kind === 'deal')
    if (deal === undefined) return null
    const played = this.state.hand.some(
      (act) =>
        ['turn', 'board', 'check', 'fold'].includes(act.kind) ||
        // Somebody who has them up already puts them down first.
        (reading(act, seat) && act.at <= now) ||
        ((act.kind === 'bet' || act.kind === 'allin') && act.seat === seat),
    )
    return played ? null : Math.max(now, deal.at + 0.15, this.seen - 0.25)
  }

  /** Whoever had a blind to put in reads their cards when it is in, if they had not begun to. */
  private readAfter(release: number, seat: number): void {
    const begins = release + 0.2
    let moved = Number.NEGATIVE_INFINITY
    const hand = this.state.hand.map((act) => {
      if (!reading(act, seat) || act.at >= begins) return act
      const by = begins - act.at
      moved = begins
      return act.kind === 'look'
        ? { ...act, at: begins, until: act.until + by }
        : { ...act, at: begins }
    })
    if (moved === Number.NEGATIVE_INFINITY) return
    if (seat !== HERO) this.free.set(seat, begins + LOOKED / tempo(seat))
    this.state = { ...this.state, hand: hand.sort((a, b) => a.at - b.at) }
    this.version++
  }

  check(now: number, seat: number): void {
    const at = this.ready(now, seat)
    this.seen = Math.max(this.seen, at + SAID.check)
    this.put({ at, kind: 'check', seat })
  }

  fold(now: number, seat: number): void {
    if (this.state.hand.some((act) => act.kind === 'fold' && act.seat === seat)) return
    const at = this.ready(now, seat)
    this.seen = Math.max(this.seen, at + SAID.fold)
    this.put({ at, kind: 'fold', seat })
  }

  mood(now: number, seat: number, gesture: Extract<Act, { kind: 'mood' }>['gesture']): void {
    // The game says when somebody looks as well. Once at a time is enough.
    if (gesture === 'peek') {
      if (seat !== HERO && (this.free.get(seat) ?? 0) <= now) this.glance(now, seat)
      return
    }
    this.put({ at: now, kind: 'mood', seat, gesture })
  }

  /** The bets go to the middle, once the last of them has been let go of. */
  sweep(now: number): void {
    const at = Math.max(now, this.landed + 0.05, this.seen + STANDS)
    this.clear = at + GATHER
    this.landed = this.clear
    this.put({ at, kind: 'gather' })
  }

  /** `last` when nothing is left to bet on: the cards need not wait for the chips to be drawn in. */
  board(now: number, cards: readonly string[], last = false): void {
    const from = this.state.faces.board.length
    if (cards.length <= from) return
    this.state = { ...this.state, faces: { ...this.state.faces, board: [...cards] } }
    // However many come at once, a street is dealt as a street: three, then one, then one.
    let at = Math.max(now, last ? this.landed - GATHER : this.landed, this.seen)
    for (let i = from; i < cards.length; ) {
      const count = Math.min(i < 3 ? 3 - i : 1, cards.length - i)
      const { done } = STREET[streetOf(i)]
      this.put({ at, kind: 'board', from: i, count })
      this.landed = Math.max(this.landed, at + done)
      this.clear = Math.max(this.clear, at + done - 0.35)
      i += count
      at += done + 0.35
    }
    if (!last) this.lookAgain(this.landed, from === 0 ? 0.35 : cards.length === 5 ? 0.4 : 0.15)
  }

  reveal(now: number, seat: number, cards: readonly [string, string]): void {
    if (this.state.faces.shown[seat] !== undefined) return
    // One player and then the next, close behind: two at once and neither is seen.
    const at = Math.max(now, this.landed, this.seen + LIT, this.turning + 0.45)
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
    const at = Math.max(now, this.landed, this.seen + LIT, this.turned)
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
