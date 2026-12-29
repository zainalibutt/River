/**
 * Who a player is at the table: the one of the cast that sits in their chair.
 *
 * The 3D carriage gives everybody a body and the 2D table gives them a face, and somebody who
 * switches between the two must find the same people in the same chairs. So it is decided here, from
 * the room and the seats alone, and nothing here draws anything.
 */

import { CAST_IDS, type HOUSE_IDS, type StylisedId } from '@/stylised/cast'

export type HouseId = (typeof HOUSE_IDS)[number]

/** Whose seat it is, by the name the table gives a player of the house, which nobody else can be given. */
const PLAYERS: Readonly<Record<string, HouseId>> = { 'bot:nell': 'nyx', 'bot:midas': 'midas' }
export const houseOf = (playerId: string | null | undefined): HouseId | null =>
  (playerId == null ? undefined : PLAYERS[playerId]) ?? null

/** The regulars who fill a quiet table look the same every night. */
const REGULARS: Readonly<Record<string, StylisedId>> = {
  'bot:albie': 'marlowe',
  'bot:bernadette': 'dolores',
  'bot:clem': 'mei',
  'bot:doyle': 'okoro',
  'bot:edna': 'noor',
  'bot:frank': 'baptiste',
  'bot:gordo': 'rafa',
  'bot:hyacinth': 'amara',
  'bot:irving': 'sato',
  'bot:jules': 'ingrid',
  'bot:kazimir': 'anton',
  'bot:lilah': 'lucia',
  'bot:mickey': 'wren',
}

/**
 * Who has turned up at one table: the whole cast in an order of that room's own. A seat is the same
 * person for everybody who can see it, and two rooms are rarely the same evening.
 */
export function companyOf(room: string): readonly StylisedId[] {
  let seed = 2166136261
  for (let i = 0; i < room.length; i++) seed = Math.imul(seed ^ room.charCodeAt(i), 16777619)
  const company: StylisedId[] = [...CAST_IDS]
  for (let i = company.length - 1; i > 0; i--) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5
    const j = ((seed ^ (seed >>> 13)) >>> 0) % (i + 1)
    const [a, b] = [company[i], company[j]]
    if (a === undefined || b === undefined) continue
    company[i] = b
    company[j] = a
  }
  return company
}

/**
 * Who comes in when somebody new takes a chair that somebody else has left. Everybody at the table has a
 * body of their own, and whoever has just gone does not walk straight back in under another name.
 */
export function newcomer(
  company: readonly StylisedId[],
  here: readonly StylisedId[],
  gone: StylisedId | undefined,
  turn: number,
): StylisedId | null {
  const free = company.filter((id) => id !== gone && !here.includes(id))
  return free[turn % Math.max(1, free.length)] ?? null
}

export interface Seated {
  seat: number
  playerId: string | null
}

/** Everybody who has sat down in one room so far, and who each of them is. */
export interface SeatCast {
  room: string
  seats: Map<number, { playerId: string; id: StylisedId }>
  come: number
}

export const emptyCast = (room: string): SeatCast => ({ room, seats: new Map(), come: 0 })

/**
 * Seats whoever is new, and changes nobody who is already sitting. Whoever has left is who they were
 * until somebody else takes the chair: in the carriage they have still to walk out.
 */
export function seatCast(cast: SeatCast, players: readonly Seated[], chairs: number): SeatCast {
  const company = companyOf(cast.room)
  const sitting = new Map(players.map(({ seat, playerId }) => [seat, playerId]))
  for (const { seat, playerId } of players) {
    const last = cast.seats.get(seat)
    if (playerId === null || last?.playerId === playerId) continue
    const others = [...cast.seats].filter(([at]) => at !== seat && sitting.get(at) != null)
    const worn = others.map(([, { id }]) => id)
    // A chair nobody has had yet has somebody in mind for it; a regular is always themselves.
    const meant = houseOf(playerId) ?? REGULARS[playerId] ?? (last ? undefined : company[seat])
    const here = Array.from({ length: chairs }, (_, at) => cast.seats.get(at)?.id ?? company[at])
    const id =
      meant !== undefined && !worn.includes(meant)
        ? meant
        : (newcomer(
            company,
            [...worn, ...here.flatMap((one) => one ?? [])],
            last?.id,
            cast.come++,
          ) ?? newcomer(company, worn, last?.id, cast.come))
    cast.seats.set(seat, { playerId, id: id ?? 'sato' })
  }
  return cast
}

let present: SeatCast = emptyCast('')
/** The one table this page is at, so that the 2D table and the carriage are looking at the same people. */
export function castAt(room: string, players: readonly Seated[], chairs: number): SeatCast {
  if (present.room !== room) present = emptyCast(room)
  return seatCast(present, players, chairs)
}

/** Whose face goes with a player's words, while the table still knows them. */
export function faceOf(playerId: string): StylisedId | null {
  for (const one of present.seats.values()) if (one.playerId === playerId) return one.id
  return null
}
