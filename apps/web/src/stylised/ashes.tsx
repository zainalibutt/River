'use client'

/** The cigars left burning on the rail, and the corners of the picture. */

import { useFrame } from '@react-three/fiber'
import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react'
import * as THREE from 'three'
import type { Clock } from './character'
import { keepsake, onKeep } from './keepsakes'
import { FLAT } from './light'
import { CIGAR, laidIn, makeCigar, makeDish, SHARED } from './props'
import { ashAt } from './stage'

/** A cigar left in its dish, its lit end inward. */
function buildAsh() {
  const whole = new THREE.Group()
  const cigar = makeCigar()
  laidIn(-Math.PI / 2, cigar.quaternion, cigar.position)
  const dish = makeDish()
  dish.rotation.y = -Math.PI / 2
  whole.add(dish, cigar)
  const glow = cigar.getObjectByName(CIGAR.glow) as THREE.Mesh
  return { whole, glow: glow.material as THREE.MeshBasicMaterial }
}

function Cigar({
  at,
  turn,
  seed,
  clock,
}: {
  at: readonly [number, number, number]
  turn: number
  seed: number
  clock: RefObject<Clock>
}) {
  const made = useMemo(() => buildAsh(), [])
  useEffect(
    () => () => {
      made.whole.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        if (!SHARED.has(mesh.material as THREE.Material))
          (mesh.material as THREE.Material).dispose()
      })
    },
    [made],
  )
  useFrame(() => {
    // It glows and dulls on its own, as they do when nobody is drawing on them.
    made.glow.color.setRGB(1.5 + 0.7 * Math.sin(clock.current.now * 0.9 + seed * 9), 0.32, 0.07)
  })
  return (
    <group position={[at[0], at[1], at[2]]} rotation-y={turn}>
      <primitive object={made.whole} />
    </group>
  )
}

/** The corners of the picture fall away, as they do in a room with one lamp. */
export function Corners() {
  const made = useMemo(
    () => ({
      sheet: new THREE.PlaneGeometry(2, 2),
      dark: new THREE.ShaderMaterial({
        vertexShader:
          'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader:
          'varying vec2 vAt; void main() { float d = length(vAt * vec2(0.86, 0.78)); gl_FragColor = vec4(0.012, 0.008, 0.012, 0.58 * smoothstep(0.56, 1.24, d)); }',
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const thing of Object.values(made)) thing.dispose()
    },
    [made],
  )
  return (
    <mesh
      name={FLAT}
      geometry={made.sheet}
      material={made.dark}
      frustumCulled={false}
      renderOrder={9}
    />
  )
}

export const ShowingKeepsake = createContext(false)

export function Ashes({ clock }: { clock: RefObject<Clock> }) {
  // The one by the viewer's hand makes room for whatever they have of their own.
  const own = useSyncExternalStore(onKeep, keepsake, () => null)
  const showing = useContext(ShowingKeepsake)
  return ashAt().map(({ at, turn }, i) =>
    i === 0 && (showing || own !== null) ? null : (
      <Cigar key={at.join()} at={at} turn={turn} seed={i * 0.37} clock={clock} />
    ),
  )
}
