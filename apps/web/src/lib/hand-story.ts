import type { Card, HandRecord, Street } from '@river/engine'
import { compareRanks, evaluateBest, nameHand } from '@river/engine'
import type { RoomEvent, RoomView } from '@river/server'

/**
 * A settled hand told so that it can be understood: who held what, which five cards counted, and
 * where it turned. Only from what this player was shown: a hand that went in unseen stays unseen.
 */

/** Who was in a hand and what of theirs this player saw, kept beside the record of it. */
export interface HandPerson {
  seat: number
  name: string
  cards: readonly (Card | null)[] | null
}

/** Names and cards for a record, from the message that ended it and the view just before. */
export function peopleOf(
  record: HandRecord,
  view: RoomView,
  before: RoomView | null,
): readonly HandPerson[] {
  return record.seats.map(({ seat, playerId }) => {
    const find = (one: RoomView | null) => one?.seats.find((entry) => entry.playerId === playerId)
    const now = find(view)
    const mine = playerId === view.selfId
    const cards = now?.hole ?? (mine ? find(before)?.hole : null) ?? null
    return { seat, name: now?.name ?? find(before)?.name ?? 'A player', cards }
  })
}

const same = (a: Card, b: Card) => a.rank === b.rank && a.suit === b.suit

/** The five cards of up to seven that make somebody's hand. */
export function bestFive(cards: readonly Card[]): readonly Card[] {
  if (cards.length < 5) return []
  const best = evaluateBest([...cards])
  const pick = (from: number, chosen: readonly Card[]): readonly Card[] | null => {
    if (chosen.length === 5)
      return compareRanks(evaluateBest([...chosen]), best) === 0 ? chosen : null
    for (let i = from; i < cards.length; i++) {
      const found = pick(i + 1, [...chosen, cards[i] as Card])
      if (found !== null) return found
    }
    return null
  }
  return pick(0, []) ?? []
}

export interface StoryRow extends HandPerson {
  playerId: string
  self: boolean
  won: boolean
  delta: number
  /** The street they folded on, or null for somebody who was there at the end. */
  folded: Street | null
  /** What they made, in words, if their cards were seen and there was a board for it. */
  made: string | null
  /** The cards that counted, from their own and the board. */
  counts: readonly Card[]
}

export interface HandStory {
  headline: string
  detail: string | null
  board: readonly Card[]
  /** The winner first, then the viewer, then whoever else was in it to the end; then the folded. */
  rows: readonly StoryRow[]
}

const IN = { preflop: 'before the flop', flop: 'on the flop', turn: 'on the turn', river: 'on the river' } as const // biome-ignore format: four words
const whole = (cards: HandPerson['cards']): cards is readonly Card[] =>
  cards !== null && cards.length === 2 && cards.every((card) => card !== null)
const lower = (words: string) => {
  const said = words.charAt(0).toLowerCase() + words.slice(1)
  return /^(pair|straight|flush|full house|royal)/.test(said) ? `a ${said}` : said
}

/** Who was in front once the flop was down, street by street: above zero for the first of the two. */
function lead(one: readonly Card[], other: readonly Card[], board: readonly Card[]) {
  return [3, 4, 5]
    .filter((count) => count <= board.length)
    .map((count) => {
      const down = board.slice(0, count)
      return compareRanks(evaluateBest([...one, ...down]), evaluateBest([...other, ...down]))
    })
}

/** Where a hand turned round for the one who lost it, or null where it never did. */
function turned(loser: readonly Card[], winner: readonly Card[], board: readonly Card[]) {
  if (board.length < 5) return null
  const [flop = 0, turn = 0] = lead(loser, winner, board)
  if (turn > 0) return 'You were ahead until the river.'
  if (flop > 0) return 'You were ahead on the flop. The turn changed it.'
  return 'You were behind from the flop.'
}

export function storyOf(
  record: HandRecord,
  people: readonly HandPerson[],
  selfId: string,
): HandStory {
  const rows = record.seats.map(({ seat, playerId }): StoryRow => {
    const person = people.find((one) => one.seat === seat)
    const result = record.results.find((one) => one.seat === seat)
    const fold = record.actions.find((one) => one.seat === seat && one.action.kind === 'fold')
    const cards = person?.cards ?? null
    const all = whole(cards) ? [...cards, ...record.board] : []
    return {
      seat,
      playerId,
      name: playerId === selfId ? 'You' : (person?.name ?? 'A player'),
      cards,
      self: playerId === selfId,
      won: (result?.delta ?? 0) > 0,
      delta: result?.delta ?? 0,
      folded: fold?.street ?? null,
      made: all.length >= 5 ? nameHand(evaluateBest(all)) : null,
      counts: bestFive(all),
    }
  })
  const place = (row: StoryRow) => (row.folded !== null ? 3 : row.won ? 0 : row.self ? 1 : 2)
  const sorted = [...rows].sort((a, b) => place(a) - place(b) || b.delta - a.delta)
  const winner = sorted.find((row) => row.won)
  const self = rows.find((row) => row.self)
  const story = { board: record.board, rows: sorted }
  if (winner === undefined) return { ...story, headline: 'The pot was shared', detail: null }
  const beat = winner.made === null ? null : lower(winner.made)
  if (winner.self) {
    const other = sorted.find((row) => !row.self && row.folded === null && row.made !== null)
    return {
      ...story,
      headline: beat === null || other === undefined ? 'You won it' : `You won with ${beat}`,
      detail:
        other?.made == null
          ? 'Nobody else stayed to see it.'
          : `${other.name} had ${lower(other.made)}.`,
    }
  }
  if (self === undefined || self.folded !== null) {
    return {
      ...story,
      headline: self?.folded == null ? `${winner.name} won it` : `You folded ${IN[self.folded]}`,
      detail: beat === null ? `${winner.name} won without showing.` : `${winner.name} won with ${beat}.`, // biome-ignore format: one choice
    }
  }
  const own = self.made === null ? null : `You had ${lower(self.made)}.`
  const where =
    whole(self.cards) && whole(winner.cards) ? turned(self.cards, winner.cards, record.board) : null
  return {
    ...story,
    headline: beat === null ? `Lost to ${winner.name}` : `Lost to ${winner.name}: ${beat}`,
    detail: [own, where].filter((part) => part !== null).join(' ') || null,
  }
}

/** Whether a card is one of the ones that counted. */
export const counted = (cards: readonly Card[], card: Card) => cards.some((one) => same(one, card))

/** A hand of their own that a player may still show, and what became of it. */
export interface ShowOffer {
  handNumber: number
  cards: readonly Card[]
  how: 'won' | 'lost' | 'folded'
}

/** What the message that ends a hand leaves this player to show, or null for nothing. */
export function offerOf(view: RoomView, events: readonly RoomEvent[]): ShowOffer | null {
  if (!events.some((event) => event.kind === 'handRecorded')) return null
  const cards = view.seats.find((seat) => seat.playerId === view.selfId)?.hole
  if (cards == null || cards.length !== 2) return null
  const of = (how: ShowOffer['how']) => ({ handNumber: view.handNumber, cards, how })
  for (const event of events) {
    if (event.kind === 'uncontested') return of(event.playerId === view.selfId ? 'won' : 'folded')
    if (event.kind !== 'showdown') continue
    if (event.mucked?.includes(view.selfId) === true) return of('lost')
    const seat = view.seats.find((one) => one.playerId === view.selfId)?.seat
    const record = events.find((one) => one.kind === 'handRecorded')
    const showed =
      record?.kind === 'handRecorded' &&
      record.record.results.some((one) => one.seat === seat && one.showed)
    return showed ? null : of('folded')
  }
  return null
}
