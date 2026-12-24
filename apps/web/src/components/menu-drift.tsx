'use client'

import { useEffect, useState } from 'react'

/**
 * The carriage behind the menu, moving: sixteen seconds of the same view with the country going by
 * and people minding their drinks, its end melted into its beginning. It fades in over the still
 * once it is actually playing, and it starts on the still's own moment, so nothing jumps.
 *
 * Only where it costs nobody anything: a wide screen, a machine with something to spare, a
 * connection that is neither metered nor slow, and somebody who has not asked for less movement.
 * Everybody else keeps the still.
 */

const DRIFT_QUERY = '(min-width: 900px) and (min-aspect-ratio: 4/3)'
/** The smaller file first, for the browsers that can read it. */
const DRIFT_SOURCES = [
  ['/menu/night-train.webm', 'video/webm; codecs="av01.0.08M.10"'],
  ['/menu/night-train.mp4', 'video/mp4'],
] as const

interface Machine extends Navigator {
  deviceMemory?: number
  connection?: { saveData?: boolean; effectiveType?: string; type?: string }
}

function wantsDrift(): boolean {
  if (!window.matchMedia(DRIFT_QUERY).matches) return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  const { connection, deviceMemory, hardwareConcurrency } = navigator as Machine
  if ((deviceMemory ?? 8) < 4 || (hardwareConcurrency ?? 4) < 2) return false
  return (
    connection?.saveData !== true &&
    connection?.type !== 'cellular' &&
    (connection?.effectiveType ?? '4g') === '4g'
  )
}

export function MenuDrift() {
  const [wanted, setWanted] = useState(false)
  const [playing, setPlaying] = useState(false)

  // After the page and its still have arrived, so the loop never competes with them.
  useEffect(() => {
    const begin = () => setWanted(wantsDrift())
    if (document.readyState === 'complete') begin()
    else window.addEventListener('load', begin, { once: true })
    return () => window.removeEventListener('load', begin)
  }, [])

  if (!wanted) return null
  return (
    <video
      className={`club-home-drift${playing ? ' playing' : ''}`}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      onPlaying={() => setPlaying(true)}
    >
      {DRIFT_SOURCES.map(([src, type]) => (
        <source key={src} src={src} type={type} />
      ))}
    </video>
  )
}
