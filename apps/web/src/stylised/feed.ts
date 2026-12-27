import type { Card } from '@river/engine'
import type { HoleSeat } from '@/components/river-venue-scene'
import type { AnimationCue } from '@/lib/animation'
import type { ChipMoment } from '@/lib/chip-flow'
import { type Faces, LiveTable, placeOf } from './live'
import { HERO } from './stage'

/** What the game's own table tells a 3D room. All of it is public, or the viewer's. */
export interface TableNews {
  /** The viewer's own cards, as only the viewer's client has them. */
  own?: Faces['own'] | undefined
  /** The viewer is holding their cards up to look at them. */
  looking?: boolean | undefined
  /** The table is waiting for the viewer, if it is known whom it is waiting for. */
  turn?: boolean | undefined
  /** Who the game is waiting for, by seat, and a new word each time that it asks. */
  asked?: string | null | undefined
  seats: number
  heroSeat: number | null
  handNumber: number
  stacks: readonly { seat: number; amount: number }[]
  holeSeats: readonly HoleSeat[]
  moments: readonly ChipMoment[]
  cues: readonly AnimationCue[]
  board: readonly Card[]
}

const code = (card: Card) => `${card.rank}${card.suit}`

/**
 * Turns the game's running account into news for the carriage.
 *
 * The moments say how chips moved and the view says where they are. The first is drawn; the
 * second always wins, so a message that never came cannot leave a wrong stack on the felt.
 */
export class TableFeed {
  readonly live = new LiveTable()
  private hand: number | null = null
  private hero: number | null = null
  private moment = 0
  private cue = 0
  private asked: string | null = null

  /** Returns whether the picture has to change. */
  tell(now: number, news: TableNews): boolean {
    const { live } = this
    const before = live.version
    const place = (seat: number) => placeOf(seat, news.heroSeat, news.seats)
    const mine = news.moments.filter((moment) => moment.handNumber === news.handNumber)
    const stacks = new Array<number>(HERO + 1).fill(0)
    for (const { seat, amount } of news.stacks) {
      const at = place(seat)
      if (at !== null) stacks[at] = amount
    }

    if (this.hand !== news.handNumber || this.hero !== news.heroSeat) {
      this.hand = news.handNumber
      this.hero = news.heroSeat
      const places = news.holeSeats.flatMap((hole) => place(hole.seat) ?? [])
      // Before the first chip moved, everybody had what they have now and what they put in.
      const opening = [...stacks]
      for (const moment of mine) {
        for (const { seat, amount } of moment.commits) {
          const at = place(seat)
          if (at !== null) opening[at] = (opening[at] ?? 0) + amount
        }
        for (const { seat, amount } of moment.awards) {
          const at = place(seat)
          if (at !== null) opening[at] = (opening[at] ?? 0) - amount
        }
      }
      live.begin(now, places, opening)
      this.moment = 0
    }

    live.own(news.own ?? null)
    live.dealt(
      now,
      news.holeSeats.flatMap((hole) => place(hole.seat) ?? []),
    )

    const ended = mine.some((moment) => moment.awards.length > 0)
    if (!ended)
      for (const hole of news.holeSeats) {
        const at = place(hole.seat)
        if (hole.mucked && at !== null) live.fold(now, at)
      }

    let swept = false
    let awarded: { at: number; awards: { seat: number; amount: number }[] } | null = null
    for (const moment of mine) {
      if (moment.serial <= this.moment) continue
      this.moment = moment.serial
      for (const { seat, amount, path } of moment.commits) {
        const at = place(seat)
        if (at === null) continue
        const known = news.stacks.some((one) => one.seat === seat)
        live.commit(now, at, amount, path === 'shove', known)
      }
      if (moment.sweep) {
        live.sweep(now)
        swept = true
      }
      if (moment.awards.length > 0)
        awarded = {
          at: now + (moment.awardDelaySeconds ?? 0),
          awards: moment.awards.flatMap(({ seat, amount }) => {
            const at = place(seat)
            return at === null ? [] : [{ seat: at, amount }]
          }),
        }
    }
    live.board(now, news.board.map(code), swept && ended)
    for (const hole of news.holeSeats) {
      const at = place(hole.seat)
      const [first, second] = hole.shown ?? []
      if (at === null || first === undefined || second === undefined) continue
      live.reveal(now + hole.revealDelay, at, [code(first), code(second)])
    }
    if (awarded !== null) live.award(awarded.at, awarded.awards)

    for (const cue of news.cues) {
      if (cue.serial === undefined || cue.serial <= this.cue) continue
      this.cue = cue.serial
      const at = place(cue.seat)
      if (at === null) continue
      if (cue.clip === 'PEEK_card') live.mood(now + cue.delaySeconds, at, 'peek')
      else if (cue.clip === 'CHECK_tap') live.check(now + cue.delaySeconds, at)
    }

    live.look(now, news.looking === true)
    this.holdTheCamera(now, news.turn)
    // Everybody else is asked as well, and the table looks at them.
    if (news.asked != null && news.asked !== this.asked) {
      this.asked = news.asked
      const at = place(Number.parseInt(news.asked, 10))
      const out = live.state.hand.some(
        (act) => ['fold', 'allin'].includes(act.kind) && 'seat' in act && act.seat === at,
      )
      if (at !== null && at !== HERO && !out) live.turn(now, at)
    }
    const last = mine.at(-1)?.truth
    const middle =
      last === undefined ? null : last.pot + last.bets.reduce((total, bet) => total + bet.amount, 0)
    live.settle(stacks, middle)
    return live.version !== before
  }

  /**
   * The camera keeps to the chair while the viewer decides. Told nothing about whose turn it is, any
   * moment could be theirs for as long as they have cards. Told, it is free until they are asked, and
   * the director brings it home when they are: held for the whole hand, it never filmed anything.
   */
  private holdTheCamera(now: number, turn: boolean | undefined): void {
    if (turn === false) return
    const { hand } = this.live.state
    const deal = hand.find((act) => act.kind === 'deal')
    if (deal?.kind !== 'deal' || deal.places?.includes(HERO) !== true) return
    // Once cards are shown or chips are won there is nothing left for anybody to decide.
    if (hand.some((act) => act.kind === 'reveal' || act.kind === 'win')) return
    const own = hand.filter((act) => 'seat' in act && act.seat === HERO)
    // Nor for somebody who has folded, or has everything in already.
    if (own.some((act) => act.kind === 'fold' || act.kind === 'allin')) return
    const last = own.findLast((act) => act.kind !== 'look')
    if (last?.kind === 'turn') return
    // After whatever their hands are still busy with, a blind perhaps, or that would seem the answer.
    this.live.turn(Math.max(now, last?.at ?? now), HERO, turn === true)
  }
}
