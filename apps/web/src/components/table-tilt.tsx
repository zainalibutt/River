'use client'

import { useEffect, useRef, useState } from 'react'
import type { TableView } from '@/lib/table-view'

/** How long the camera takes from one end to the other by itself, and how long it stays there. */
const ALONE = 1.15
const STAYS = 1.5
const TILT = '/menu/table-tilt.mp4'

export interface Travel {
  /** Where the bead is while a hand has it; null when it has been let go of. */
  at: number | null
  to: TableView
  /** Counts the times it has been moved: one more is one more to answer. */
  turn: number
}

/**
 * What the bead does, shown as it does it: the table from straight above, coming down into your
 * chair. It lies over the film while the bead is moved, and gives the screen back afterwards.
 */
export function TableTilt({ travel }: { travel: Travel }) {
  const film = useRef<HTMLVideoElement>(null)
  const now = useRef(0)
  const [seen, setSeen] = useState(false)
  const { at, to, turn } = travel

  useEffect(() => {
    if (turn === 0) return
    const video = film.current
    if (video === null) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const end = to === 'three' ? 1 : 0
    // The first time it is asked for, it starts from the end the bead was lying at.
    if (turn === 1) now.current = at === null ? 1 - end : end
    const show = (k: number) => {
      now.current = k
      if (Number.isFinite(video.duration) && !video.seeking)
        video.currentTime = Math.min(video.duration - 0.02, Math.max(0, k * video.duration))
    }
    let asked = 0
    let last = performance.now()
    let left = STAYS
    const tick = (time: number) => {
      const dt = Math.min(0.1, (time - last) / 1000)
      last = time
      asked = requestAnimationFrame(tick)
      if (video.readyState < 2) return
      setSeen(true)
      const goal = at ?? end
      const gap = goal - now.current
      // In a hand it keeps up with the hand; let go of, it goes there at its own pace.
      const step = still ? 1 : at === null ? dt / ALONE : dt * 9
      show(Math.abs(gap) <= step ? goal : now.current + Math.sign(gap) * step)
      if (at === null && now.current === end) left -= dt
      if (left > 0) return
      cancelAnimationFrame(asked)
      setSeen(false)
    }
    asked = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(asked)
  }, [at, to, turn])

  return (
    <video
      ref={film}
      className={`club-home-tilt${seen ? ' seen' : ''}`}
      src={TILT}
      muted
      playsInline
      preload="auto"
    />
  )
}
