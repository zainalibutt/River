/**
 * The files of the train itself, seen from outside only while somebody is on their way in. They are the
 * largest things in the room and are wanted first, so they are fetched while there is nothing else to
 * do: from the front page, once it has settled.
 */
export const TRAIN_FILES = {
  engine: '/assets/stylised/train/engine.glb',
  coach: '/assets/stylised/train/coach.glb',
} as const

/** How long a page is left alone before it is asked to carry anything for the next one, in milliseconds. */
const SETTLED = 2500

/** Has the browser keep them. Returns how to call it off. */
export function fetchTrainAhead(): () => void {
  const off = () => {}
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.NEXT_PUBLIC_RIVER_3D !== 'on' ||
    process.env.NEXT_PUBLIC_RIVER_3D_ROOM !== 'train'
  )
    return off
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (connection?.saveData || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return off
  if (window.matchMedia('(max-width: 900px)').matches) return off
  const stop = new AbortController()
  const timer = window.setTimeout(() => {
    for (const file of Object.values(TRAIN_FILES))
      fetch(file, { priority: 'low', signal: stop.signal })
        // Read to its end, or it is not kept.
        .then((answer) => answer.arrayBuffer())
        .catch(() => {})
  }, SETTLED)
  return () => {
    window.clearTimeout(timer)
    stop.abort()
  }
}
