'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * The carriage behind the menu, moving: sixteen seconds of the same view with the country going by
 * and people minding their drinks, its end melted into its beginning. It fades in over the still
 * once it is actually playing, and it starts on the still's own moment, so nothing jumps.
 *
 * Two copies take turns. A film told to loop goes back for its first picture when it has shown its
 * last, and stands still for as long as that takes; here the other copy is already standing on it.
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

/** The other one is sent off this long before the end: about what a film takes to get going. */
const HANDOVER = 0.045

export function MenuDrift() {
  const [wanted, setWanted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const films = useRef<(HTMLVideoElement | null)[]>([])

  // After the page and its still have arrived, so the loop never competes with them.
  useEffect(() => {
    const begin = () => setWanted(wantsDrift())
    if (document.readyState === 'complete') begin()
    else window.addEventListener('load', begin, { once: true })
    return () => window.removeEventListener('load', begin)
  }, [])

  /** From this copy to the other, which takes its place on the screen with its first new picture. */
  const handOver = useCallback((which: number) => {
    const [from, to] = [films.current[which], films.current[1 - which]]
    if (!from || !to || !to.paused) return
    const swap = () => {
      to.style.opacity = '1'
      from.style.opacity = '0'
      from.pause()
      from.currentTime = 0
    }
    if ('requestVideoFrameCallback' in to) to.requestVideoFrameCallback(swap)
    else (to as HTMLVideoElement).addEventListener('playing', swap, { once: true })
    // Refused, the last picture simply stays where it is.
    void to.play().catch(() => {})
  }, [])

  useEffect(() => {
    if (!wanted) return
    const stops = films.current.map((film, which) => {
      if (film === null || !('requestVideoFrameCallback' in film)) return () => {}
      let asked = 0
      const watch: VideoFrameRequestCallback = (_, frame) => {
        if (film.duration - frame.mediaTime < HANDOVER + 1 / 24) handOver(which)
        asked = film.requestVideoFrameCallback(watch)
      }
      asked = film.requestVideoFrameCallback(watch)
      return () => film.cancelVideoFrameCallback(asked)
    })
    return () => {
      for (const stop of stops) stop()
    }
  }, [wanted, handOver])

  if (!wanted) return null
  return (
    <div className={`club-home-drift${playing ? ' playing' : ''}`}>
      {[0, 1].map((which) => (
        <video
          key={which}
          ref={(film) => {
            films.current[which] = film
          }}
          style={{ opacity: which === 0 ? 1 : 0 }}
          autoPlay={which === 0}
          muted
          playsInline
          preload="auto"
          onPlaying={() => setPlaying(true)}
          onEnded={() => handOver(which)}
        >
          {DRIFT_SOURCES.map(([src, type]) => (
            <source key={src} src={src} type={type} />
          ))}
        </video>
      ))}
    </div>
  )
}
