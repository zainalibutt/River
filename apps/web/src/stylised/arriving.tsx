'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { tableSound } from '@/lib/table-sound'
import { OUTSIDE } from './acoustics'
import { ARRIVAL, Arrival, PASS, THROUGH } from './arrival'
import { soundArrival } from './arrival-sound'
import type { TrainParts } from './train-outside'

/**
 * Whether to film the way in: every time the carriage is opened, and never for somebody who asked for
 * less movement. It used to be once a visit, and whoever came back found only the curtain.
 */
export function firstArrival(): boolean {
  if (typeof window === 'undefined') return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Frames in a row that come in time before the film may start, and the seconds it will wait for them. */
const [EVEN, PATIENCE] = [8, 1.5]
/** Seconds between making its sound, which costs a frame or two, and the first picture of it. */
const HUSH = 0.35
/** A frame this long is late, in seconds, and this many are watched before anything is made of it. */
const [LATE, WATCHED] = [0.022, 30]
/** The moments of it drawn behind the curtain, so that nothing in it is seen for the first time on film. */
export const REHEARSED = [
  0, 0, 1.2, 2.5, 3.8, 4.8, 5.5, 6.1, 6.8, 7.6, 8.4, 9.2, 9.8, 10.4, 11, 11.4, 11.8, 12.4, 13.2, 0,
]

/** The shot itself, begun once the room is there to arrive in and its frames are coming evenly. */
export function ArrivalShot({
  open,
  train,
  onStart,
  onHeavy,
  onDone,
}: {
  /** The whole room has been built and drawn. */
  open: boolean
  train: TrainParts
  onStart: () => void
  /** The machine cannot keep up with a picture this fine. */
  onHeavy: () => void
  onDone: () => void
}) {
  const at = useRef(0)
  const ready = useRef({ rehearsed: 0, waited: 0, even: 0, due: 0, begun: false })
  const over = useRef(false)
  const late = useRef({ seen: 0, late: 0 })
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
    const now = ready.current
    if (!open) {
      at.current = REHEARSED[now.rehearsed++ % REHEARSED.length] ?? 0
      return
    }
    if (!now.begun) {
      at.current = 0
      now.waited += dt
      // A slow machine never runs evenly. It is not kept waiting for ever.
      now.even = dt < 0.05 ? now.even + 1 : 0
      if (now.due === 0) {
        if (now.even < EVEN && now.waited < PATIENCE) return
        now.due = performance.now() + HUSH * 1000
        const out = tableSound.output()
        if (out !== null && out.context.state === 'running' && !tableSound.isMuted())
          hush.current = soundArrival(out.context, out.master, out.context.currentTime + HUSH, {
            pass: PASS,
            through: THROUGH,
            end: ARRIVAL,
          })
        return
      }
      if (performance.now() < now.due) return
      now.begun = true
      onStart()
    }
    at.current += Math.min(dt, 0.1)
    const count = late.current
    if (dt > LATE) count.late++
    if (++count.seen === WATCHED) {
      if (count.late > WATCHED / 3) onHeavy()
      late.current = { seen: 0, late: 0 }
    }
    OUTSIDE.value = at.current < THROUGH ? 1 : 0
    if (at.current < ARRIVAL || over.current) return
    over.current = true
    onDone()
  }, -1.5)
  return <Arrival at={() => at.current} train={train} />
}
