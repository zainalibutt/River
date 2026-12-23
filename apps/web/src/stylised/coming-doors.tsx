'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { buildLeaf, HALF, LEAF } from './carriage'
import type { Clock } from './character'
import { DOORS, type Door } from './coming'

/** The lobby beyond a door: as deep as somebody needs to stand in, with a low lamp on its far wall. */
const LOBBY = { deep: 1.15, high: 2.3, from: -0.62, to: 1.3 }
function lobby(side: 1 | -1): THREE.BufferGeometry {
  const { deep, high, from, to } = LOBBY
  const geometry = new THREE.BoxGeometry(deep, high, to - from, 6, 14, 12)
  geometry.translate(side * (deep / 2 + 0.03), high / 2 - 0.002, (from + to) / 2)
  const at = geometry.getAttribute('position')
  const colour = new Float32Array(at.count * 3)
  const amber = new THREE.Color('#ff9a4a')
  for (let i = 0; i < at.count; i++) {
    const far = Math.hypot(
      at.getX(i) - side * (deep - 0.1),
      (at.getY(i) - 1.65) * 0.8,
      at.getZ(i) + 0.1,
    )
    const lit = 0.03 + 0.5 / (1 + (far / 0.42) ** 2) / (at.getY(i) < 0.01 ? 2.5 : 1)
    colour.set([amber.r * lit, amber.g * lit, amber.b * lit], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  return geometry
}

const none = new THREE.BufferGeometry()
/** How far one swings, in radians: right back against the side of the lobby. */
const WIDE = 1.65

/** A door at each end of the carriage. They open outward, away from the table. */
export function Doors({
  clock,
  open,
  wood,
  trim,
  pane,
}: {
  clock: RefObject<Clock>
  /** How far each is open at a moment, 0 to 1. */
  open?: ((door: Door, t: number) => number) | undefined
  wood: THREE.Texture
  trim: THREE.Texture
  pane: THREE.Texture
}) {
  const made = useMemo(
    () => ({
      left: buildLeaf(-1),
      right: buildLeaf(1),
      beyond: { left: lobby(-1), right: lobby(1) },
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const leaf of [made.left, made.right])
        for (const part of Object.values(leaf)) part.dispose()
      made.beyond.left.dispose()
      made.beyond.right.dispose()
    },
    [made],
  )
  const leaves = useRef<Partial<Record<Door, THREE.Group | null>>>({})
  const beyond = useRef<Partial<Record<Door, THREE.Mesh | null>>>({})
  useFrame(() => {
    for (const door of ['left', 'right'] as const) {
      const k = open?.(door, clock.current.now) ?? 0
      const leaf = leaves.current[door]
      if (leaf) leaf.rotation.y = (door === 'left' ? -1 : 1) * WIDE * k
      const seen = beyond.current[door]
      if (seen) seen.visible = k > 0
    }
  })
  return (['left', 'right'] as const).map((door) => {
    const side = door === 'left' ? -1 : 1
    const parts = made[door]
    return (
      <group key={door} position={[side * HALF, 0, DOORS[door]]}>
        <mesh
          ref={(mesh) => {
            beyond.current[door] = mesh
          }}
          geometry={made.beyond[door]}
          visible={false}
        >
          <meshBasicMaterial map={wood} vertexColors side={THREE.BackSide} />
        </mesh>
        <group
          position={[0, 0, LEAF.hinge]}
          ref={(group) => {
            leaves.current[door] = group
          }}
        >
          <mesh geometry={parts.wood ?? none} receiveShadow>
            <meshStandardMaterial map={wood} roughness={0.42} />
          </mesh>
          <mesh geometry={parts.trim ?? none} receiveShadow>
            <meshStandardMaterial map={trim} roughness={0.32} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={parts.brass ?? none}>
            <meshStandardMaterial color="#b9863f" metalness={1} roughness={0.3} />
          </mesh>
          <mesh position={[-side * 0.066, 1.42, -LEAF.hinge]} rotation-y={(-side * Math.PI) / 2}>
            <planeGeometry args={[0.45, 0.79]} />
            <meshBasicMaterial map={pane} />
          </mesh>
        </group>
      </group>
    )
  })
}
