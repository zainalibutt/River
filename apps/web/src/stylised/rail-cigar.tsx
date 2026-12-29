'use client'

/** The viewer's own cigar, in its dish by their right hand: asked for, it is smoked and laid back. */

import { useFrame } from '@react-three/fiber'
import { type RefObject, useContext, useMemo, useState } from 'react'
import { carriage } from './carriage-sound'
import type { Clock } from './character'
import { AtTable } from './emote-fan'
import { KeepsakeButton } from './keepsake-button'
import { mayPerform, shutsAfter } from './manners-gate'
import { type Beat, gestureLength, smoked } from './motion'
import { type Act, ashAt, HERO, HERO_AT } from './stage'

/** Heard at a moment of it, if it has got so far. */
const HEARD = [
  [2.25, 'ember', 0.5],
  [6.98, 'laid', 0.22],
] as const

const dish = () => ashAt()[0]?.at ?? [0.4, 0, HERO_AT.z - 0.4]
let was: { key: string; at: { x: number; z: number } } | null = null
/** Where it lies in the frame of whoever sits there, who has the table straight ahead: the same one each time. */
export function CIGAR_AT(): { x: number; z: number } {
  const [x, , z] = dish()
  const key = `${x},${z},${HERO_AT.z}`
  if (was?.key !== key) was = { key, at: { x: HERO_AT.x - x, z: HERO_AT.z - z } }
  return was.at
}

interface Smoke {
  at: number
  /** When the table called, in seconds from then. */
  called: number
}

export function useSmoke(
  seat: number,
  clock: RefObject<Clock>,
  acts: readonly Act[],
  ready: () => boolean,
  theirs: boolean,
) {
  const [smoke, setSmoke] = useState<Smoke | null>(null)
  const { playing } = useContext(AtTable)
  const doing = playing.get(seat)
  const heard = useMemo(() => ({ at: 0 }), [])
  const play = () => {
    const { now } = clock.current
    if (smoke !== null && now < smoke.at + gestureLength('draw')) return
    if (!theirs || !ready() || !mayPerform(acts, seat, now)) return
    heard.at = 0
    setSmoke({ at: now, called: Number.POSITIVE_INFINITY })
  }
  useFrame(() => {
    if (smoke === null) return
    const age = clock.current.now - smoke.at
    if (age >= gestureLength('draw') + 1) return setSmoke(null)
    if (smoke.called < Number.POSITIVE_INFINITY) return
    for (const [at, what, loud] of HEARD) if (at > heard.at && at <= age) carriage[what](0.12, loud)
    heard.at = age
    // Wanted by the game, or by a gesture of their own: it goes back in its dish first.
    const wanted =
      shutsAfter(acts, seat, smoke.at) <= clock.current.now ||
      !ready() ||
      doing?.some(({ at }) => at > smoke.at && at <= clock.current.now)
    if (wanted) setSmoke({ ...smoke, called: age })
  }, -0.6)
  const beat = useMemo<Beat | null>(
    () =>
      smoke === null || !theirs
        ? null
        : { at: smoke.at, gesture: 'draw', keys: smoked(smoke.called) },
    [smoke, theirs],
  )
  /** With what they do besides, once for each that is asked about. */
  const joined = useMemo(
    () => ({ beat, by: new WeakMap<readonly Beat[], readonly Beat[]>() }),
    [beat],
  )
  return {
    play,
    ready,
    /** What they do besides, with it among them. */
    with(beats: readonly Beat[]): readonly Beat[] {
      if (beat === null) return beats
      const had = joined.by.get(beats)
      if (had !== undefined) return had
      const all = [...beats, beat].sort((a, b) => a.at - b.at)
      joined.by.set(beats, all)
      return all
    },
  }
}

export function RailCigar({
  clock,
  acts,
  smoke,
}: {
  clock: RefObject<Clock>
  acts: readonly Act[]
  smoke: ReturnType<typeof useSmoke>
}) {
  const [x, y, z] = dish()
  return (
    <KeepsakeButton
      id="cigar"
      seat={HERO}
      clock={clock}
      acts={acts}
      thing={[x, y + 0.03, z]}
      play={smoke.play}
      description="Smoke"
      ready={smoke.ready}
    />
  )
}
