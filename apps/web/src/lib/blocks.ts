import type { SupabaseClient } from '@supabase/supabase-js'

/** The newest this many are read, which is as many as the database gives at once. */
const BLOCKS_READ = 1_000

/** Everybody the signed-in player has blocked, or null when that cannot be read. */
export async function readBlocks(client: SupabaseClient): Promise<readonly string[] | null> {
  try {
    // The database lets a player read the blocks they made and nobody else's.
    const { data, error } = await client
      .from('player_blocks')
      .select('blocked')
      .order('created_at', { ascending: false })
      .limit(BLOCKS_READ)
    if (error !== null || !Array.isArray(data)) return null
    return data.map((row) => String(row.blocked))
  } catch {
    return null
  }
}

/** Blocks or unblocks somebody. False when it did not go through. */
export async function changeBlock(
  accessToken: () => Promise<string>,
  playerId: string,
  blocked: boolean,
): Promise<boolean> {
  try {
    const response = await fetch('/api/friends', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ kind: blocked ? 'block' : 'unblock', playerId }),
    })
    return response.ok
  } catch {
    return false
  }
}

const CHANNEL = 'river:blocks'

/** Tells any table open in another tab that the list has changed. */
export function sayBlocksChanged(): void {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage('changed')
  channel.close()
}

export function onBlocksChanged(heard: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = heard
  return () => channel.close()
}
