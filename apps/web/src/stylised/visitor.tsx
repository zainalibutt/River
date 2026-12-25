'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useState } from 'react'
import type { Clock } from './character'
import { visitAt } from './tunnel'
import { spirit, strangerOf } from './tunnel-shown'

/** Where he stands: beside the camera, so that the glass has him at the dresser's shoulder. */
const [AT, FACES] = [{ x: 0.27, z: 1.15 }, Math.PI + 0.06]
/** How many pictures he is in from the first, under the floor: built then, and not when he comes. */
const BUILT = 12

/** The stranger from the tunnel, who is in the dressing room's glass now and then, and never in the room. */
export function Visitor({
  clock,
  shows,
}: {
  clock: RefObject<Clock>
  shows: RefObject<((seen: boolean) => void) | null>
}) {
  const made = useMemo(() => {
    const dark = spirit()
    return { dark, ...strangerOf(dark) }
  }, [])
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    let drawn = 0
    shows.current = (seen) => {
      const visit = visitAt(clock.current.now)
      const { root } = made
      root.visible = seen && (visit !== null || drawn < BUILT)
      if (!root.visible) return
      drawn++
      made.pose({ since: visit?.since ?? 0, stranger: visit?.stranger ?? 1, hat: still ? 0 : (visit?.hat ?? 0) }) // biome-ignore format: one thing
      root.position.x = AT.x
      root.position.z = AT.z
      root.position.y = visit === null ? -4 : root.position.y * 1.2
      root.rotation.y = FACES
      root.updateMatrixWorld(true)
    }
    return () => {
      shows.current = null
      made.dispose()
      made.dark.dispose()
    }
  }, [made, shows, clock, still])
  // Whatever the glass did, he is not in the room.
  useFrame(() => {
    made.root.visible = false
  })
  return <primitive object={made.root} />
}
