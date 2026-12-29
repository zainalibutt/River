import type { BotTablePreset } from '@river/engine'

/** What the "Start a table" panel was asked for. */
export type TableChoice = ({ bots: 'off' } | { bots: 'fill'; preset: BotTablePreset }) & {
  /** A smaller table than the full one; left out, the server's own size. */
  seats?: 6
}

/**
 * Where "Start a table" goes.
 *
 * A bot table does not say how many bots it wants: the server draws the number
 * and the chairs from the new table's room id, so a reconnect finds the same
 * table. Only a table for people says, and what it says is none.
 */
export function startTableHref(choice: TableChoice): string {
  const params = new URLSearchParams({ new: '1' })
  if (choice.bots === 'off') params.set('bots', 'off')
  else params.set('strength', choice.preset)
  if (choice.seats !== undefined) params.set('seats', String(choice.seats))
  return `/table?${params.toString()}`
}

/** An open table by its name, for whoever is sent to it or picks it from the list. */
export function openTableAddress(roomId: string): string {
  return `/table?${new URLSearchParams({ room: roomId, open: '1' }).toString()}`
}

export interface OpenTable {
  address: string
  /** People at open tables now, or null where the server could not say. */
  playing: number | null
}

/**
 * The table to sit down at with whoever else wants a game, chosen by the server.
 *
 * Where it cannot be asked, a new open table of this browser's own: the house's
 * players are there, and others are sent to it once somebody is sitting.
 */
export async function findOpenTable(
  request: typeof fetch = fetch,
  token?: () => Promise<string>,
): Promise<OpenTable> {
  try {
    // Says who is asking, so that nobody is sent to somebody they blocked.
    const who = await token?.().catch(() => undefined)
    const headers = who === undefined ? {} : { authorization: `Bearer ${who}` }
    const response = await request('/api/tables/open', { cache: 'no-store', headers })
    const body = (await response.json()) as { roomId?: unknown; playing?: unknown }
    if (response.ok && typeof body.roomId === 'string') {
      return {
        address: openTableAddress(body.roomId),
        playing: typeof body.playing === 'number' ? body.playing : null,
      }
    }
  } catch {
    // Asking is a kindness. The table itself is what says whether River is up.
  }
  return { address: '/table?new=1&open=1', playing: null }
}
