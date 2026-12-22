'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { tableSound } from '@/lib/table-sound'
import { OUTSIDE } from './acoustics'
import { ARRIVAL, Arrival, PASS, THROUGH } from './arrival'
import { soundArrival } from './arrival-sound'
import styles from './arriving.module.css'

const SEEN = 'river-arrived'

/** Whether to film the way in: once a visit, and never for somebody who asked for less movement. */
export function firstArrival(): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  try {
    return window.sessionStorage.getItem(SEEN) === null
  } catch {
    return false
  }
}
function remember() {
  try {
    window.sessionStorage.setItem(SEEN, '1')
  } catch {
    // Somebody whose browser keeps nothing sees it every time.
  }
}

/** The shot itself, begun once the room is there to arrive in. */
export function ArrivalShot({ onStart, onDone }: { onStart: () => void; onDone: () => void }) {
  const at = useRef(0)
  const ready = useRef({ frames: 0, even: 0, begun: false })
  const over = useRef(false)
  const hush = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      OUTSIDE.value = 0
      hush.current?.()
      hush.current = null
    },
    [],
  )
  useFrame((_, dt) => {
    // The first few frames build everything the shot is made of, and take as long as they take: it
    // waits in the dark for the picture to run evenly, but not for ever on a slow machine.
    const now = ready.current
    now.frames++
    now.even = dt < 0.05 ? now.even + 1 : 0
    if (!now.begun && (now.frames < 5 || (now.even < 6 && now.frames < 90))) return
    if (!now.begun) {
      now.begun = true
      remember()
      onStart()
      const out = tableSound.output()
      if (out !== null && out.context.state === 'running' && !tableSound.isMuted())
        hush.current = soundArrival(out.context, out.master, out.context.currentTime + 0.05, {
          pass: PASS,
          through: THROUGH,
          end: ARRIVAL,
        })
    }
    at.current += Math.min(dt, 0.1)
    OUTSIDE.value = at.current < THROUGH ? 1 : 0
    if (at.current < ARRIVAL || over.current) return
    over.current = true
    onDone()
  }, -1.5)
  return <Arrival at={() => at.current} />
}

/** What is laid over it: black till there is a picture, the name of the train, and a way past. */
export function Arriving({ started, onDone }: { started: boolean; onDone: () => void }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) onDone()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onDone])
  return (
    <button
      type="button"
      data-takeover=""
      className={`${styles.arriving} ${started ? styles.started : ''}`}
      aria-label="Skip to the table"
      onClick={onDone}
    >
      <span className={styles.dark} />
      <span className={styles.title}>
        <span className={styles.name}>The Night Train</span>
        <span className={styles.line}>A private carriage. One seat left.</span>
      </span>
      <span className={styles.skip}>Any key to take your seat</span>
    </button>
  )
}
