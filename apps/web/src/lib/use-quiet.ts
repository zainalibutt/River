import type { SupabaseClient } from '@supabase/supabase-js'
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { changeBlock, onBlocksChanged, readBlocks, sayBlocksChanged } from './blocks'
import { MUTED_KEY, readMutes, withMute, withoutMute, writeMutes } from './mutes'

const NOBODY: readonly string[] = []
/** How soon a block list that could not be read is asked for again. */
const ASK_AGAIN_MS = 15_000

/**
 * Everybody this player hears nothing from: those muted in this browser, and those their account
 * has blocked. `now` is the same answer for whoever listens outside of a render.
 */
export function useQuiet(
  /** The account's client once signed in; null for a guest, who has nobody blocked. */
  account: SupabaseClient | null,
  accessToken: () => Promise<string>,
) {
  const [muted, setMuted] = useState(NOBODY)
  const [blocked, setBlocked] = useState(NOBODY)
  const quiet = useMemo<ReadonlySet<string>>(
    () => new Set([...muted, ...blocked]),
    [muted, blocked],
  )
  const now: RefObject<ReadonlySet<string>> = useRef(quiet)
  now.current = quiet

  // Read once the page is live, because the server has no browser storage and the two must match.
  useEffect(() => {
    const read = () => {
      try {
        setMuted(readMutes(window.localStorage))
      } catch {
        // Storage itself is blocked: nobody is muted yet, and a mute lasts as long as the page.
      }
    }
    read()
    const elsewhere = (event: StorageEvent) => {
      if (event.key === MUTED_KEY) read()
    }
    window.addEventListener('storage', elsewhere)
    return () => window.removeEventListener('storage', elsewhere)
  }, [])

  const mine = useRef(muted)
  mine.current = muted
  const setMute = useCallback((playerId: string, on: boolean) => {
    const next = on ? withMute(mine.current, playerId) : withoutMute(mine.current, playerId)
    mine.current = next
    setMuted(next)
    try {
      writeMutes(window.localStorage, next)
    } catch {
      // As above.
    }
  }, [])

  // A list asked for before a change made here says nothing of it, so only the newest one counts.
  const asked = useRef(0)
  const refresh = useCallback(async () => {
    if (account === null) return true
    asked.current += 1
    const turn = asked.current
    const list = await readBlocks(account)
    if (list !== null && turn === asked.current) setBlocked(list)
    return list !== null
  }, [account])
  useEffect(() => {
    if (account === null) {
      asked.current += 1
      setBlocked(NOBODY)
      return
    }
    let gone = false
    let timer: number | undefined
    const ask = async () => {
      window.clearTimeout(timer)
      if (!(await refresh()) && !gone) timer = window.setTimeout(ask, ASK_AGAIN_MS)
    }
    // Somebody blocked on another device is caught up with when this page is come back to.
    const back = () => {
      if (document.visibilityState === 'visible') void ask()
    }
    void ask()
    const stop = onBlocksChanged(() => void ask())
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      window.clearTimeout(timer)
      stop()
      document.removeEventListener('visibilitychange', back)
    }
  }, [account, refresh])

  /** Shown at once, and put back if it did not go through. */
  const setBlock = useCallback(
    async (playerId: string, on: boolean): Promise<boolean> => {
      const show = (blocks: boolean) =>
        setBlocked((list) =>
          blocks ? [...withoutMute(list, playerId), playerId] : withoutMute(list, playerId),
        )
      asked.current += 1
      show(on)
      const done = await changeBlock(accessToken, playerId, on)
      if (done) sayBlocksChanged()
      else show(!on)
      void refresh()
      return done
    },
    [accessToken, refresh],
  )

  return { quiet, now, muted, blocked, setMute, setBlock }
}
