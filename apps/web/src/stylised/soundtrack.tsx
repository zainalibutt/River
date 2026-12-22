'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import { tableSound } from '@/lib/table-sound'
import { OUTSIDE, room } from './acoustics'
import { startBand } from './band'
import type { Clock } from './character'
import { due, type Hit, lineAt, score, startTrain, stirs } from './sound'
import type { Act } from './stage'
import type { Mood } from './train'
import { sound, type Voice } from './voices'

const made = (effect: Hit['effect']): effect is `made:${Voice}` => effect.startsWith('made:')

const places = new WeakMap<AudioNode, Map<number, StereoPannerNode>>()
/** The way in for a recording made somewhere other than in front of the viewer: one for each place. */
function placed(context: AudioContext, out: AudioNode, pan: number): AudioNode {
  const place = Math.round(pan * 10) / 10
  if (place === 0) return out
  let made = places.get(out)
  if (made === undefined) {
    made = new Map()
    places.set(out, made)
  }
  let node = made.get(place)
  if (node === undefined) {
    node = context.createStereoPanner()
    node.pan.value = Math.max(-0.7, Math.min(0.7, place))
    node.connect(out)
    made.set(place, node)
  }
  return node
}

/** How loud the record is: under everything, and lower still while a big hand is played out. */
const RECORD = 0.3

/**
 * Plays the hand's sounds as the clock passes them, in the room they are made in, and keeps the train
 * running and the record turning underneath.
 */
export function Soundtrack({
  hand,
  clock,
  mood,
}: {
  hand: readonly Act[]
  clock: RefObject<Clock>
  mood?: RefObject<Mood> | undefined
}) {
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
      if (out !== null) {
        const quiet = () => tableSound.isMuted() || document.visibilityState === 'hidden'
        const stops = [
          startTrain(out.context, out.master, 1, quiet, () => lineAt(clock.current.now)),
          startBand(
            out.context,
            out.master,
            quiet,
            () => RECORD * (1 - 0.65 * (mood?.current.dim ?? 0)) * (1 - 0.85 * OUTSIDE.value),
          ),
        ]
        stop.current = () => {
          for (const end of stops) end()
        }
      }
    }
    const from = last.current ?? now
    last.current = now
    const out = tableSound.output()
    const heard = out !== null && out.context.state === 'running' && !tableSound.isMuted()
    if (!heard) return
    // Out in the snow nobody hears a chair.
    const chairs = OUTSIDE.value > 0.5 ? [] : stirs(hand, from, now)
    for (const hit of [...due(hits, from, now), ...chairs]) {
      const { near } = room(out.context, out.master)
      if (!made(hit.effect))
        tableSound.play(hit.effect, hit.volume, placed(out.context, near, hit.pan))
      else
        sound(out.context, near, hit.effect.slice(5) as Voice, out.context.currentTime, {
          volume: hit.volume,
          pan: hit.pan,
          length: hit.length,
          seed: hit.at,
        })
    }
  })
  return null
}
