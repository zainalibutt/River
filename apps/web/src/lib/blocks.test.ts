import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeBlock, onBlocksChanged, readBlocks, sayBlocksChanged } from './blocks'

afterEach(() => vi.unstubAllGlobals())

/** The one question asked of the database, with the answer it is given. */
const client = (answer: () => Promise<unknown>) =>
  ({
    from: (table: string) => {
      expect(table).toBe('player_blocks')
      return { select: () => ({ order: () => ({ limit: answer }) }) }
    },
  }) as unknown as SupabaseClient

describe('the block list at a table', () => {
  it('is everybody the account has blocked', async () => {
    const rows = [{ blocked: 'a' }, { blocked: 'b' }]
    expect(await readBlocks(client(async () => ({ data: rows, error: null })))).toEqual(['a', 'b'])
  })

  it('is unknown, and no trouble to the table, when it cannot be read', async () => {
    const refused = client(async () => ({ data: null, error: { message: 'no' } }))
    expect(await readBlocks(refused)).toBeNull()
    const down = client(async () => {
      throw new Error('unreachable')
    })
    expect(await readBlocks(down)).toBeNull()
  })

  it('says whether a change went through', async () => {
    const fetch = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    expect(await changeBlock(async () => 'token', 'a', true)).toBe(true)
    expect(fetch).toHaveBeenCalledWith(
      '/api/friends',
      expect.objectContaining({ body: JSON.stringify({ kind: 'block', playerId: 'a' }) }),
    )
    fetch.mockResolvedValueOnce(new Response('{}', { status: 502 }))
    expect(await changeBlock(async () => 'token', 'a', false)).toBe(false)
    expect(await changeBlock(() => Promise.reject(new Error('signed out')), 'a', true)).toBe(false)
  })

  it('hears of a block made in another tab at once', async () => {
    let stop = () => {}
    await new Promise<void>((heard) => {
      stop = onBlocksChanged(heard)
      sayBlocksChanged()
    })
    stop()
  })
})
