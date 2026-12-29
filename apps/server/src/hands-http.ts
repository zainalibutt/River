import type { TokenVerifier } from './auth.js'
import { type HandReview, REVIEW_VERSION } from './hand-review.js'
import type { HandReviewer } from './hand-reviewer.js'
import { type JsonAnswer, type JsonCall, jsonDoor, type Listener } from './json-door.js'
import { type SavedHand, type SharedHand, sharedHand } from './shared-hand.js'
import { serviceHeaders } from './supabase-rest.js'

// A player's own finished hands: going back over one, and making a link to it.
//
//   POST   /api/hands/review      { handId }   what the solver would have done
//   POST   /api/hands/share       { handId }   make a link, or bring it up to date
//   DELETE /api/hands/share/<id>               take the link down
//          Authorization: Bearer <the player's access token>
//   GET    /api/hands/shared/<id>              a shared hand, for whoever has its link
//
// Whose hand it is comes from the token and never from the request, so a hand
// id got from anywhere else finds nothing.

const HANDS_PREFIX = '/api/hands/'
const SHARE_ID = /^[0-9a-f]{20}$/

export interface HandShelf {
  find(playerId: string, handId: string): Promise<SavedHand | null>
  keepReview(playerId: string, handId: string, review: HandReview): Promise<void>
  nameOf(playerId: string): Promise<string>
  share(
    playerId: string,
    handId: string,
    hand: SharedHand,
    people: readonly string[],
  ): Promise<string>
  /** Whether there was such a link, and it was this player's. */
  unshare(playerId: string, id: string): Promise<boolean>
  shared(id: string): Promise<SharedHand | null>
}

export interface HandCalls {
  readonly shelf: HandShelf
  readonly reviewer: HandReviewer
  readonly verifyToken: TokenVerifier
  readonly onError?: (error: unknown) => void
}

export function withHandCalls(options: HandCalls, next: Listener): Listener {
  // One review at a time for each player, or one of them could fill the queue.
  const asking = new Set<string>()
  return jsonDoor(HANDS_PREFIX, (call) => answer(options, asking, call), next, options.onError)
}

const refuse = (status: number, error: string): JsonAnswer => ({ status, body: { error } })

async function answer(
  { shelf, reviewer, verifyToken }: HandCalls,
  asking: Set<string>,
  { method, path, authorization, body }: JsonCall,
): Promise<JsonAnswer> {
  const shown = /^\/shared\/([^/]+)$/.exec(path)?.[1]
  if (shown !== undefined) {
    if (method !== 'GET') return refuse(405, 'A shared hand is only read.')
    const hand = SHARE_ID.test(shown) ? await shelf.shared(shown) : null
    return hand === null
      ? refuse(404, 'There is no hand at this link.')
      : { status: 200, body: hand }
  }

  const token = /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
  const player = token === undefined ? null : await verifyToken(token).catch(() => null)
  if (player === null) return refuse(401, 'Open River first.')
  const { playerId } = player

  const link = /^\/share\/([^/]+)$/.exec(path)?.[1]
  if (link !== undefined) {
    if (method !== 'DELETE') return refuse(405, 'A link is only taken down here.')
    const gone = SHARE_ID.test(link) && (await shelf.unshare(playerId, link))
    return gone ? { status: 204 } : refuse(404, 'You have no such link.')
  }

  if (path !== '/review' && path !== '/share') return refuse(404, 'No such call.')
  if (method !== 'POST') return refuse(405, 'That call is a POST.')
  const handId = (body as { handId?: unknown } | null)?.handId
  if (typeof handId !== 'string' || handId.length === 0 || handId.length > 200) {
    return refuse(400, 'Which hand?')
  }
  const saved = await shelf.find(playerId, handId)
  if (saved === null) return refuse(404, 'That hand is not in your record.')

  if (path === '/share') {
    const copy = sharedHand(saved, playerId, await shelf.nameOf(playerId))
    if (copy === null) return refuse(422, 'That hand cannot be shared.')
    return {
      status: 200,
      body: { id: await shelf.share(playerId, handId, copy.hand, copy.people) },
    }
  }

  if (saved.review?.version === REVIEW_VERSION) return { status: 200, body: saved.review }
  if (saved.ownHole === null) return refuse(422, 'Your cards were not kept for that hand.')
  if (asking.has(playerId)) return refuse(429, 'Your last hand is still being worked out.')
  asking.add(playerId)
  try {
    const review = await reviewer.review(saved.record, playerId, saved.ownHole)
    if (review === 'busy') return refuse(503, 'The solver is busy. Try again in a minute.')
    if (review === null) return refuse(422, 'The solver could not work that hand out.')
    // The answer is worth giving even where it cannot be kept. One with a gap in it is not
    // kept, because a server with less to do may fill it next time.
    if (!review.decisions.some(({ why }) => why === 'unsolved'))
      await shelf.keepReview(playerId, handId, review).catch(() => undefined)
    return { status: 200, body: review }
  } finally {
    asking.delete(playerId)
  }
}

export class SupabaseHandShelf implements HandShelf {
  private readonly rest: string

  constructor(
    private readonly options: {
      supabaseUrl: string
      serviceRoleKey: string
      fetch?: typeof fetch
    },
  ) {
    this.rest = `${options.supabaseUrl.replace(/\/$/, '')}/rest/v1/`
  }

  async find(playerId: string, handId: string): Promise<SavedHand | null> {
    const [row] = await this.call('GET', 'player_hands', {
      player_id: `eq.${playerId}`,
      hand_id: `eq.${handId}`,
      select: 'played_at,record,own_hole,shown,opponents,review',
    })
    if (row === undefined) return null
    return {
      playedAtMs: Date.parse(String(row.played_at)),
      record: row.record as SavedHand['record'],
      ownHole: Array.isArray(row.own_hole) ? (row.own_hole as SavedHand['ownHole']) : null,
      shown: (row.shown as SavedHand['shown'] | null) ?? {},
      opponents: Array.isArray(row.opponents) ? row.opponents.map(String) : [],
      review: row.review as HandReview | null,
    }
  }

  async keepReview(playerId: string, handId: string, review: HandReview): Promise<void> {
    await this.call(
      'PATCH',
      'player_hands',
      { player_id: `eq.${playerId}`, hand_id: `eq.${handId}` },
      { review },
      'return=minimal',
    )
  }

  async nameOf(playerId: string): Promise<string> {
    const [row] = await this.call('GET', 'players', {
      id: `eq.${playerId}`,
      select: 'display_name',
    })
    return typeof row?.display_name === 'string' ? row.display_name : 'A player'
  }

  async share(
    playerId: string,
    handId: string,
    hand: SharedHand,
    people: readonly string[],
  ): Promise<string> {
    // The same hand keeps the link it has, with whatever is known of it now.
    const [row] = await this.call(
      'POST',
      'shared_hands',
      { on_conflict: 'owner,hand_id', select: 'id' },
      { owner: playerId, hand_id: handId, hand, people },
      'resolution=merge-duplicates,return=representation',
    )
    if (typeof row?.id !== 'string') throw new Error('Supabase returned no shared hand')
    return row.id
  }

  async unshare(playerId: string, id: string): Promise<boolean> {
    const rows = await this.call(
      'DELETE',
      'shared_hands',
      { id: `eq.${id}`, owner: `eq.${playerId}`, select: 'id' },
      undefined,
      'return=representation',
    )
    return rows.length > 0
  }

  async shared(id: string): Promise<SharedHand | null> {
    const [row] = await this.call('GET', 'shared_hands', { id: `eq.${id}`, select: 'hand' })
    return row === undefined ? null : (row.hand as SharedHand)
  }

  private async call(
    method: string,
    table: string,
    query: Record<string, string>,
    body?: unknown,
    prefer?: string,
  ): Promise<Record<string, unknown>[]> {
    const { serviceRoleKey, fetch: request = fetch } = this.options
    const response = await request(`${this.rest}${table}?${new URLSearchParams(query)}`, {
      method,
      headers: {
        ...serviceHeaders(serviceRoleKey),
        ...(prefer === undefined ? {} : { prefer }),
      },
      signal: AbortSignal.timeout(5_000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!response.ok) throw new Error(`${table} ${method} failed with ${response.status}`)
    const text = await response.text()
    return text === '' ? [] : (JSON.parse(text) as Record<string, unknown>[])
  }
}
