'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { StylisedId } from './cast'
import type { Clock } from './character'
import type { TableState } from './live'
import { type Act, HERO, HERO_AT, SEATS } from './stage'
import { NightTable } from './table'
import type { Mood } from './train'

/**
 * The picture on the front page: the carriage as somebody finds it who has just opened the door.
 * A hand is under way, the lamp is lit, and one chair has been drawn out for them. The page's
 * still and its loop are both photographed from here; the page itself never opens the room.
 */

/** Round the table from the empty chair's left. */
export const DOORWAY_COMPANY: readonly StylisedId[] = ['okoro', 'ines', 'noor', 'dolores']

/** Where the picture is taken from. The wide one leaves its left to the dark panelling, for the menu. */
type Shot = { at: [number, number, number]; aim: [number, number, number]; fov: number }
export const DOORWAY_SHOTS: { wide: Shot; tall: Shot } = {
  wide: { at: [1.0, 1.7, 2.98], aim: [-0.97, 0.9, -0.2], fov: 52 },
  tall: { at: [1.0, 1.7, 2.98], aim: [-0.2, 0.7, -0.2], fov: 70 },
}

const HAND: readonly Act[] = [
  { at: 0, kind: 'deal' },
  { at: 4, kind: 'bet', seat: 0, amount: 1_500 },
  { at: 6, kind: 'bet', seat: 1, amount: 1_500 },
  { at: 8, kind: 'bet', seat: 2, amount: 1_500 },
  { at: 10, kind: 'bet', seat: 3, amount: 1_500 },
  { at: 12, kind: 'gather' },
  { at: 13.5, kind: 'board', from: 0, count: 3 },
]
const TABLE: TableState = {
  hand: HAND,
  past: [],
  stacks: [86_000, 124_000, 97_500, 141_000, 0, 0, 0, 0, 0],
  pot: 0,
  faces: { board: ['Qh', 'Js', 'Th'], shown: {}, own: null },
}

/** Drawn back from the table and turned a little to the door. */
const OFFERED = { back: 0.12, side: 0.26, turn: -1.75 }

/** Moves the empty chair, after the room has set out all of them. */
function Offered() {
  const scene = useThree((s) => s.scene)
  const at = useMemo(() => new THREE.Object3D(), [])
  useFrame(() => {
    scene.traverse((node) => {
      const chairs = node as THREE.InstancedMesh
      if (!chairs.isInstancedMesh || chairs.count !== SEATS.length + 3) return
      chairs.getMatrixAt(SEATS.length, at.matrix)
      at.matrix.decompose(at.position, at.quaternion, at.scale)
      if (Math.abs(at.position.x) > 0.01 || Math.abs(at.position.z - HERO_AT.z) > 0.3) return
      at.position.set(OFFERED.side, 0, HERO_AT.z + OFFERED.back)
      at.rotation.set(0, HERO_AT.facing + OFFERED.turn, 0)
      at.updateMatrix()
      chairs.setMatrixAt(SEATS.length, at.matrix)
      chairs.instanceMatrix.needsUpdate = true
    })
  })
  return null
}

export function Doorway({
  clock,
  mood,
  tall,
  secret = null,
}: {
  clock: RefObject<Clock>
  mood: RefObject<Mood>
  tall: boolean
  /** When the other train goes by, if it does. */
  secret?: number | null
}) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const occupied = useMemo(() => SEATS.map((seat) => seat.index).filter((i) => i !== HERO), [])
  useEffect(() => {
    const shot = tall ? DOORWAY_SHOTS.tall : DOORWAY_SHOTS.wide
    camera.position.set(...shot.at)
    camera.fov = shot.fov
    camera.near = 0.05
    camera.lookAt(...shot.aim)
    camera.updateProjectionMatrix()
  }, [camera, tall])
  return (
    <>
      <NightTable state={TABLE} clock={clock} mood={mood} occupied={occupied} secret={secret} />
      <Offered />
    </>
  )
}
