'use client'

import { useEffect, useRef, useState } from 'react'
import { slowest } from './frames-count'

const HIDDEN = 'river-frames-hidden'
/** How much of the recent past is counted, in milliseconds. */
const PAST = 4000

const kept = () => {
  try {
    return window.localStorage.getItem(HIDDEN) === '1'
  } catch {
    return false
  }
}

/**
 * How many pictures a second there really are, and the longest wait between two of them lately.
 * For whoever is working on the room: press it, or the key under Escape, to put it away or bring it back.
 */
export function Frames() {
  const [hidden, setHidden] = useState(kept)
  const text = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    try {
      window.localStorage.setItem(HIDDEN, hidden ? '1' : '0')
    } catch {
      // It comes back next time.
    }
  }, [hidden])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'Backquote' || event.repeat) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return
      setHidden((was) => !was)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (hidden) return
    const times: number[] = []
    let [at, said, last] = [0, 0, 0]
    const tick = (now: number) => {
      // Nobody was looking: the gap is not a slow picture.
      if (last > 0 && document.visibilityState === 'visible') times.push(now - last)
      last = now
      if (now - said > 500 && times.length > 1) {
        said = now
        const { mean, worst, dropped } = slowest(times, PAST)
        if (text.current !== null) {
          text.current.textContent = `${Math.round(1000 / mean)} fps  slowest ${worst.toFixed(0)} ms${dropped > 0 ? `  ${dropped} late` : ''}`
          text.current.style.color = worst > 50 ? '#ff9d7a' : worst > 25 ? '#f0cf87' : '#a9d8b4'
        }
      }
      at = requestAnimationFrame(tick)
    }
    at = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(at)
  }, [hidden])
  if (hidden) return null
  return (
    <button
      type="button"
      title="Frames a second, and the longest wait between two in the last four seconds. Press to hide; the key under Escape brings it back."
      onClick={() => setHidden(true)}
      style={{
        position: 'absolute',
        // Over the row of buttons, where the table has nothing of its own.
        left: 96,
        top: 8,
        zIndex: 70,
        padding: '3px 10px',
        border: 0,
        borderRadius: 3,
        background: 'rgb(4 6 11 / 78%)',
        font: '600 24px ui-monospace, Consolas, monospace',
        whiteSpace: 'pre',
        cursor: 'pointer',
      }}
    >
      <span ref={text} style={{ color: '#a9d8b4' }}>
        counting
      </span>
    </button>
  )
}
