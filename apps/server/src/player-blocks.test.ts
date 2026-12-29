import { describe, expect, it, vi } from 'vitest'
import { supabaseKeptApart } from './player-blocks.js'

function blocks(answer: () => Promise<Response>) {
  const request = vi.fn(answer)
  const apart = supabaseKeptApart({
    supabaseUrl: 'http://db.test',
    serviceRoleKey: 'key',
    verifyToken: async (token) => {
      if (token !== 'ann') throw new Error('invalid token')
      return { playerId: 'ann-id', anonymous: false, admin: false }
    },
    fetch: request as unknown as typeof fetch,
  })
  return { apart, request }
}

describe('who a player is kept apart from', () => {
  it('counts a block made by either of them', async () => {
    const { apart } = blocks(async () =>
      Response.json([
        { blocker: 'ann-id', blocked: 'ben-id' },
        { blocker: 'car-id', blocked: 'ann-id' },
      ]),
    )
    expect(await apart('Bearer ann')).toEqual(new Set(['ben-id', 'car-id']))
  })

  it('asks nothing for somebody it does not know, and still finds a game when it cannot ask', async () => {
    const { apart, request } = blocks(async () => new Response('', { status: 503 }))
    expect((await apart(null)).size).toBe(0)
    expect((await apart('Bearer forged')).size).toBe(0)
    expect(request).not.toHaveBeenCalled()
    expect((await apart('Bearer ann')).size).toBe(0)
  })
})
