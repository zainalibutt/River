import type { TokenVerifier } from './auth.js'
import { readBody, sendBounded, serviceHeaders } from './supabase-rest.js'

/** Everybody a player should not be sent to sit with: those they blocked, and those who blocked them. */
export type KeptApart = (authorization: string | null) => Promise<ReadonlySet<string>>

const NOBODY: ReadonlySet<string> = new Set()

/**
 * Reads blocks for Quick Play. Somebody whose blocks cannot be read is still
 * found a game: they can leave a table, and nobody blocked is told anything.
 */
export function supabaseKeptApart(options: {
  supabaseUrl: string
  serviceRoleKey: string
  verifyToken: TokenVerifier
  fetch?: typeof fetch
}): KeptApart {
  const { serviceRoleKey, verifyToken, fetch: request = fetch } = options
  const rest = `${options.supabaseUrl.replace(/\/$/, '')}/rest/v1/player_blocks`
  return async (authorization) => {
    const token = /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
    if (token === undefined) return NOBODY
    try {
      const { playerId } = await verifyToken(token)
      const query = new URLSearchParams({
        select: 'blocker,blocked',
        or: `(blocker.eq.${playerId},blocked.eq.${playerId})`,
      })
      const response = await sendBounded(
        request,
        `${rest}?${query}`,
        { method: 'GET' },
        serviceHeaders(serviceRoleKey),
        2_000,
      )
      const rows = (await readBody(response)) as { blocker: string; blocked: string }[]
      return new Set(rows.map((row) => (row.blocker === playerId ? row.blocked : row.blocker)))
    } catch {
      return NOBODY
    }
  }
}
