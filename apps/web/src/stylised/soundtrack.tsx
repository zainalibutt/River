'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import { tableSound } from '@/lib/table-sound'
import type { Clock } from './character'
import { due, type Hit, score, startTrain } from './sound'
import type { Act } from './stage'
import { sound, type Voice } from './voices'

const made = (effect: Hit['effect']): effect is `made:${Voice}` => effect.startsWith('made:')

/** Plays the hand's sounds as the clock passes them, and keeps the train running underneath. */
export function Soundtrack({ hand, clock }: { hand: readonly Act[]; clock: RefObject<Clock> }) {
  const hits = useMemo(() => score(hand), [hand])
  const last = useRef<number | null>(null)
  const stop = useRef<(() => void) | null>(null)

  useEffect(() => {
    // The browser starts audio only for a person; the first press anywhere is that person.
    const unlock = () => tableSound.unlock()
    if (process.env.NODE_ENV !== 'production') Object.assign(window, { riverSound: tableSound })
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      stop.current?.()
      stop.current = null
    }
  }, [])

  useFrame(() => {
    const now = clock.current.now
    if (stop.current === null) {
      const out = tableSound.output()
      if (out !== null)
        stop.current = startTrain(
          out.context,
          out.master,
          1,
          () => tableSound.isMuted() || document.visibilityState === 'hidden',
        )
    }
    const from = last.current ?? now
    last.current = now
    const out = tableSound.output()
    const heard = out !== null && out.context.state === 'running' && !tableSound.isMuted()
    for (const hit of due(hits, from, now)) {
      if (!made(hit.effect)) tableSound.play(hit.effect, hit.volume)
      else if (heard)
        sound(out.context, out.master, hit.effect.slice(5) as Voice, out.context.currentTime, {
          volume: hit.volume,
          pan: hit.pan,
          length: hit.length,
          seed: hit.at,
        })
    }
  })
  return null
}
