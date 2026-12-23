/**
 * Cloth with something woven or printed in it.
 *
 * The bodies are painted by the vertex and have nowhere to put a pattern, so a patterned cloth is cut
 * out of the one that wears it and drawn as a garment of its own on the same bones, laid out the way a
 * tailor would lay it: up the back and round the body, and along each sleeve and leg.
 */

import * as THREE from 'three'
import { FACE, FACE_LIGHT, LAMP } from './light'
import type { Wardrobe } from './wardrobe'

export type Weave = Wardrobe['weave']
export type Print = Wardrobe['print']

/** How much cloth one repeat of each covers, in metres. */
const REPEAT: Record<Weave | Print, number> = {
  plain: 0.02,
  pinstripe: 0.044,
  windowpane: 0.05,
  houndstooth: 0.05,
  velvet: 0.05,
  brocade: 0.092,
  edged: 0.05,
  spots: 0.044,
  leaves: 0.075,
}
const TILE = 128

const mixed = (a: string, b: string, k: number) =>
  `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`
const luminance = (hex: string) => {
  const { r, g, b } = new THREE.Color(hex).convertLinearToSRGB()
  return 0.21 * r + 0.72 * g + 0.07 * b
}
/** A thread that will show on it: paler on a dark cloth, darker on a pale one. */
const thread = (hex: string, k: number) =>
  luminance(hex) < 0.45 ? mixed(hex, '#efe2c8', k) : mixed(hex, '#1c1410', k)

const tiles = new Map<string, HTMLCanvasElement>()
/** One repeat of a cloth, which joins up with itself on every side. */
export function tile(what: Weave | Print, hex: string): HTMLCanvasElement {
  const key = `${what}${hex}`
  const had = tiles.get(key)
  if (had !== undefined) return had
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TILE
  const g = canvas.getContext('2d')
  tiles.set(key, canvas)
  if (g === null) return canvas
  const S = TILE
  g.fillStyle = hex
  g.fillRect(0, 0, S, S)
  /** Drawn again past each edge it goes over, so that the repeat has no seam. */
  const all = (draw: (x: number, y: number) => void, x: number, y: number) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) draw(x + dx, y + dy)
  }
  switch (what) {
    case 'plain':
    case 'edged':
      g.strokeStyle = thread(hex, 0.03)
      for (let i = -S; i < S * 2; i += 8) {
        g.beginPath()
        g.moveTo(i, 0)
        g.lineTo(i + S, S)
        g.stroke()
      }
      break
    case 'pinstripe':
      // Two to a repeat, each of them stitches and not a line.
      g.fillStyle = thread(hex, 0.42)
      for (const x of [S * 0.25, S * 0.75])
        for (let y = 0; y < S; y += 8) g.fillRect(x - 3.5, y, 7, 6.4)
      break
    case 'windowpane':
      g.fillStyle = thread(hex, 0.3)
      g.fillRect(S / 2 - 3, 0, 6, S)
      g.fillRect(0, S / 2 - 3, S, 6)
      g.fillStyle = thread(hex, 0.1)
      g.fillRect(S / 2 - 12, 0, 3, S)
      g.fillRect(0, S / 2 - 12, S, 3)
      break
    case 'houndstooth': {
      // As it is woven, and not as it is drawn: four threads of each colour both ways, in a two-and-two twill.
      const [pale, q] = [thread(hex, 0.36), S / 16]
      for (let x = 0; x < 16; x++)
        for (let y = 0; y < 16; y++) {
          const over = (x + y) % 4 < 2
          g.fillStyle = (over ? x : y) % 8 < 4 ? pale : hex
          g.fillRect(x * q, y * q, q, q)
        }
      break
    }
    case 'velvet':
      break
    case 'brocade': {
      // A pomegranate in its leaves, and half a repeat over, another.
      const bloom = (x: number, y: number) => {
        const petal = (turn: number, long: number, wide: number) => {
          g.save()
          g.translate(x, y)
          g.rotate(turn)
          g.beginPath()
          g.moveTo(0, 2)
          g.quadraticCurveTo(wide, -long * 0.45, 0, -long)
          g.quadraticCurveTo(-wide, -long * 0.45, 0, 2)
          g.fill()
          g.restore()
        }
        g.fillStyle = thread(hex, 0.24)
        for (const turn of [0, 0.75, -0.75, 1.7, -1.7]) petal(turn, turn === 0 ? 40 : 31, 15)
        g.fillStyle = hex
        petal(0, 24, 7)
        g.fillStyle = thread(hex, 0.36)
        petal(0, 13, 5)
        g.beginPath()
        g.arc(x, y + 10, 4.5, 0, Math.PI * 2)
        g.fill()
      }
      all(bloom, S * 0.25, S * 0.36)
      all(bloom, S * 0.75, S * 0.86)
      break
    }
    case 'spots':
      g.fillStyle = thread(hex, 0.62)
      for (const [x, y] of [
        [0.25, 0.25],
        [0.75, 0.75],
      ] as const) {
        g.beginPath()
        g.arc(S * x, S * y, 11, 0, Math.PI * 2)
        g.fill()
      }
      break
    case 'leaves': {
      const sprig = (x: number, y: number, turn: number) => {
        g.save()
        g.translate(x, y)
        g.rotate(turn)
        g.strokeStyle = g.fillStyle = thread(hex, 0.48)
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(0, 26)
        g.quadraticCurveTo(5, 0, 0, -20)
        g.stroke()
        for (const [at, side] of [
          [16, 1],
          [8, -1],
          [-2, 1],
          [-10, -1],
          [-20, 0],
        ] as const) {
          // biome-ignore format: a sprig
          g.beginPath()
          g.ellipse(side * 9, at - 5, 9, 4, side * -0.7 + (side === 0 ? Math.PI / 2 : 0), 0, Math.PI * 2) // biome-ignore format: one thing
          g.fill()
        }
        g.restore()
      }
      all((x, y) => sprig(x, y, 0.5), S * 0.27, S * 0.3)
      all((x, y) => sprig(x, y, -2.3), S * 0.77, S * 0.8)
      break
    }
  }
  return canvas
}

/** Lights a cloth as the cast is lit, whose own surface has nowhere to put a picture. */
function lit(material: THREE.MeshPhysicalMaterial, name: string): THREE.MeshPhysicalMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceLight = FACE
    shader.uniforms.faceLamp = LAMP
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float faceLight;\nuniform vec3 faceLamp;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\nvec2 vFinish = vec2( roughnessFactor, metalnessFactor );\n${FACE_LIGHT}`,
      )
  }
  material.customProgramCacheKey = () => `river-${name}`
  return material
}

const materials = new Map<string, THREE.MeshPhysicalMaterial>()
export function clothOf(what: Weave | Print, hex: string, wound = false): THREE.Material {
  const key = `${what}${hex}${wound}`
  const had = materials.get(key)
  if (had !== undefined) return had
  const map = new THREE.CanvasTexture(tile(what, hex))
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.setScalar(1 / REPEAT[what])
  map.anisotropy = 8
  const pile = what === 'velvet'
  const made = lit(
    new THREE.MeshPhysicalMaterial({
      map,
      side: wound ? THREE.DoubleSide : THREE.FrontSide,
      roughness: wound ? 0.56 : pile ? 1 : what === 'brocade' ? 0.5 : 0.84,
      ...(pile || wound
        ? {
            sheen: pile ? 1 : 0.55,
            sheenRoughness: pile ? 0.34 : 0.45,
            sheenColor: new THREE.Color(mixed(hex, '#ffe2c0', pile ? 0.2 : 0.3)),
          }
        : {}),
    }),
    pile || wound ? 'pile' : 'weave',
  )
  materials.set(key, made)
  return made
}

/** What was put on a body here, to be taken off before anything else is. */
const OURS = 'fitted'
export const ours = <T extends THREE.Object3D>(thing: T): T => {
  thing.userData[OURS] = true
  return thing
}
export function takeOff(body: THREE.Object3D): void {
  const on: THREE.Object3D[] = []
  body.traverse((node) => {
    if (node.userData[OURS] === true) on.push(node)
  })
  for (const thing of on) {
    thing.removeFromParent()
    thing.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (mesh.isMesh) mesh.geometry.dispose()
      if (node instanceof THREE.InstancedMesh) node.dispose()
    })
  }
}

/** Where a body's joints are when nothing has moved them, whatever has moved them since. */
export function joints(mesh: THREE.SkinnedMesh): (name: string) => THREE.Vector3 {
  const rest = new THREE.Matrix4()
  // Not the mesh's own inverse, which follows it about the room once it has been drawn.
  const unbound = mesh.bindMatrix.clone().invert()
  return (name) => {
    const i = mesh.skeleton.bones.findIndex((bone) => bone.name === name)
    const inverse = mesh.skeleton.boneInverses[i]
    if (inverse === undefined) return new THREE.Vector3()
    rest.copy(inverse).invert().premultiply(unbound)
    return new THREE.Vector3().setFromMatrixPosition(rest)
  }
}

/** The triangles named, off the body they belong to and with every corner their own. */
function cutOut(mesh: THREE.SkinnedMesh, corners: readonly number[]): THREE.BufferGeometry {
  const made = new THREE.BufferGeometry()
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['skinIndex', 4],
    ['skinWeight', 4],
    ['uv1', 2],
  ] as const) {
    const from = mesh.geometry.getAttribute(name)
    const to = new (name === 'skinIndex' ? Uint16Array : Float32Array)(corners.length * size)
    corners.forEach((v, i) => {
      for (let k = 0; k < size; k++) to[i * size + k] = from.getComponent(v, k)
    })
    made.setAttribute(name, new THREE.BufferAttribute(to, size))
  }
  return made
}

/** The bone that has most to do with three corners. */
function boneOf(geometry: THREE.BufferGeometry, i: number, names: readonly string[]): string {
  const [index, weight] = [geometry.getAttribute('skinIndex'), geometry.getAttribute('skinWeight')]
  const share = new Map<number, number>()
  for (let v = i; v < i + 3; v++)
    for (let k = 0; k < 4; k++) {
      const bone = index.getComponent(v, k)
      share.set(bone, (share.get(bone) ?? 0) + weight.getComponent(v, k))
    }
  const [most] = [...share].sort((a, b) => b[1] - a[1])
  return names[most?.[0] ?? 0] ?? ''
}

/** Lays a cloth out: round each limb and along it, with the seam where a seam would be. */
function layOut(mesh: THREE.SkinnedMesh, geometry: THREE.BufferGeometry): void {
  const at = geometry.getAttribute('position')
  const names = mesh.skeleton.bones.map((bone) => bone.name)
  const joint = joints(mesh)
  const frames = new Map<string, readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, number]>() // biome-ignore format: one type
  for (const side of ['l', 'r'])
    for (const [from, to, thick] of [
      ['upperarm', 'forearm', 0.052],
      ['forearm', 'hand', 0.042],
      ['thigh', 'shin', 0.075],
      ['shin', 'foot', 0.06],
    ] as const) {
      const start = joint(`${from}_${side}`)
      const along = joint(`${to}_${side}`).sub(start).normalize()
      const up = from === 'shin' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)
      up.addScaledVector(along, -up.dot(along)).normalize()
      frames.set(`${from}_${side}`, [start, along, up, along.clone().cross(up), thick])
    }
  const uv = new Float32Array(at.count * 2)
  const p = new THREE.Vector3()
  for (let i = 0; i < at.count; i += 3) {
    const frame = frames.get(boneOf(geometry, i, names).replace(/^hand/, 'forearm'))
    let first = 0
    for (let k = 0; k < 3; k++) {
      p.fromBufferAttribute(at as THREE.BufferAttribute, i + k)
      let [angle, thick, long] = [Math.atan2(p.x, p.z + 0.02), 0.15, p.y]
      if (frame !== undefined) {
        const [start, along, up, side, round] = frame
        p.sub(start)
        angle = Math.atan2(p.dot(side), p.dot(up))
        ;[thick, long] = [round, p.dot(along)]
      }
      if (k === 0) first = angle
      else if (angle - first > Math.PI) angle -= Math.PI * 2
      else if (first - angle > Math.PI) angle += Math.PI * 2
      uv.set([angle * thick, long], (i + k) * 2)
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** A printed silk is laid on from in front, from the side or from above, whichever each fold faces. */
function layOver(geometry: THREE.BufferGeometry): void {
  const at = geometry.getAttribute('position')
  const uv = new Float32Array(at.count * 2)
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < at.count; i += 3) {
    const corners = [a, b, c].map((p, k) => p.fromBufferAttribute(at as THREE.BufferAttribute, i + k)) // biome-ignore format: one thing
    const face = b.clone().sub(a).cross(c.clone().sub(a))
    const [x, y, z] = [Math.abs(face.x), Math.abs(face.y), Math.abs(face.z)]
    corners.forEach((p, k) => {
      uv.set(y > x && y > z ? [p.x, p.z] : x > z ? [p.z, p.y] : [p.x, p.y], (i + k) * 2)
    })
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** Silk falls in curves: its corners are eased toward their neighbours', and only so far. */
function soften(geometry: THREE.BufferGeometry, far: number): void {
  const [at, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')]
  const sums = new Map<string, THREE.Vector3>()
  const key = (i: number) =>
    `${Math.round(at.getX(i) * 2e3)},${Math.round(at.getY(i) * 2e3)},${Math.round(at.getZ(i) * 2e3)}`
  const n = new THREE.Vector3()
  for (let i = 0; i < at.count; i++) {
    const sum = sums.get(key(i)) ?? new THREE.Vector3()
    sums.set(key(i), sum.add(n.fromBufferAttribute(normal as THREE.BufferAttribute, i)))
  }
  for (let i = 0; i < at.count; i++) {
    const mean = (sums.get(key(i)) ?? n).clone().normalize()
    n.fromBufferAttribute(normal as THREE.BufferAttribute, i)
    n.lerp(mean, far).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
  }
}

function hang(mesh: THREE.SkinnedMesh, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const made = ours(new THREE.SkinnedMesh(geometry, material))
  made.name = 'cloth'
  made.castShadow = mesh.castShadow
  made.receiveShadow = true
  made.frustumCulled = false
  made.bind(mesh.skeleton, mesh.bindMatrix)
  made.position.copy(mesh.position)
  made.quaternion.copy(mesh.quaternion)
  made.scale.copy(mesh.scale)
  mesh.parent?.add(made)
  return made
}

/** The clothes, cut again from a patterned cloth. */
export function bolt(
  mesh: THREE.SkinnedMesh,
  corners: readonly number[],
  weave: Weave,
  hex: string,
): void {
  const made = cutOut(mesh, corners)
  layOut(mesh, made)
  hang(mesh, made, clothOf(weave, hex))
}

/** What is wound round a head, in silk. */
export function silk(
  mesh: THREE.SkinnedMesh,
  corners: readonly number[],
  print: Print,
  hex: string,
  soft: boolean,
): void {
  const made = cutOut(mesh, corners)
  layOver(made)
  soften(made, soft ? 0.5 : 0.42)
  hang(mesh, made, clothOf(print, hex, true))
}

/** The end of a glove: whole faces of it, so that it stops at an edge and does not fade up the arm. */
export function cuff(
  mesh: THREE.SkinnedMesh,
  corners: readonly number[],
  colour: THREE.Color,
  rough: number,
): void {
  const made = cutOut(mesh, corners)
  const [colours, finish] = [new Float32Array(corners.length * 3), new Float32Array(corners.length * 2)] // biome-ignore format: a pair
  for (let i = 0; i < corners.length; i++) {
    colours.set([colour.r, colour.g, colour.b], i * 3)
    finish.set([rough, 0], i * 2)
  }
  made.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  made.setAttribute('finish', new THREE.BufferAttribute(finish, 2))
  hang(mesh, made, mesh.material as THREE.Material)
}
