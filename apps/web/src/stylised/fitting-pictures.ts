/**
 * Pictures of what is in the trunk.
 *
 * Nothing in it is drawn by hand: a jacket on the rail is the jacket itself, in the cloth that has been
 * chosen, on a hanger; hair is on a wooden block, and a pin is the pin. They are taken one at a time,
 * between frames, by a small camera of their own, and kept until the room is left.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { drape, HEM } from './drape'
import { joints, ours } from './fitting-cloth'
import { CHAIN, layChain } from './fitting-extras'
import { ready } from './fitting-ready'
import { FACE, FACE_LIGHT, LAMP, PRINTED } from './light'
import { type Build, dress, inFile, type Wardrobe } from './wardrobe'

/** What there is a picture of, and what about the look it depends on. */
export type Thing = 'outfit' | 'cut' | 'hat' | 'eyes' | 'beard' | 'pin' | 'pocket' | 'ears' | 'gloves' // biome-ignore format: a list
/** Or somebody in the whole of a look. */
export type Shown = Thing | 'look'
interface Order {
  key: string
  kind: Shown
  worn: Wardrobe
  /** It is the one being worn, and is wanted before the rest. */
  first: boolean
  /** Not before this: a colour that is being turned past is not worth taking everything again for. */
  after: number
}

/** Nothing on but what is being photographed. */
const BARE = {
  cut: 'none',
  outfit: 'dinner',
  eyes: 'none',
  beard: 'none',
  pin: 'none',
  pocket: 'none',
  ears: 'none',
  hat: 'none',
  gloves: 'none',
  weave: 'plain',
  wrap: 'close',
} as const satisfies Partial<Wardrobe>

/** What each is seen from, how much room is left round it, how big it is taken, and how much of the body it fills. */
const TAKEN: Record<Shown, { from: readonly [number, number, number]; size: readonly [number, number]; room: number; frame?: readonly [number, number, number, number] }> = {
  outfit: { from: [-0.42, 0.1, 1], size: [300, 450], room: 1, frame: [-0.33, 0.33, 0.21, 1.2] },
  cut: { from: [-0.5, 0.12, 1], size: [300, 330], room: 1, frame: [-0.23, 0.23, 0.985, 1.49] },
  hat: { from: [-0.5, 0.12, 1], size: [300, 330], room: 1, frame: [-0.23, 0.23, 0.985, 1.49] },
  eyes: { from: [-0.42, 0.08, 1], size: [300, 330], room: 1, frame: [-0.19, 0.19, 0.99, 1.41] },
  beard: { from: [-0.42, 0.08, 1], size: [300, 330], room: 1, frame: [-0.19, 0.19, 0.99, 1.41] },
  pin: { from: [0.32, 0.1, 1], size: [180, 180], room: 1.25 },
  pocket: { from: [0.3, 0.1, 1], size: [180, 180], room: 1.35 },
  ears: { from: [0.5, 0.05, 1], size: [180, 180], room: 1.2 },
  gloves: { from: [0.75, 0.05, 1], size: [220, 180], room: 1.08 },
  look: { from: [-0.3, 0.06, 1], size: [240, 330], room: 1, frame: [-0.27, 0.27, 0.8, 1.53] },
} // biome-ignore format: a row a kind

/** What is seen on a milliner's block. */
const ON_HEADS: readonly Shown[] = ['cut', 'hat', 'eyes', 'beard']

const pictures = new Map<string, string>()
const orders: Order[] = []
const listeners = new Set<() => void>()
const scenes = new Map<Build, THREE.Object3D>()

/** Everything about a look that a picture would show. The rest of it can change without another being taken. */
function keyOf(kind: Shown, thing: string, worn: Wardrobe): string {
  const { build, jacket, accent, hair, weave, print } = worn
  if (kind === 'look') return [build, kind, thing, Object.values(worn).join()].join('/')
  const about: Record<Thing, readonly unknown[]> = {
    outfit: [jacket, weave, accent],
    cut: thing === 'turban' || thing === 'scarf' ? [accent, print] : [hair],
    hat: [jacket, accent],
    eyes: [],
    beard: [hair],
    pin: [accent],
    pocket: [accent],
    ears: [accent],
    gloves: thing === 'silk' ? [accent] : [],
  }
  return [build, kind, thing, ...about[kind]].join('/')
}

interface Studio {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  forms: Map<Build, { body: THREE.Object3D; mesh: THREE.SkinnedMesh; hip: THREE.Vector3 }>
  props: { block: THREE.Object3D; hanger: THREE.Object3D }
  done: () => void
}
let studio: Studio | null = null
let next = 0

/** The cast's own surface over again, which is not lent out. */
function surface(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 1,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceLight = FACE
    shader.uniforms.faceLamp = LAMP
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 finish;\nvarying vec2 vFinish;') // biome-ignore format: one thing
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFinish;\nuniform float faceLight;\nuniform vec3 faceLamp;') // biome-ignore format: one thing
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FACE_LIGHT}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
  }
  material.customProgramCacheKey = () => 'river-pictured'
  return material
}

function open(): Studio {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }) // biome-ignore format: one thing
  renderer.toneMapping = PRINTED.toneMapping
  renderer.toneMappingExposure = 0.92
  const scene = new THREE.Scene()
  const light = new THREE.PMREMGenerator(renderer)
  const around = new RoomEnvironment()
  scene.environment = light.fromScene(around, 0.04).texture
  scene.environmentIntensity = 0.32
  light.dispose()
  const key = new THREE.DirectionalLight('#ffe0bd', 2.1)
  key.position.set(-1.4, 2.6, 2.4)
  const edge = new THREE.DirectionalLight('#8fb0ff', 1.0)
  edge.position.set(2.2, 1.6, -1.8)
  const warm = new THREE.DirectionalLight('#ffb066', 1.2)
  warm.position.set(-2.4, 1.0, -1.2)
  scene.add(key, edge, warm, new THREE.HemisphereLight('#8a7570', '#2c1814', 0.6))
  const wood = new THREE.MeshStandardMaterial({ color: '#8d5f38', roughness: 0.55 })
  const brass = new THREE.MeshStandardMaterial({ color: '#c99746', roughness: 0.28, metalness: 1 })
  // A milliner's block: an egg on a turned stand.
  const block = new THREE.Group()
  const egg = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).scale(0.084, 0.112, 0.1).translate(0, 1.285, 0.022), wood) // biome-ignore format: one thing
  const stand = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0.0, 1.19], [0.05, 1.19], [0.043, 1.15], [0.045, 1.12], [0.03, 1.09], [0.03, 1.05], [0.062, 1.028], [0.075, 1.012], [0.075, 1.0], [0, 1.0]] // biome-ignore format: an outline
        .map(([r = 0, y = 0]) => new THREE.Vector2(r, y))
        .reverse(),
      24,
    ).translate(0, 0, 0.015),
    wood,
  )
  block.add(egg, stand)
  const hanger = new THREE.Group()
  const bar = new THREE.CatmullRomCurve3([[-0.15, 1.005], [-0.08, 1.05], [0, 1.075], [0.08, 1.05], [0.15, 1.005]].map(([x = 0, y = 0]) => new THREE.Vector3(x, y, -0.012))) // biome-ignore format: a curve
  const hook = new THREE.CatmullRomCurve3([[0, 1.07], [0, 1.14], [0.003, 1.155], [0.014, 1.166], [0.014, 1.181], [0, 1.19], [-0.013, 1.182]].map(([x = 0, y = 0]) => new THREE.Vector3(x, y, -0.012))) // biome-ignore format: a curve
  hanger.add(
    new THREE.Mesh(new THREE.TubeGeometry(bar, 20, 0.0085, 8), wood),
    new THREE.Mesh(new THREE.TubeGeometry(hook, 24, 0.0028, 7), brass),
  )
  scene.add(block, hanger)
  return {
    renderer,
    scene,
    camera: new THREE.PerspectiveCamera(16, 1, 0.1, 20),
    forms: new Map(),
    props: { block, hanger },
    done: () => {
      around.dispose()
      scene.environment?.dispose()
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (mesh.isMesh) mesh.geometry.dispose()
        if ((node as THREE.SkinnedMesh).isSkinnedMesh)
          (node as THREE.SkinnedMesh).skeleton.dispose()
      })
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

const [to, turn] = [new THREE.Vector3(), new THREE.Quaternion()]
/** A body with its arms let down, to hang things on. It is never seen itself. */
function form(at: Studio, build: Build) {
  const had = at.forms.get(build)
  if (had !== undefined) return had
  const from = scenes.get(build)
  if (from === undefined) return null
  const body = clone(from)
  let found: THREE.SkinnedMesh | null = null
  const cloth = surface()
  const lens = new THREE.MeshPhysicalMaterial({ color: '#dfeef0', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }) // biome-ignore format: one thing
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    mesh.geometry = mesh.geometry.clone()
    mesh.frustumCulled = false
    const clear = (mesh.material as THREE.Material).name === 'glass'
    mesh.material = clear ? lens : cloth
    if (!clear) mesh.geometry.setAttribute('finish', mesh.geometry.getAttribute('uv'))
    if (mesh.name.endsWith('_body')) found = mesh
  })
  if (found === null) return null
  const mesh: THREE.SkinnedMesh = found
  for (const [side, way] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    // biome-ignore format: a pair
    const [upper, fore, hand] = ['upperarm', 'forearm', 'hand'].map((name) => body.getObjectByName(`${name}_${side}`)) // biome-ignore format: one thing
    if (upper === undefined || fore === undefined || hand === undefined) continue
    upper.quaternion.setFromUnitVectors(fore.position.clone().normalize(), to.set(way * 0.2, -1, 0.02).normalize()) // biome-ignore format: one thing
    turn.copy(upper.quaternion).invert()
    fore.quaternion.setFromUnitVectors(hand.position.clone().normalize(), to.set(way * 0.02, -1, 0.17).normalize().applyQuaternion(turn)) // biome-ignore format: one thing
  }
  body.visible = false
  at.scene.add(body)
  const made = { body, mesh, hip: joints(mesh)('pelvis') }
  at.forms.set(build, made)
  return made
}

const [point, right, up, look] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] // biome-ignore format: four of them
const STILL = new THREE.Vector3()

/** Takes one. */
async function take(at: Studio, { key, kind, worn }: Order): Promise<void> {
  const made = form(at, worn.build)
  if (made === null) return
  const { body, hip } = made
  for (const other of at.forms.values()) other.body.visible = other === made
  const whole = kind === 'look'
  const garment = kind === 'outfit' || whole
  dress(body, worn, garment ? hip.y + HEM : Number.NEGATIVE_INFINITY)
  let named: Record<string, number> = {}
  body.traverse((node) => {
    if (node.userData.pieces !== undefined) named = node.userData.pieces
  })
  const thing = whole ? '' : inFile(body, worn)[kind]
  const wanted = new Set(
    (kind === 'gloves'
      ? ['hands']
      : kind === 'pocket' || kind === 'pin'
        ? [`pin:${thing}`]
        : kind === 'hat'
          ? []
          : [`${kind}:${thing === 'tinted' ? 'round' : thing}`]
    ).flatMap((tag) => (named[tag] === undefined ? [] : [named[tag]])),
  )
  const points: THREE.Vector3[] = []
  if (garment) {
    const hung = drape(body, hip, worn)
    if (hung !== null) {
      const skirt = ours(new THREE.Mesh(hung, hung.userData.cloth ?? made.mesh.material))
      body.getObjectByName('pelvis')?.add(skirt)
    }
  }
  body.updateMatrixWorld(true)
  body.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (node.name.endsWith('_eyes')) node.visible = whole
    if (whole || !mesh.isMesh || !node.visible) return
    const part = mesh.geometry.getAttribute('uv1')
    const place = mesh.geometry.getAttribute('position')
    const keep = (v: number) => {
      if (part === undefined) return true
      // The clothes and not the person: no throat in a collar, and no hands but in gloves.
      return wanted.has(part.getY(v)) && (kind === 'gloves' || part.getX(v) !== 4)
    }
    const index = mesh.geometry.index
    const count = index?.count ?? place.count
    const kept: number[] = []
    for (let i = 0; i < count; i += 3) {
      const corners = [0, 1, 2].map((k) => index?.getX(i + k) ?? i + k)
      if (!corners.every(keep)) continue
      if (kind === 'gloves' && corners.some((v) => place.getX(v) < 0)) continue
      kept.push(...corners)
    }
    if (part !== undefined) mesh.geometry.setIndex(kept)
    if (TAKEN[kind].frame !== undefined || node.name === CHAIN) return
    for (const v of kept) {
      // Where it hangs now, and not where it was made.
      mesh.getVertexPosition(v, point).applyMatrix4(mesh.matrixWorld)
      // One of a pair is enough to see what the pair is like.
      if (kind === 'ears' && point.x < 0) continue
      points.push(point.clone())
    }
  })
  body.traverse((node) => {
    // By itself, a monocle's chain lies in a loop beside it.
    if (node.name !== CHAIN) return
    const [from, end] = node.userData.ends
    end.bone = from.bone
    end.at.copy(from.at).add(point.set(0.034, -0.012, 0.004))
    node.userData.long = 0.16
    layChain(node as THREE.InstancedMesh, STILL)
    for (const [x, y] of [[0.105, 1.24], [0.075, 1.155]] as const) points.push(new THREE.Vector3(x, y, 0.147)) // biome-ignore format: a pair
  })
  at.props.block.visible = ON_HEADS.includes(kind)
  // For a beard the block is one with a chin: as high as the other, and longer.
  const egg = at.props.block.children[0]
  const long = kind === 'beard' ? 1.3 : 1
  egg?.scale.setY(long)
  egg?.position.setY(1.397 * (1 - long))
  at.props.hanger.visible = kind === 'outfit'

  const { from, size, room, frame } = TAKEN[kind]
  const { camera, renderer, scene } = at
  look.fromArray(from).normalize()
  right.crossVectors(THREE.Object3D.DEFAULT_UP, look).normalize()
  up.crossVectors(look, right)
  let [left, over, low, high] = [1e3, -1e3, 1e3, -1e3]
  if (frame !== undefined) [left, over, low, high] = frame
  for (const p of points) {
    left = Math.min(left, p.dot(right))
    over = Math.max(over, p.dot(right))
    low = Math.min(low, p.dot(up))
    high = Math.max(high, p.dot(up))
  }
  if (frame === undefined && points.length === 0) [left, over, low, high] = [-0.1, 0.1, 1.1, 1.3]
  const aspect = size[0] / size[1]
  const tall = Math.max(high - low, (over - left) / aspect) * room
  const deep = points.reduce((sum, p) => sum + p.dot(look), 0) / Math.max(1, points.length)
  point.copy(right).multiplyScalar((left + over) / 2).addScaledVector(up, (low + high) / 2).addScaledVector(look, deep) // biome-ignore format: one sum
  camera.aspect = aspect
  const back = tall / 2 / Math.tan((camera.fov * Math.PI) / 360)
  camera.near = Math.max(0.01, back - 1)
  camera.far = back + 2
  camera.position.copy(point).addScaledVector(look, back)
  camera.lookAt(point)
  camera.updateProjectionMatrix()
  // Anything it has not drawn before is got ready while the room goes on being drawn.
  renderer.compile(scene, camera)
  await ready(renderer)
  if (studio !== at) return
  renderer.setSize(size[0], size[1], false)
  LAMP.value.set(-0.5, 1.7, 1.4)
  renderer.render(scene, camera)
  renderer.domElement.toBlob((blob) => {
    if (blob === null || studio !== at) return
    pictures.set(key, URL.createObjectURL(blob))
    for (const listener of listeners) listener()
  })
}

/** One between each pair of frames, the last asked for first: that is the drawer that is open. */
async function work(): Promise<void> {
  const now = performance.now()
  // Those for a body that is not here yet, or a colour that has not settled, are left for later.
  const ready = orders.filter(({ worn, after }) => scenes.has(worn.build) && after <= now)
  const order = ready.findLast(({ first }) => first) ?? ready.at(-1)
  if (order !== undefined) {
    orders.splice(orders.indexOf(order), 1)
    studio ??= open()
    await take(studio, order).catch((error) => console.error('a picture was not taken', error))
  }
  next = orders.some(({ worn }) => scenes.has(worn.build)) ? requestAnimationFrame(work) : 0
}
const start = () => {
  if (next === 0 && orders.length > 0) next = requestAnimationFrame(work)
}

/** The bodies, once they have been fetched for the room. */
export function supply(build: Build, scene: THREE.Object3D): void {
  scenes.set(build, scene)
  start()
}

/** Puts it all away. */
export function strike(): void {
  // With nothing left to take it stops of itself, whatever it is in the middle of.
  orders.length = 0
  studio?.done()
  studio = null
  for (const url of pictures.values()) URL.revokeObjectURL(url)
  pictures.clear()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The picture of one thing as it would be on this look; until it has been taken, the last there was of it. */
export function usePicture(kind: Shown, thing: string, worn: Wardrobe): string | undefined {
  const key = keyOf(kind, thing, worn)
  const now = useSyncExternalStore(subscribe, () => pictures.get(key), () => undefined) // biome-ignore format: one thing
  const last = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (now !== undefined) last.current = now
  }, [now])
  useEffect(() => {
    if (pictures.has(key) || orders.some((order) => order.key === key)) return
    // What was asked for of the same thing and not yet taken is not wanted any more.
    const [build, what, which] = key.split('/')
    const stale = orders.findIndex((order) => order.key.startsWith(`${build}/${what}/${which}/`))
    if (stale >= 0) orders.splice(stale, 1)
    orders.push({
      key,
      kind,
      first: kind !== 'look' && worn[kind] === thing,
      after: performance.now() + (last.current === undefined ? 0 : 280),
      worn:
        kind === 'look'
          ? worn
          : ({
              ...worn,
              ...BARE,
              ...(kind === 'outfit' ? { weave: worn.weave } : {}),
              [kind]: thing,
            } as Wardrobe),
    })
    start()
  }, [key, kind, thing, worn])
  return now ?? last.current
}
