'use client'

import { Environment, Lightformer, useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { block, grain, plain, rod } from './carriage'
import { STYLISED_CAST } from './cast'
import { Character, type Clock } from './character'
import { plumb } from './drape'
import { makeCoin, perform, rigOf } from './emote-body'
import { type Doing, doingAt, roundAt } from './emotes'
import { CHAIN, layChain, SWAYS } from './fitting-extras'
import { supply } from './fitting-pictures'
import { ready } from './fitting-ready'
import { FACE, LAMP } from './light'
import type { Look as Glance, Manner, Pose, Stand } from './motion'
import { carpetTexture, countryMaterial, haloTexture, woodTexture } from './surfaces'
import { Visitor } from './visitor'
import { BUILDS, GOWNS, JACKETS, type Wardrobe } from './wardrobe'

/**
 * The dressing compartment, two doors down from the table: a carpeted step, a triple glass with bulbs
 * round it, a rail of clothes and the snow going past. It is a room of its own, lit for one person.
 */

/** What the camera has come in to look at. */
export type Focus = 'whole' | 'face' | 'chest' | 'hands'
const SHOTS: Record<Focus, { at: THREE.Vector3; aim: THREE.Vector3; fov: number }> = {
  whole: {
    at: new THREE.Vector3(0.5, 1.3, 4.35),
    aim: new THREE.Vector3(0.56, 1.05, 0),
    fov: 31.5,
  },
  hands: { at: new THREE.Vector3(0.2, 1.3, 2.3), aim: new THREE.Vector3(0.32, 1.06, 0), fov: 30 },
  chest: { at: new THREE.Vector3(0.2, 1.55, 2.35), aim: new THREE.Vector3(0.3, 1.42, 0), fov: 28 },
  face: { at: new THREE.Vector3(0.12, 1.72, 1.75), aim: new THREE.Vector3(0.2, 1.7, 0), fov: 25 },
}
/** How far from square on they are found standing, and how far round the eyes will follow the camera. */
export const FOUND = -0.5
const FOLLOWS = 0.75
const STEP = 0.1

const STANDING: readonly Stand[] = [{ up: -1e6, down: Number.POSITIVE_INFINITY }]
const AT_THE_GLASS: Manner = {
  tempo: 0.9,
  habits: [],
  habitEvery: 1e6,
  seed: 8,
  size: 0.7,
  posture: { smileL: 0.14, smileR: 0.1 },
  blinkEvery: 3.9,
  breath: 4.8,
  stance: 'easy',
}
const IN_A_GOWN: Manner = { ...AT_THE_GLASS, stance: 'gowned' }

const BACK = -1.25
const FRONT = 4.2
const SIDE = 2.15
const TALL = 2.55

/** One leaf of the glass: where it stands and which way it is turned. */
const LEAVES = [
  { x: 0, z: BACK + 0.1, turn: 0, w: 0.86 },
  { x: -0.79, z: BACK + 0.3, turn: 0.47, w: 0.72 },
  { x: 0.79, z: BACK + 0.3, turn: -0.36, w: 0.72 },
] as const
const GLASS = { from: 0.16, to: 2.12 }

function buildRoom() {
  const parts: Record<'wood' | 'trim' | 'brass' | 'dark', THREE.BufferGeometry[]> = {
    wood: [],
    trim: [],
    brass: [],
    dark: [],
  }
  const put = (
    into: keyof typeof parts,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    bevel = 0.008,
  ) => parts[into].push(block(w, h, d, x, y, z, bevel))
  // Panels along the back, but for the window; and up both sides.
  const panel = (x: number, w: number) => {
    put('trim', w, 0.72, 0.02, x, 0.5, BACK + 0.012)
    put('wood', w - 0.12, 0.6, 0.02, x, 0.5, BACK + 0.024)
    put('trim', w, 1.24, 0.02, x, 1.62, BACK + 0.012)
    put('wood', w - 0.12, 1.12, 0.02, x, 1.62, BACK + 0.024)
  }
  put('wood', SIDE * 2, 0.98, 0.05, 0, 0.49, BACK - 0.025)
  put('wood', SIDE * 2, 0.4, 0.05, 0, TALL - 0.2, BACK - 0.025)
  put('wood', 0.28, 1.2, 0.05, -SIDE + 0.14, 1.56, BACK - 0.025)
  put('wood', 3.12, 1.2, 0.05, 0.59, 1.56, BACK - 0.025)
  for (const x of [0.6, 1.2, 1.8]) panel(x, 0.54)
  put('trim', SIDE * 2, 0.12, 0.05, 0, 0.06, BACK + 0.02)
  put('trim', SIDE * 2, 0.07, 0.08, 0, TALL - 0.12, BACK + 0.03)
  put('brass', SIDE * 2, 0.012, 0.02, 0, TALL - 0.18, BACK + 0.03, 0.004)
  // The window's frame, and a sill to put things down on.
  for (const y of [0.99, 2.12]) put('trim', 0.98, 0.06, 0.08, -1.42, y, BACK + 0.01)
  for (const x of [-1.88, -0.96]) put('trim', 0.06, 1.16, 0.08, x, 1.55, BACK + 0.01)
  put('trim', 0.92, 0.035, 0.05, -1.42, 1.78, BACK + 0.01)
  put('brass', 1.02, 0.02, 0.14, -1.42, 1.03, BACK + 0.06, 0.005)
  for (const side of [-1, 1]) {
    const x = side * SIDE
    put('wood', 0.05, TALL, FRONT - BACK, x + side * 0.025, TALL / 2, (FRONT + BACK) / 2)
    put('trim', 0.05, 0.12, FRONT - BACK, x - side * 0.02, 0.06, (FRONT + BACK) / 2)
    put('trim', 0.04, 0.05, FRONT - BACK, x - side * 0.02, 0.98, (FRONT + BACK) / 2)
    for (let z = BACK + 0.45; z < FRONT; z += 0.72) {
      put('trim', 0.02, 0.72, 0.58, x - side * 0.012, 0.5, z)
      put('trim', 0.02, 1.2, 0.58, x - side * 0.012, 1.62, z)
    }
  }
  // The glass: a dark back to each leaf, a brass edge round it, and a ledge under the middle one.
  for (const { x, z, turn, w } of LEAVES) {
    const tall = GLASS.to - GLASS.from
    const y = (GLASS.to + GLASS.from) / 2
    const leaf = [
      ['dark', block(w + 0.05, tall + 0.05, 0.03, 0, y, -0.03)],
      ['brass', block(w + 0.07, 0.03, 0.05, 0, GLASS.to + 0.03, -0.01, 0.006)],
      ['brass', block(w + 0.07, 0.03, 0.05, 0, GLASS.from - 0.03, -0.01, 0.006)],
      ['brass', block(0.03, tall + 0.08, 0.05, w / 2 + 0.02, y, -0.01, 0.006)],
      ['brass', block(0.03, tall + 0.08, 0.05, -w / 2 - 0.02, y, -0.01, 0.006)],
    ] as const
    for (const [into, made] of leaf) parts[into].push(made.rotateY(turn).translate(x, 0, z))
  }
  // A rail of clothes, a shelf over it, and the feet it stands on.
  parts.brass.push(rod(0.014, 1.05, 'x', 1.6, 1.86, -0.72))
  for (const x of [1.09, 2.1]) {
    parts.brass.push(rod(0.012, 1.86, 'y', x, 0.93, -0.72))
    parts.brass.push(rod(0.012, 0.42, 'z', x, 0.03, -0.72))
  }
  put('trim', 1.1, 0.025, 0.36, 1.6, 2.06, -0.76)
  put('brass', 1.1, 0.01, 0.01, 1.6, 2.09, -0.59, 0.002)
  // The step, and its brass edge.
  parts.brass.push(plain(new THREE.TorusGeometry(0.62, 0.012, 8, 72)).rotateX(Math.PI / 2).translate(0, STEP - 0.012, 0)) // biome-ignore format: one thing
  parts.trim.push(plain(new THREE.CylinderGeometry(0.61, 0.63, STEP - 0.01, 64)).translate(0, (STEP - 0.01) / 2, 0)) // biome-ignore format: one thing
  return {
    wood: mergeGeometries(parts.wood.map(grain)) as THREE.BufferGeometry,
    trim: mergeGeometries(parts.trim.map(grain)) as THREE.BufferGeometry,
    brass: mergeGeometries(parts.brass.map(bare)) as THREE.BufferGeometry,
    dark: mergeGeometries(parts.dark.map(bare)) as THREE.BufferGeometry,
  }
}
const bare = (geometry: THREE.BufferGeometry) => {
  const made = plain(geometry)
  made.deleteAttribute('uv')
  return made
}

/** Jackets on their hangers, seen nearly edge on; two boxes for hats and somebody's gloves. */
function buildClothes() {
  const cloth: THREE.BufferGeometry[] = []
  const brass: THREE.BufferGeometry[] = []
  const colour = (geometry: THREE.BufferGeometry, hex: string) => {
    const made = plain(geometry)
    made.deleteAttribute('uv')
    const c = new THREE.Color(hex)
    const count = made.getAttribute('position').count
    const all = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) all.set([c.r, c.g, c.b], i * 3)
    made.setAttribute('color', new THREE.BufferAttribute(all, 3))
    return made
  }
  const half = new THREE.Shape()
  half.moveTo(0, 0)
  half.lineTo(0.05, 0.005)
  half.quadraticCurveTo(0.17, -0.03, 0.215, -0.09)
  half.lineTo(0.25, -0.62)
  half.lineTo(0.19, -0.63)
  half.lineTo(0.175, -0.3)
  half.lineTo(0.19, -0.8)
  half.lineTo(0, -0.82)
  const hung = [0, 2, 7, 1, 4, 6, 3, 5, 0, 1]
  hung.forEach((which, i) => {
    const x = 1.17 + i * 0.096
    const turn = 1.22 + 0.16 * Math.sin(i * 5.1)
    const { jacket, lapel } = JACKETS[which] ?? { jacket: '#16171d', lapel: '#08080b' }
    const long = 1 + 0.16 * Math.abs(Math.sin(i * 3.3))
    for (const side of [1, -1]) {
      const cut = new THREE.ExtrudeGeometry(half, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.018, bevelSegments: 1, steps: 1 }) // biome-ignore format: one thing
      cut.translate(0, 0, -0.025)
      if (side === -1) cut.rotateY(Math.PI)
      cloth.push(colour(cut.scale(1, long, 1).rotateY(turn).translate(x, 1.76, -0.72), jacket))
    }
    const facing = new THREE.BoxGeometry(0.05, 0.42, 0.012).rotateZ(0.12).translate(0.035, -0.22, 0.05) // biome-ignore format: one thing
    cloth.push(colour(facing.rotateY(turn).translate(x, 1.76, -0.72), lapel))
    brass.push(bare(new THREE.TorusGeometry(0.022, 0.004, 6, 14, Math.PI * 1.4)).rotateY(turn).translate(x, 1.86, -0.72)) // biome-ignore format: one thing
    brass.push(rod(0.004, 0.07, 'y', x, 1.805, -0.72))
  })
  const boxes = [
    [1.34, 0.15, 0.17, '#5a1624'],
    [1.34, 0.125, 0.11, '#c9a869'],
    [1.78, 0.17, 0.2, '#1c2a3f'],
  ] as const
  let top = 2.075
  boxes.forEach(([x, r, h, hex], i) => {
    if (i === 2) top = 2.075
    cloth.push(
      colour(new THREE.CylinderGeometry(r, r, h, 28).translate(x, top + h / 2, -0.76), hex),
    )
    cloth.push(colour(new THREE.CylinderGeometry(r + 0.006, r + 0.006, 0.035, 28).translate(x, top + h - 0.012, -0.76), '#d8c39a')) // biome-ignore format: one thing
    top += h
  })
  return {
    cloth: mergeGeometries(cloth) as THREE.BufferGeometry,
    brass: mergeGeometries(brass.map(bare)) as THREE.BufferGeometry,
  }
}

/** Where the bulbs are: up both sides of the two outer leaves, and over the middle one. */
const BULBS: THREE.Vector3[] = LEAVES.flatMap(({ x, z, turn, w }, i) => {
  const at = (dx: number, y: number) =>
    new THREE.Vector3(dx, y, 0.035).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(x, 0, z)) // biome-ignore format: one thing
  if (i === 0) return [-0.3, 0, 0.3].map((dx) => at(dx, GLASS.to + 0.07))
  const edge = (i === 1 ? -1 : 1) * (w / 2 + 0.02)
  return [0.72, 0.99, 1.26, 1.53, 1.8, 2.07].map((y) => at(edge, y))
})

/** The three leaves of the glass. None of them shows another, or each would draw the room again in each. */
function useGlass(visitor: RefObject<((seen: boolean) => void) | null>) {
  const glass = useMemo(
    () =>
      LEAVES.map(({ x, z, turn, w }) => {
        const leaf = new Reflector(new THREE.PlaneGeometry(w, GLASS.to - GLASS.from), {
          color: 0x767a7e,
          textureWidth: 720,
          textureHeight: 1440,
          clipBias: 0.002,
          multisample: 4,
        })
        leaf.position.set(x, (GLASS.to + GLASS.from) / 2, z)
        leaf.rotation.y = turn
        return leaf
      }),
    [],
  )
  useEffect(() => {
    for (const leaf of glass) {
      const show = leaf.onBeforeRender
      leaf.onBeforeRender = (...given) => {
        visitor.current?.(true)
        const others = glass.filter((other) => other !== leaf && other.visible)
        for (const other of others) other.visible = false
        show.apply(leaf, given)
        for (const other of others) other.visible = true
        visitor.current?.(false)
      }
    }
    return () => {
      for (const leaf of glass) {
        leaf.dispose()
        leaf.geometry.dispose()
      }
    }
  }, [glass, visitor])
  return glass
}

/**
 * Lights the room before anybody is let in. Everything in it is got ready to be drawn, both straight and in
 * the glass, while the page goes on answering; drawn cold, all of that would be one long stop.
 */
function Opening({ glass, onReady }: { glass: readonly Reflector[]; onReady: () => void }) {
  const state = useRef({ frames: 0, ready: false })
  // Somebody may leave before it is ready, and there is then nothing left to draw it with.
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  useFrame(({ gl, scene, camera }) => {
    const now = state.current
    if (now.ready) {
      gl.render(scene, camera)
      return
    }
    // The light the room is in is itself drawn in the first frame or two.
    if (++now.frames !== 3) return
    const target = glass[0]?.getRenderTarget() ?? null
    const before = gl.getRenderTarget()
    gl.setRenderTarget(target)
    gl.compile(scene, camera)
    gl.setRenderTarget(null)
    gl.compile(scene, camera)
    gl.setRenderTarget(before)
    void ready(gl).then(() => {
      if (!here.current) return
      now.ready = true
      gl.render(scene, camera)
      onReady()
    })
  }, 1)
  return null
}

/** A thing on a string: how fast it swings, how soon it stops, and how far it will go. */
const SWING = {
  chain: { pull: 62, stop: 3.4, far: 0.034 },
  ear: { pull: 130, stop: 4.2, far: 0.55 },
}

/**
 * Everything that comes after the body has been posed for a frame: what is being done in front of the
 * glass, and what hangs off somebody and is left behind when they move. Mounted after the body and with
 * it, so that it is always asked after it.
 */
function Moved({
  id,
  figure,
  clock,
  pose,
  doing,
}: {
  id: Wardrobe['build']
  figure: RefObject<THREE.Group | null>
  clock: RefObject<Clock>
  pose: RefObject<Pose | null>
  doing: RefObject<readonly Doing[]>
}) {
  const { scene } = useGLTF(STYLISED_CAST[id].asset)
  useEffect(() => supply(id, scene), [id, scene])
  const coin = useMemo(() => {
    const piece = new THREE.Mesh(
      makeCoin(),
      new THREE.MeshStandardMaterial({ color: '#f0c05a', emissive: '#7a4e10', emissiveIntensity: 0.5, metalness: 0.85, roughness: 0.3, flatShading: true }), // biome-ignore format: one thing
    )
    piece.visible = false
    piece.frustumCulled = false
    return piece
  }, [])
  useEffect(
    () => () => {
      coin.removeFromParent()
      coin.geometry.dispose()
      coin.material.dispose()
    },
    [coin],
  )
  const made = useRef<{ body: THREE.Object3D; rig: ReturnType<typeof rigOf> } | null>(null)
  const swing = useRef({
    was: null as THREE.Vector3 | null,
    speed: new THREE.Vector3(),
    chain: { at: new THREE.Vector3(), v: new THREE.Vector3() },
    ear: { at: new THREE.Vector3(), v: new THREE.Vector3() },
  })
  const room = useMemo(
    () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), push: new THREE.Vector3(), turn: new THREE.Quaternion() }), // biome-ignore format: one thing
    [],
  )
  useFrame((_, dt) => {
    const root = figure.current?.getObjectByName('root')
    const body = root?.parent
    if (root === undefined || body === null || body === undefined || pose.current === null) return
    if (made.current?.body !== body) {
      made.current = { body, rig: rigOf(body, scene) }
      root.add(coin)
    }
    const { rig } = made.current
    perform(rig, pose.current, doing.current, clock.current.now, coin)
    // A long skirt was hung before any of that.
    const [pelvis, hem] = ['pelvis', 'hem'].map((name) => body.getObjectByName(name))
    if (pelvis !== undefined && hem !== undefined)
      plumb(
        hem,
        pelvis,
        rig.root,
        ['foot_l', 'foot_r'].flatMap((name) => rig.bones.get(name) ?? []),
      )
    // The skirts of a coat are cut from the same cloth as the rest of it.
    for (const part of rig.bones.get('pelvis')?.children ?? []) {
      const mesh = part as THREE.Mesh
      const cloth = mesh.isMesh ? mesh.geometry.userData.cloth : undefined
      if (cloth !== undefined && mesh.material !== cloth) mesh.material = cloth
    }
    // What hangs is pushed by the head being taken out from over it, and by the train.
    body.updateMatrixWorld(true)
    const now = swing.current
    const head = rig.bones.get('head')
    if (head === undefined) return
    const step = Math.min(dt, 0.05)
    head.getWorldPosition(room.a).add(room.b.set(0, 0.1, 0.12).applyQuaternion(head.getWorldQuaternion(room.turn))) // biome-ignore format: one sum
    now.was ??= room.a.clone()
    if (step > 0) {
      room.b.subVectors(room.a, now.was).divideScalar(step).clampLength(0, 3)
      room.push.subVectors(room.b, now.speed).multiplyScalar(-1)
      now.speed.copy(room.b)
    }
    now.was.copy(room.a)
    const t = clock.current.now
    const rock = 0.055 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 3.7 + 1)
    for (const [what, scale] of [
      ['chain', 0.42],
      ['ear', 5.5],
    ] as const) {
      // biome-ignore format: a pair
      const { pull, stop, far } = SWING[what]
      const { at, v } = now[what]
      v.addScaledVector(room.push.setY(0), scale)
      v.x += rock * step * scale * 2.4
      // In short steps, or a slow frame would throw it.
      for (let i = 0; i < 4; i++) {
        v.addScaledVector(at, (-pull * step) / 4).multiplyScalar(Math.exp((-stop * step) / 4))
        at.addScaledVector(v, step / 4).clampLength(0, far)
      }
    }
    body.getWorldQuaternion(room.turn).invert()
    body.traverse((node) => {
      if (node.name === CHAIN) {
        const chain = node as THREE.InstancedMesh
        chain.userData.driven = true
        layChain(chain, room.push.copy(now.chain.at).applyQuaternion(room.turn))
      } else if (node.name === SWAYS) {
        // Straight down, whichever way the head is held, and then whatever it is swinging by.
        const holder = node.parent as THREE.Object3D
        holder.getWorldQuaternion(room.turn).invert()
        room.push.set(-now.ear.at.x, -1, -now.ear.at.z).applyQuaternion(room.turn).normalize()
        node.quaternion.setFromUnitVectors(DOWN, room.push)
      }
    })
  })
  return null
}
const DOWN = new THREE.Vector3(0, -1, 0)

export function FittingRoom({
  onReady,
  worn,
  focus,
  turn,
  clock,
  doing,
}: {
  /** Once it can be seen. */
  onReady: () => void
  worn: Wardrobe
  focus: Focus
  /** How far round the viewer has turned them, in radians. */
  turn: RefObject<number>
  clock: RefObject<Clock>
  /** What they have been asked to do, or have done of themselves, and when. */
  doing: RefObject<readonly Doing[]>
}) {
  const made = useMemo(() => {
    const wood = woodTexture('#5a3620', '#241008', 3)
    const trim = woodTexture('#3a211a', '#140805', 11)
    const carpet = carpetTexture()
    carpet.repeat.set(3, 3)
    return {
      room: buildRoom(),
      clothes: buildClothes(),
      wood,
      trim,
      carpet,
      country: countryMaterial(),
      halo: haloTexture(),
    }
  }, [])
  useEffect(
    () => () => {
      for (const part of [...Object.values(made.room), ...Object.values(made.clothes)])
        part.dispose()
      for (const map of [made.wood, made.trim, made.carpet, made.country, made.halo]) map.dispose()
    },
    [made],
  )
  /** Brings whoever is only in the glass into the room for as long as the glass is drawn. */
  const visitor = useRef<((seen: boolean) => void) | null>(null)
  const glass = useGlass(visitor)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const figure = useRef<THREE.Group>(null)
  const seen = useRef({ at: SHOTS.whole.at.clone(), aim: SHOTS.whole.aim.clone(), fov: 30, turn: turn.current, round: 0, back: false }) // biome-ignore format: one thing
  const eyes = useMemo<Glance>(() => ({ at: -1e6, yaw: 0, pitch: 0 }), [])
  const looks = useMemo(() => [eyes], [eyes])
  const pose = useRef<Pose | null>(null)
  const posed = useCallback((now: Pose) => {
    pose.current = now
  }, [])
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1)
    clock.current.now += step
    const time = made.country.uniforms.time
    if (time !== undefined) time.value = clock.current.now
    const now = seen.current
    const to = SHOTS[focus]
    now.at.lerp(to.at, 1 - Math.exp(-step * 3.4))
    now.aim.lerp(to.aim, 1 - Math.exp(-step * 3.4))
    now.fov += (to.fov - now.fov) * (1 - Math.exp(-step * 3.4))
    const told = doing.current.filter(({ until }) => until === undefined)
    const round = roundAt(doingAt(told, clock.current.now))
    // Left off half way round, the step is wherever it had got to, and goes home from there no faster than it came.
    if (round === 0 && now.round !== 0) {
      now.turn += Math.atan2(Math.sin(now.round), Math.cos(now.round))
      now.back = true
    }
    now.round = round
    const left = turn.current - now.turn
    const by = left * (1 - Math.exp(-step * 9))
    now.turn += now.back ? Math.max(-2.2 * step, Math.min(2.2 * step, by)) : by
    if (Math.abs(left) < 0.02) now.back = false
    camera.position.copy(now.at)
    camera.fov = now.fov
    camera.near = 0.1
    camera.far = 60
    camera.lookAt(now.aim)
    camera.updateProjectionMatrix()
    const facing = now.turn + round
    if (figure.current !== null) figure.current.rotation.y = facing
    // They keep an eye on whoever is looking, as far round as a neck goes.
    const away = Math.atan2(Math.sin(facing), Math.cos(facing))
    const far = Math.abs(away) > 1.6 ? 0 : -Math.max(-FOLLOWS, Math.min(FOLLOWS, away))
    const wanted = (far * 180) / Math.PI
    eyes.yaw += (wanted - eyes.yaw) * (1 - Math.exp(-step * 5))
    FACE.value = 0.92
    LAMP.value.set(0.55, 2.0, 1.7)
  }, -1)
  return (
    <>
      <Visitor clock={clock} shows={visitor} />
      <Opening glass={glass} onReady={onReady} />
      <color attach="background" args={['#0b0708']} />
      <Environment frames={1} resolution={128}>
        <Lightformer position={[0, 1.6, -3]} scale={[3, 3, 1]} intensity={1.6} color="#ffbf80" />
        <Lightformer position={[-4, 2, -2]} scale={[2, 3, 1]} intensity={2.2} color="#7fa6f5" />
        <Lightformer position={[3, 3, 4]} scale={[3, 2, 1]} intensity={1.1} color="#ffd2a4" />
      </Environment>
      <hemisphereLight args={['#6a5a58', '#2a1712', 0.5]} />
      <spotLight
        position={[1.5, 2.5, 3.1]}
        angle={0.5}
        penumbra={0.9}
        intensity={17}
        decay={1.6}
        color="#ffdcb8"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
        target-position={[0, 1.1, 0]}
      />
      <directionalLight position={[-3, 2.4, -2.2]} intensity={1.9} color="#86a8f2" />
      {[-1, 1].map((side) => (
        <pointLight
          key={side}
          position={[side * 1.1, 1.6, -0.55]}
          intensity={1.7}
          decay={1.6}
          color="#ffb469"
        />
      ))}
      <mesh geometry={made.room.wood} receiveShadow>
        <meshStandardMaterial map={made.wood} roughness={0.4} />
      </mesh>
      <mesh geometry={made.room.trim} receiveShadow castShadow>
        <meshStandardMaterial map={made.trim} roughness={0.32} />
      </mesh>
      <mesh geometry={made.room.brass}>
        <meshStandardMaterial color="#b9863f" metalness={1} roughness={0.26} />
      </mesh>
      <mesh geometry={made.room.dark}>
        <meshStandardMaterial color="#1a1210" roughness={0.6} />
      </mesh>
      <mesh geometry={made.clothes.cloth} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.82} side={THREE.DoubleSide} flatShading />
      </mesh>
      <mesh geometry={made.clothes.brass}>
        <meshStandardMaterial color="#c9964a" metalness={1} roughness={0.3} />
      </mesh>
      {/* The floor, the ceiling and the wall behind the camera, which only the glass sees. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, (FRONT + BACK) / 2]} receiveShadow>
        <planeGeometry args={[SIDE * 2, FRONT - BACK]} />
        <meshStandardMaterial map={made.carpet} color="#a08a90" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, STEP + 0.001, 0]} receiveShadow>
        <circleGeometry args={[0.606, 64]} />
        <meshStandardMaterial color="#4a1420" roughness={0.95} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, TALL, (FRONT + BACK) / 2]}>
        <planeGeometry args={[SIDE * 2, FRONT - BACK]} />
        <meshStandardMaterial
          color="#a8774f"
          emissive="#3a2010"
          emissiveIntensity={0.5}
          roughness={0.8}
        />
      </mesh>
      <mesh rotation-y={Math.PI} position={[0, TALL / 2, FRONT]}>
        <planeGeometry args={[SIDE * 2, TALL]} />
        <meshStandardMaterial map={made.wood} color="#e0c4ac" roughness={0.6} />
      </mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((x) => (
        <mesh key={x} rotation-y={Math.PI} position={[x, 1.55, FRONT - 0.01]}>
          <planeGeometry args={[0.72, 1.3]} />
          <meshStandardMaterial map={made.trim} color="#b09a8c" roughness={0.4} />
        </mesh>
      ))}
      {[-1, 1].map((x) => (
        <mesh key={x} rotation-y={Math.PI} position={[x, 1.75, FRONT - 0.03]}>
          <planeGeometry args={[0.9, 0.9]} />
          <meshBasicMaterial
            map={made.halo}
            color="#ffa050"
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
      <mesh position={[-1.42, 1.56, BACK - 0.04]} material={made.country}>
        <planeGeometry args={[0.94, 1.2]} />
      </mesh>
      {/* The pane between: night on the far side of it, and lamplight on this one. */}
      <mesh position={[-1.42, 1.56, BACK - 0.02]}>
        <planeGeometry args={[0.94, 1.2]} />
        <meshBasicMaterial color="#0a0d18" transparent opacity={0.52} />
      </mesh>
      {BULBS.map((at) => (
        <mesh key={at.toArray().join()} position={at}>
          <sphereGeometry args={[0.026, 14, 10]} />
          <meshBasicMaterial color={[2.6, 1.75, 0.95]} />
        </mesh>
      ))}
      {BULBS.map((at) => (
        <sprite key={at.toArray().join()} position={[at.x, at.y, at.z + 0.03]} scale={0.34}>
          <spriteMaterial
            map={made.halo}
            color="#ff9c46"
            opacity={0.42}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      ))}
      {glass.map((leaf) => (
        <primitive key={leaf.uuid} object={leaf} />
      ))}
      <group ref={figure}>
        <Character
          key={worn.build}
          id={worn.build}
          position={[0, STEP, 0]}
          facing={0}
          clock={clock}
          beats={NOTHING}
          looks={looks}
          stands={STANDING}
          manner={GOWNS.includes(worn.outfit) ? IN_A_GOWN : AT_THE_GLASS}
          worn={worn}
          upright
          onPose={posed}
        />
        <Moved
          key={`${worn.build} moved`}
          id={worn.build}
          figure={figure}
          clock={clock}
          pose={pose}
          doing={doing}
        />
      </group>
    </>
  )
}
const NOTHING: readonly never[] = []
for (const build of BUILDS) useGLTF.preload(STYLISED_CAST[build].asset)
