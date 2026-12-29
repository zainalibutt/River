import { type ApiRoute, apiJson } from './api-routes.js'
import { serviceHeaders } from './supabase-rest.js'

export interface HouseBoardRow {
  name: string
  hands: number
  /** Big blinds won from the bot, or lost to it where it is below nothing. */
  net: number
}

/** How one of the house's two bots stands against everybody who has played it alone. */
export interface HouseBoardBot {
  bot: 'midas' | 'nyx'
  people: number
  hands: number
  /** Big blinds the bot is up, or down, against everybody together. */
  net: number
  rows: readonly HouseBoardRow[]
}

export interface HouseBoards {
  read(): Promise<readonly HouseBoardBot[]>
}

/** Under this many hands a result is mostly the cards, and a place on the board says nothing. */
export const LEAST_HANDS = 25
export const MOST_ROWS = 50
/** The board is worked out again no more often than this, however many are looking at it. */
const KEEP_MS = 30_000

/**
 * GET /api/house-board - Midas's and Nyx's results against the members who have played them.
 *
 * One answer is kept for everybody. Where a new one cannot be read the last is
 * given instead: a board half a minute old is a better page than none.
 */
export function houseBoardRoute(boards: HouseBoards, now: () => number = Date.now): ApiRoute {
  let kept: { bots: readonly HouseBoardBot[]; atMs: number } | null = null
  let reading: Promise<readonly HouseBoardBot[]> | null = null
  return {
    prefix: '/api/house-board',
    async handle() {
      if (kept === null || now() - kept.atMs >= KEEP_MS) {
        try {
          reading ??= boards.read()
          kept = { bots: await reading, atMs: now() }
        } catch {
          if (kept === null) return apiJson({ error: 'The board cannot be read right now.' }, 503)
        } finally {
          reading = null
        }
      }
      return apiJson({ leastHands: LEAST_HANDS, bots: kept.bots })
    },
  }
}

function asBoard(value: unknown): HouseBoardBot {
  const row = value as Record<string, unknown>
  const rows = row?.rows
  if ((row?.bot !== 'midas' && row?.bot !== 'nyx') || !Array.isArray(rows)) {
    throw new Error('Supabase returned an invalid house board')
  }
  return {
    bot: row.bot,
    people: Number(row.people),
    hands: Number(row.hands),
    net: Number(row.net),
    // Field by field, so nothing added to the query reaches a browser by accident.
    rows: rows.map((entry: Record<string, unknown>) => ({
      name: String(entry.name),
      hands: Number(entry.hands),
      net: Number(entry.net),
    })),
  }
}

export class SupabaseHouseBoards implements HouseBoards {
  constructor(
    private readonly options: {
      supabaseUrl: string
      serviceRoleKey: string
      fetch?: typeof fetch
    },
  ) {}

  async read(): Promise<readonly HouseBoardBot[]> {
    const { supabaseUrl, serviceRoleKey, fetch: request = fetch } = this.options
    const response = await request(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/house_board`, {
      method: 'POST',
      headers: serviceHeaders(serviceRoleKey),
      signal: AbortSignal.timeout(5_000),
      body: JSON.stringify({ p_least_hands: LEAST_HANDS, p_most_rows: MOST_ROWS }),
    })
    if (!response.ok) throw new Error(`house board read failed with ${response.status}`)
    const body = (await response.json()) as unknown
    if (!Array.isArray(body)) throw new Error('Supabase returned an invalid house board')
    return body.map(asBoard)
  }
}
