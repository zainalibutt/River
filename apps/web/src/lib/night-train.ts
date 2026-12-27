import { phoneWindow } from './phone-layout'
import { TRAIN_ROOM } from './three-d'

/**
 * The files of the train itself, seen from outside only while somebody is on their way in. They are the
 * largest things in the room and are wanted first, so they are fetched while there is nothing else to
 * do: from the front page, once it has settled.
 */
export const TRAIN_FILES = {
  engine: '/assets/stylised/train/engine.glb',
  coach: '/assets/stylised/train/coach.glb',
} as const

/**
 * Whoever is on the train every night: the two at the bar, the conductor, and the players of the house.
 * Who else is depends on the table, which nobody has chosen yet.
 */
export const REGULARS = ['avery', 'quinn', 'albin', 'nyx', 'midas'] as const

/** The room itself and the screen over it. The check on production stays beside the import: see three-d. */
const room =
  (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_RIVER_3D_PUBLIC === 'on') &&
  TRAIN_ROOM
    ? async () => {
        // In turn: the page stands still while each of them starts, and would for all of them together.
        await import('@/stylised/loading-screen')
        await import('@/components/river-venue')
        await import('@/stylised/venue')
      }
    : null

/** How long a page is left alone before it is asked to carry anything for the next one, in milliseconds. */
const SETTLED = 2500

/** Has the browser keep them. Returns how to call it off. */
export function fetchTrainAhead(): () => void {
  const off = () => {}
  if (!TRAIN_ROOM) return off
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (connection?.saveData || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return off
  // An upright phone is only ever given the flat table, whatever was once chosen on it.
  if (phoneWindow() || window.matchMedia('(max-width: 900px)').matches) return off
  const stop = new AbortController()
  const keep = (files: readonly string[]) =>
    Promise.all(
      files.map((file) =>
        fetch(file, { priority: 'low', signal: stop.signal })
          // Read to its end, or it is not kept.
          .then((answer) => answer.arrayBuffer())
          .catch(() => {}),
      ),
    )
  const timer = window.setTimeout(async () => {
    // One lot after another, so that the train is never kept waiting by its passengers.
    await keep(Object.values(TRAIN_FILES))
    if (!stop.signal.aborted) await room?.().catch(() => {})
    if (!stop.signal.aborted) await keep(REGULARS.map((id) => `/assets/stylised/${id}.glb`))
  }, SETTLED)
  return () => {
    window.clearTimeout(timer)
    stop.abort()
  }
}
