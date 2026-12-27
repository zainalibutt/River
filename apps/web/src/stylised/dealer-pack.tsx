'use client'

/** The conductor's pack as fifty-two cards, the stand it lives on, and his gloves closed on it. */

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Clock } from './character'
import { type Grip, JOINTS, jointsOf, type Side } from './dealer-hands'
import {
  EACH,
  HALF,
  handsAt,
  PACK,
  packAt,
  RESTS_AT,
  ROWS,
  STAND,
  type Stint,
  stirring,
  THICK,
} from './dealer-work'
import { stintsOf } from './dealing'
import type { TableState } from './live'
import { FELT } from './rig'
import { DEALER } from './stage'

/** What he has been asked to do, worked out again only when something new is. */
const useStints = (state: TableState): readonly Stint[] =>
  useMemo(() => stintsOf([...state.past, ...state.hand]), [state.past, state.hand])

/** Points a card has: two faces of two rows each, two long edges and two short ones. */
const FACES = ROWS * 4
const EDGES = ROWS * 4
const POINTS = FACES + EDGES + 8

/** Every card of the pack in one mesh: backs, then undersides, then edges. */
function packGeometry(): THREE.BufferGeometry {
  const uv = new Float32Array(PACK * POINTS * 2)
  const shade = new Float32Array(PACK * POINTS * 3).fill(1)
  const [backs, unders, edges]: [number[], number[], number[]] = [[], [], []]
  for (let i = 0; i < PACK; i++) {
    const base = i * POINTS
    for (let row = 0; row < ROWS; row++) {
      const v = row / (ROWS - 1)
      for (const [k, u] of [0, 1, 0, 1].entries()) uv.set([u, 1 - v], (base + row * 4 + k) * 2)
      if (row === ROWS - 1) continue
      const [a, b] = [base + row * 4, base + row * 4 + 4]
      backs.push(a, b, a + 1, a + 1, b, b + 1)
      unders.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2)
      const [c, d] = [base + FACES + row * 4, base + FACES + row * 4 + 4]
      edges.push(c, d, c + 1, c + 1, d, d + 1, c + 2, c + 3, d + 2, c + 3, d + 3, d + 2)
    }
    const e = base + FACES + EDGES
    edges.push(e, e + 1, e + 2, e + 1, e + 3, e + 2, e + 4, e + 6, e + 5, e + 5, e + 6, e + 7)
    // No two edges take the light quite alike, which is what shows that it is a pack and not a block.
    const tone = 0.72 + 0.28 * Math.abs(Math.sin(i * 2.4 + 0.6))
    shade.fill(tone, (base + FACES) * 3, (base + POINTS) * 3)
  }
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'normal'])
    geometry.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(PACK * POINTS * 3), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    )
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3))
  geometry.setIndex([...backs, ...unders, ...edges])
  geometry.addGroup(0, backs.length, 0)
  geometry.addGroup(backs.length, unders.length, 1)
  geometry.addGroup(backs.length + unders.length, edges.length, 2)
  return geometry
}

/** Puts every point of the pack where its card is. */
function lay(geometry: THREE.BufferGeometry, cards: Float32Array, count: number): void {
  const at = geometry.getAttribute('position') as THREE.BufferAttribute
  const out = geometry.getAttribute('normal') as THREE.BufferAttribute
  const c = (i: number) => cards[i] ?? 0
  for (let i = 0; i < PACK; i++) {
    const base = i * POINTS
    if (i >= count) {
      for (let k = 0; k < POINTS; k++) at.setXYZ(base + k, 0, FELT, 0)
      continue
    }
    const from = i * EACH
    let [sx, sy, sz] = [c(from + ROWS * 3), c(from + ROWS * 3 + 1), c(from + ROWS * 3 + 2)]
    const long = Math.hypot(sx, sy, sz) || 1
    sx /= long
    sy /= long
    sz /= long
    for (let row = 0; row < ROWS; row++) {
      const p = from + row * 3
      const [a, b] = [from + Math.max(0, row - 1) * 3, from + Math.min(ROWS - 1, row + 1) * 3]
      let [tx, ty, tz] = [c(b) - c(a), c(b + 1) - c(a + 1), c(b + 2) - c(a + 2)]
      const step = Math.hypot(tx, ty, tz) || 1
      tx /= step
      ty /= step
      tz /= step
      let [nx, ny, nz] = [ty * sz - tz * sy, tz * sx - tx * sz, tx * sy - ty * sx]
      if (row === 0 && ny < 0) {
        // Its back is always the side that is up, whichever end it is counted from.
        sx = -sx
        sy = -sy
        sz = -sz
        nx = -nx
        ny = -ny
        nz = -nz
      }
      const [x, y, z] = [c(p), c(p + 1), c(p + 2)]
      const put = (k: number, side: number, up: number, n: readonly [number, number, number]) => {
        const [w, h] = [side * HALF.w, up * THICK * 0.92]
        at.setXYZ(base + k, x + sx * w + nx * h, y + sy * w + ny * h, z + sz * w + nz * h)
        out.setXYZ(base + k, ...n)
      }
      put(row * 4, -1, 1, [nx, ny, nz])
      put(row * 4 + 1, 1, 1, [nx, ny, nz])
      put(row * 4 + 2, -1, 0, [-nx, -ny, -nz])
      put(row * 4 + 3, 1, 0, [-nx, -ny, -nz])
      const e = FACES + row * 4
      put(e, 1, 1, [sx, sy, sz])
      put(e + 1, 1, 0, [sx, sy, sz])
      put(e + 2, -1, 1, [-sx, -sy, -sz])
      put(e + 3, -1, 0, [-sx, -sy, -sz])
      if (row === 0 || row === ROWS - 1) {
        const m = row === 0 ? -1 : 1
        const f = FACES + EDGES + (row === 0 ? 0 : 4)
        put(f, -1, 1, [tx * m, ty * m, tz * m])
        put(f + 1, 1, 1, [tx * m, ty * m, tz * m])
        put(f + 2, -1, 0, [tx * m, ty * m, tz * m])
        put(f + 3, 1, 0, [tx * m, ty * m, tz * m])
      }
    }
  }
  at.needsUpdate = true
  out.needsUpdate = true
}

export function Pack({
  state,
  clock,
  back,
  blank,
}: {
  state: TableState
  clock: RefObject<Clock>
  back: THREE.Material
  blank: THREE.Material
}) {
  const stints = useStints(state)
  const group = useRef<THREE.Group>(null)
  const cards = useMemo(() => new Float32Array(PACK * EACH), [])
  const geometry = useMemo(packGeometry, [])
  const edge = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#e9dfcd', roughness: 0.75, vertexColors: true }),
    [],
  )
  useEffect(
    () => () => {
      geometry.dispose()
      edge.dispose()
    },
    [geometry, edge],
  )
  /** What it was laid out for last: once it lies still it is left alone. */
  const laid = useRef<{ stints: readonly Stint[]; now: number } | null>(null)
  useFrame(() => {
    group.current?.position.set(DEALER.x, 0, DEALER.z)
    const now = clock.current.now
    const last = laid.current
    if (last !== null && last.stints === stints) {
      if (last.now === now) return
      const between = stints.some(
        ({ at }) => at > Math.min(last.now, now) && at <= Math.max(last.now, now),
      )
      if (!between && !stirring(stints, now) && !stirring(stints, last.now)) return
    }
    laid.current = { stints, now }
    lay(geometry, cards, packAt(stints, now, cards))
  })
  return (
    <group ref={group}>
      <mesh
        geometry={geometry}
        material={[back, blank, edge]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <group
        position={[RESTS_AT.p[0], FELT, RESTS_AT.p[2]]}
        quaternion={RESTS_AT.q as [number, number, number, number]}
      >
        <mesh position={[0, STAND.h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[STAND.w * 2, STAND.h, STAND.l * 2]} />
          <meshStandardMaterial color="#241012" roughness={0.28} metalness={0.05} />
        </mesh>
        <mesh position={[0, 0.0012, 0]} receiveShadow>
          <boxGeometry args={[STAND.w * 2 + 0.003, 0.0024, STAND.l * 2 + 0.003]} />
          <meshStandardMaterial color="#b98d4a" roughness={0.35} metalness={0.8} />
        </mesh>
      </group>
    </group>
  )
}

/** His finger joints, in the order a grip gives them. */
const NAMES = ['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap((finger) =>
  [1, 2, 3].map((joint) => `${finger}${joint}`),
)

/**
 * Closes his fingers on what he is holding. A pose can only make a fist or a pinch, so while he has work
 * to do every joint is turned by the hold he has, and given back to the pose as he lets go.
 */
export function Gloves({ state, clock }: { state: TableState; clock: RefObject<Clock> }) {
  const scene = useThree((three) => three.scene)
  const [body, setBody] = useState<THREE.Object3D | null>(null)
  useFrame(() => {
    if (body !== null && body.parent !== null) return
    const found = scene.getObjectByName('albin_body')
    if (found !== undefined && found !== body) setBody(found)
  })
  // Put in place only after he has been, so that it always runs after his own frame does.
  return body === null ? null : (
    <Closed key={body.uuid} body={body as THREE.SkinnedMesh} state={state} clock={clock} />
  )
}
function Closed({
  body,
  state,
  clock,
}: {
  body: THREE.SkinnedMesh
  state: TableState
  clock: RefObject<Clock>
}) {
  const stints = useStints(state)
  const joints = useMemo(() => {
    const bones = body.skeleton.bones
    const of = (side: Side) =>
      NAMES.map((name) => bones.find((bone) => bone.name === `${name}_${side}`))
    return { l: of('l'), r: of('r') }
  }, [body])
  const to = useMemo(() => new THREE.Quaternion(), [])
  useFrame(() => {
    const now = clock.current.now
    if (!stirring(stints, now)) return
    const hands = handsAt(stints, now)
    for (const side of ['l', 'r'] as const) {
      const values = hands[side]
      const w = values[6 + JOINTS] ?? 0
      if (w <= 0.001) continue
      const grip: Grip = values.slice(6, 6 + JOINTS)
      for (const [i, q] of jointsOf(side, grip).entries())
        joints[side][i]?.quaternion.slerp(to.set(...q), w)
    }
  })
  return null
}
