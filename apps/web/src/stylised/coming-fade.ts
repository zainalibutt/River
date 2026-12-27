import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type * as THREE from 'three'

/** Seconds it takes. */
const FADES = 0.9
/** And what the graphics card is given first, to get ready in its own time. */
const READY = 0.4
/** From somebody giving up their seat until there is nothing of them left to draw, with enough over for a slow machine. */
export const FADED = READY + FADES + 2

/** The same surface, able to be only partly there. What is nearest still hides what is behind it. */
function thinned(material: THREE.Material): THREE.Material {
  const made = material.clone()
  made.onBeforeCompile = material.onBeforeCompile
  made.customProgramCacheKey = material.customProgramCacheKey
  made.userData.whole = material.opacity
  made.opacity = 0
  made.transparent = true
  return made
}

interface Part {
  mesh: THREE.Mesh
  solid: THREE.Material
  thin: THREE.Material
}
/** Every surface of some things, with one of its own that can be thinned. */
function partsOf(things: readonly (THREE.Object3D | null)[]): Part[] {
  const mine = new Map<THREE.Material, THREE.Material>()
  const parts: Part[] = []
  for (const thing of things)
    thing?.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh || Array.isArray(mesh.material)) return
      const solid = mesh.material
      const thin = mine.get(solid) ?? thinned(solid)
      mine.set(solid, thin)
      parts.push({ mesh, solid, thin })
    })
  return parts
}

/**
 * Brings somebody into view where they sit, and takes them out of it again, for a viewer who has asked
 * for less movement. Nothing changes until the graphics card has had time to get ready for it, so that
 * it does not stop the picture.
 */
export function useFade(
  things: readonly (THREE.Object3D | null)[],
  wanted: boolean,
  leaving: boolean,
): void {
  const { gl, scene, camera } = useThree()
  const since = useRef<number | null>(null)
  const parts = useRef<Part[]>([])
  const asked = useRef(wanted)
  const first = useRef(true)
  /** How much of them there is to see, and how much there was when it last began to change. */
  const seen = useRef(wanted ? 0 : 1)
  const from = useRef(seen.current)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once as they come, and once as they go
  useEffect(() => {
    const came = first.current
    first.current = false
    if (came ? !asked.current : !wanted) return
    const mine = partsOf(things)
    for (const { mesh, thin } of mine) mesh.material = thin
    for (const thing of things) if (thing !== null) gl.compile(thing, camera, scene)
    // Partly there already, they go on from that, and at once.
    from.current = seen.current
    const partly = seen.current > 0 && seen.current < 1
    for (const { mesh, solid, thin } of mine) {
      thin.opacity = seen.current * (thin.userData.whole as number)
      mesh.visible = seen.current > 0
      if (seen.current === 1) mesh.material = solid
    }
    parts.current = mine
    since.current = partly ? 0 : -READY
    return () => {
      since.current = null
      for (const { mesh, solid } of mine) {
        mesh.material = solid
        mesh.visible = true
      }
      parts.current = []
      for (const thin of new Set(mine.map(({ thin }) => thin))) thin.dispose()
    }
  }, [leaving])
  useFrame((_, dt) => {
    if (since.current === null) return
    since.current += Math.min(dt, 0.05)
    if (since.current < 0) return
    const u = Math.min(1, since.current / FADES)
    const k = u * u * (3 - 2 * u)
    seen.current = from.current + ((leaving ? 0 : 1) - from.current) * k
    for (const { mesh, solid, thin } of parts.current) {
      thin.opacity = seen.current * (thin.userData.whole as number)
      mesh.material = u >= 1 && !leaving ? solid : thin
      mesh.visible = !leaving || u < 1
    }
    if (u >= 1) since.current = null
  })
}
