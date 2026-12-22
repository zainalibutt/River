import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FELT, RAIL } from './rig'
import { TABLE } from './stage'

/**
 * The Night Train's joinery: every solid thing in the carriage, built from numbers and
 * merged by what it is made of, so the room is a handful of draws.
 */

export const HALF = 3.15
export const FAR = -1.95
export const NEAR = 3.1
export const SILL = 0.98
export const HEAD = 1.98
/** The bar along the right-hand end: how far along the wall, its top, its shelves and its cornice. */
export const BAR = {
  from: -1.86,
  to: 0.52,
  top: 1.07,
  shelves: [1.36, 1.63, 1.9],
  head: 2.12,
  out: 0.6,
}
const WINDOWS = [-2.05, 0, 2.05]
const WINDOW_HALF = 0.82

type Surface = 'wood' | 'trim' | 'brass' | 'velvet' | 'leather' | 'cloth'
type Parts = Record<Surface, THREE.BufferGeometry[]>

/** Lay the grain along a part's longest side, at one scale everywhere. */
export function grain(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.computeBoundingBox()
  const size = (geometry.boundingBox as THREE.Box3).getSize(new THREE.Vector3())
  const along = size.y > size.x && size.y > size.z ? 'y' : size.z > size.x ? 'z' : 'x'
  const at = geometry.getAttribute('position')
  const uv = new Float32Array(at.count * 2)
  for (let i = 0; i < at.count; i++) {
    const p = { x: at.getX(i), y: at.getY(i), z: at.getZ(i) }
    uv[i * 2] = p[along] * 0.55
    uv[i * 2 + 1] = (p.x + p.y * 1.3 + p.z * 0.9 - p[along]) * 1.9
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

export const plain = (geometry: THREE.BufferGeometry) =>
  geometry.index === null ? geometry : geometry.toNonIndexed()

export function block(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  bevel = 0.008,
): THREE.BufferGeometry {
  const r = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45)
  return plain(new RoundedBoxGeometry(w, h, d, 1, r)).translate(x, y, z)
}

export function rod(
  radius: number,
  length: number,
  axis: 'x' | 'y' | 'z',
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const geometry = plain(new THREE.CylinderGeometry(radius, radius, length, 10))
  if (axis === 'x') geometry.rotateZ(Math.PI / 2)
  if (axis === 'z') geometry.rotateX(Math.PI / 2)
  return geometry.translate(x, y, z)
}

/** A hung curtain: deep pleats, gathered to one side by a tie a third of the way up. */
function curtain(x: number, side: 1 | -1, z: number, into: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 36, 14)
  const at = geometry.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const u = at.getX(i) + 0.5
    const v = at.getY(i) + 0.5
    const gather = 1 - 0.52 * Math.exp(-(((v - 0.3) / 0.2) ** 2))
    const width = 0.34 * gather
    const fold = Math.sin(u * Math.PI * 12) * 0.024 * (0.65 + 0.35 * gather)
    at.setXYZ(
      i,
      x - side * u * width,
      SILL - 0.1 + v * (HEAD - SILL + 0.2),
      z + into * (0.06 + fold),
    )
  }
  geometry.computeVertexNormals()
  return plain(geometry)
}

function wall(parts: Parts, z: number, into: 1 | -1) {
  const put = (
    surface: Surface,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    out: number,
    bevel?: number,
  ) => parts[surface].push(block(w, h, d, x, y, z + into * out, bevel))
  put('wood', HALF * 2, SILL, 0.06, 0, SILL / 2, -0.03)
  put('wood', HALF * 2, 0.62, 0.06, 0, HEAD + 0.31, -0.03)
  put('trim', HALF * 2, 0.12, 0.05, 0, 0.06, 0.02)
  put('trim', HALF * 2, 0.045, 0.1, 0, SILL, 0.03, 0.014)
  put('trim', HALF * 2, 0.06, 0.07, 0, HEAD + 0.1, 0.03, 0.014)
  put('brass', HALF * 2, 0.012, 0.016, 0, SILL - 0.05, 0.012, 0.004)
  put('brass', HALF * 2, 0.012, 0.016, 0, HEAD + 0.16, 0.012, 0.004)
  // Raised panels under the windows.
  for (let i = -4; i <= 4; i++) {
    put('trim', 0.58, 0.62, 0.018, i * 0.69, 0.5, 0.006, 0.008)
    put('wood', 0.47, 0.51, 0.03, i * 0.69, 0.5, 0.01, 0.014)
  }
  // Piers between the windows.
  const edges = [-HALF, ...WINDOWS.flatMap((x) => [x - WINDOW_HALF, x + WINDOW_HALF]), HALF]
  for (let i = 0; i < edges.length; i += 2) {
    const [a, b] = [edges[i] ?? 0, edges[i + 1] ?? 0]
    const [w, x] = [b - a, (a + b) / 2]
    put('wood', w, HEAD - SILL + 0.12, 0.08, x, (SILL + HEAD) / 2, -0.01)
    if (w < 0.3) continue
    put('trim', Math.min(0.26, w - 0.06), 0.82, 0.02, x, 1.49, 0.04, 0.008)
    put('wood', Math.min(0.19, w - 0.12), 0.74, 0.03, x, 1.49, 0.04, 0.014)
  }
  for (const x of WINDOWS) {
    // Frame, with a brass bead against the glass and a transom.
    for (const s of [-1, 1] as const) {
      put(
        'trim',
        0.06,
        HEAD - SILL + 0.06,
        0.07,
        x + s * WINDOW_HALF,
        (SILL + HEAD) / 2,
        0.02,
        0.014,
      )
      put(
        'brass',
        0.01,
        HEAD - SILL,
        0.012,
        x + s * (WINDOW_HALF - 0.035),
        (SILL + HEAD) / 2,
        0.02,
        0.003,
      )
      parts.velvet.push(curtain(x + s * (WINDOW_HALF + 0.03), s, z, into))
      parts.brass.push(
        rod(0.012, 0.15, 'x', x + s * (WINDOW_HALF - 0.04), SILL + 0.26, z + into * 0.09),
      )
    }
    put('trim', WINDOW_HALF * 2, 0.026, 0.04, x, HEAD - 0.24, 0.01, 0.006)
    parts.brass.push(rod(0.011, WINDOW_HALF * 2 + 0.2, 'x', x, HEAD + 0.06, z + into * 0.1))
  }
  // Luggage rack.
  for (const out of [0.1, 0.17, 0.24])
    parts.brass.push(rod(0.007, HALF * 2 - 0.1, 'x', 0, 2.24, z + into * out))
  for (const x of [-2.9, -1.02, 1.02, 2.9]) {
    parts.brass.push(rod(0.009, 0.27, 'z', x, 2.232, z + into * 0.135))
    parts.brass.push(rod(0.008, 0.12, 'y', x, 2.17, z + into * 0.03))
  }
}

function bulkhead(parts: Parts, side: 1 | -1) {
  const x = side * HALF
  const depth = NEAR - FAR
  const mid = (NEAR + FAR) / 2
  const put = (
    surface: Surface,
    w: number,
    h: number,
    z: number,
    y: number,
    out: number,
    t = 0.03,
    bevel = 0.012,
  ) => parts[surface].push(block(t, h, w, x - side * out, y, z, bevel))
  const door = -0.1
  put('wood', depth, 2.9, mid, 1.45, -0.03, 0.06)
  put('trim', depth, 0.12, mid, 0.06, 0.02, 0.05)
  put('trim', depth, 0.05, mid, SILL, 0.02, 0.05)
  put('brass', depth, 0.012, mid, SILL - 0.05, 0.01, 0.014, 0.004)
  for (const z of side === 1 ? [0.75, 1.25, 1.75] : [-1.42, -0.95, 0.75, 1.25, 1.75]) {
    put('trim', 0.4, 0.62, z, 0.5, 0.005, 0.02)
    put('wood', 0.31, 0.53, z, 0.5, 0.01)
    put('trim', 0.4, 0.98, z, 1.56, 0.005, 0.02)
    put('wood', 0.31, 0.89, z, 1.56, 0.01)
  }
  if (side === 1) {
    bar(parts)
    return
  }
  // The door to the corridor, with a lit pane in it.
  put('trim', 0.94, 2.14, door, 1.07, 0.015, 0.05)
  put('wood', 0.8, 2.04, door, 1.03, 0.03, 0.05)
  put('trim', 0.58, 0.6, door, 0.5, 0.06, 0.02)
  put('wood', 0.49, 0.51, door, 0.5, 0.065)
  put('brass', 0.5, 0.84, door, 1.42, 0.056, 0.014, 0.004)
  put('brass', 0.05, 0.2, door + 0.33, 1.0, 0.06, 0.014, 0.004)
  parts.brass.push(rod(0.011, 0.12, 'z', x - side * 0.1, 1.02, door + 0.29))
}

/** A panelled counter with a brass foot rail, and shelves up the wall behind it. */
function bar(parts: Parts) {
  const { from, to, top, shelves, head, out } = BAR
  const [long, mid] = [to - from, (from + to) / 2]
  const put = (
    surface: Surface,
    [w, h, d]: readonly [number, number, number],
    [x, y, z]: readonly [number, number, number],
    bevel = 0.01,
  ) => parts[surface].push(block(w, h, d, HALF - x, y, z, bevel))
  const face = out - 0.08
  put('wood', [face, top - 0.04, long - 0.06], [face / 2, (top - 0.04) / 2, mid])
  put('trim', [out, 0.05, long], [out / 2, top - 0.025, mid], 0.02)
  put('trim', [0.05, 0.1, long - 0.04], [face, 0.05, mid])
  put('brass', [0.012, 0.012, long - 0.06], [face + 0.004, top - 0.075, mid], 0.004)
  const panels = 5
  for (let i = 0; i < panels; i++) {
    const [wide, z] = [(long - 0.1) / panels, from + 0.05 + ((i + 0.5) * (long - 0.1)) / panels]
    put('trim', [0.02, 0.7, wide - 0.05], [face, 0.56, z])
    put('wood', [0.03, 0.6, wide - 0.14], [face, 0.56, z], 0.014)
    parts.brass.push(rod(0.007, 0.12, 'x', HALF - face - 0.05, 0.19, z))
  }
  parts.brass.push(rod(0.015, long - 0.1, 'z', HALF - face - 0.1, 0.19, mid))
  for (const y of shelves) {
    put('trim', [0.17, 0.02, long - 0.12], [0.085, y, mid], 0.006)
    parts.brass.push(rod(0.004, long - 0.14, 'z', HALF - 0.165, y + 0.04, mid))
  }
  for (const z of [from + 0.03, to - 0.03])
    put('trim', [0.2, head - top, 0.06], [0.1, (head + top) / 2, z])
  put('trim', [0.24, 0.07, long + 0.04], [0.12, head + 0.02, mid], 0.016)
  put('brass', [0.01, 0.01, long + 0.02], [0.245, head, mid], 0.003)
}

function ceiling(parts: Parts) {
  const depth = NEAR - FAR
  const mid = (NEAR + FAR) / 2
  const arch = (u: number) => 2.52 + 0.3 * Math.sqrt(Math.max(0, 1 - (u * 2) ** 2))
  const shell = new THREE.PlaneGeometry(HALF * 2, 1, 1, 24)
  const at = shell.getAttribute('position')
  // Wound to face down into the carriage.
  for (let i = 0; i < at.count; i++)
    at.setXYZ(i, at.getX(i), arch(at.getY(i)), mid + at.getY(i) * depth)
  shell.computeVertexNormals()
  parts.cloth.push(plain(shell))
  for (const x of [-3.05, -1.02, 1.02, 3.05]) {
    for (let i = 0; i < 12; i++) {
      const [a, b] = [i / 12 - 0.5, (i + 1) / 12 - 0.5]
      const [ya, yb, za, zb] = [arch(a), arch(b), mid + a * depth, mid + b * depth]
      const rib = block(0.09, 0.05, Math.hypot(yb - ya, zb - za) + 0.02, 0, 0, 0)
      rib.rotateX(-Math.atan2(yb - ya, zb - za))
      parts.trim.push(rib.translate(x, (ya + yb) / 2 - 0.015, (za + zb) / 2))
    }
  }
}

/** A profile swept round the table, `out` metres outside the line the seats are set from. */
function sweep(
  profile: readonly (readonly [out: number, y: number])[],
  steps = 128,
): THREE.BufferGeometry {
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const n = profile.length
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const [x, z] = [Math.cos(a) * TABLE.rx, Math.sin(a) * TABLE.rz]
    const [nx, nz] = [x / TABLE.rx ** 2, z / TABLE.rz ** 2]
    const l = Math.hypot(nx, nz)
    profile.forEach(([out, y], k) => {
      position.push(x + (nx / l) * out, y, z + (nz / l) * out)
      uv.push((i / steps) * 12, k / (n - 1))
    })
  }
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < n - 1; k++) {
      const a = i * n + k
      index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return plain(geometry)
}

function table(parts: Parts) {
  // Seen from a sitter the rail runs from RAIL.near to RAIL.far; seats stand 0.42 off the line.
  const [inner, outer, top] = [0.42 - RAIL.far, 0.42 - RAIL.near, RAIL.top]
  const pad: [number, number][] = []
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI
    pad.push([
      (inner + outer) / 2 - Math.cos(a) * (outer - inner) * 0.5,
      top - 0.046 + Math.sin(a) ** 0.75 * 0.046,
    ])
  }
  pad.unshift([inner, FELT - 0.004])
  parts.leather.push(sweep(pad))
  parts.brass.push(
    sweep([
      [inner - 0.014, FELT - 0.002],
      [inner - 0.012, FELT + 0.007],
      [inner - 0.004, FELT + 0.01],
      [inner + 0.004, FELT + 0.006],
    ]),
    sweep([
      [outer + 0.002, top - 0.1],
      [outer + 0.01, top - 0.104],
      [outer + 0.002, top - 0.108],
    ]),
  )
  parts.trim.push(
    sweep([
      [outer - 0.004, top - 0.045],
      [outer + 0.016, top - 0.05],
      [outer + 0.018, top - 0.075],
      [outer, top - 0.09],
      [outer - 0.005, top - 0.17],
      [outer - 0.03, top - 0.185],
      [outer - 0.3, top - 0.19],
    ]),
  )
  for (const x of [-0.55, 0.55]) {
    const leg = new THREE.LatheGeometry(
      [
        [0.2, 0],
        [0.2, 0.05],
        [0.1, 0.1],
        [0.065, 0.2],
        [0.1, 0.36],
        [0.06, 0.5],
        [0.13, 0.64],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      12,
    )
    parts.trim.push(plain(leg).translate(x, 0, 0))
  }
}

/** A low tub chair: buttoned velvet, a show-wood frame and brass feet. */
function chair(parts: Parts) {
  const place = (surface: Surface, geometry: THREE.BufferGeometry) =>
    parts[surface].push(plain(geometry))
  place('velvet', new RoundedBoxGeometry(0.54, 0.12, 0.5, 2, 0.045).translate(0, 0.42, 0.04))
  const back = (radius: number, low: number, high: number, foot: number) => {
    const g = new THREE.CylinderGeometry(
      radius,
      radius,
      1,
      20,
      5,
      true,
      Math.PI * 0.58,
      Math.PI * 0.84,
    )
    const at = g.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const v = at.getY(i) + 0.5
      const a = Math.atan2(at.getX(i), -at.getZ(i))
      const top =
        low + (high - low) * Math.cos(Math.min(1, Math.abs(a) / 1.32) * Math.PI * 0.5) ** 0.6
      const button = 1 - 0.035 * Math.abs(Math.sin(a * 5.2) * Math.sin(v * Math.PI * 2.5))
      at.setXYZ(i, at.getX(i) * button, foot + v * (top - foot), at.getZ(i) * button * 0.92 + 0.03)
    }
    g.computeVertexNormals()
    return g
  }
  place('velvet', back(0.3, 0.74, 1.0, 0.4))
  place('trim', back(0.325, 0.75, 1.015, 0.38))
  for (const [fx, fz] of [
    [-0.21, 0.23],
    [0.21, 0.23],
    [-0.2, -0.16],
    [0.2, -0.16],
  ] as const) {
    place('trim', new THREE.CylinderGeometry(0.022, 0.014, 0.34, 8).translate(fx, 0.2, fz))
    place('brass', new THREE.CylinderGeometry(0.016, 0.014, 0.04, 8).translate(fx, 0.02, fz))
  }
}

const nothing = (): Parts => ({ wood: [], trim: [], brass: [], velvet: [], leather: [], cloth: [] })

/** One chair at the origin, facing +Z, a piece for each surface it is made of. */
export function buildChair(): Partial<Record<Surface, THREE.BufferGeometry>> {
  const parts = nothing()
  chair(parts)
  return merge(parts)
}

export function buildCarriage(): Record<Surface, THREE.BufferGeometry> {
  const parts = nothing()
  wall(parts, FAR, 1)
  wall(parts, NEAR, -1)
  bulkhead(parts, 1)
  bulkhead(parts, -1)
  ceiling(parts)
  table(parts)
  return merge(parts)
}

function merge(parts: Parts): Record<Surface, THREE.BufferGeometry> {
  const merged = {} as Record<Surface, THREE.BufferGeometry>
  for (const [surface, list] of Object.entries(parts) as [Surface, THREE.BufferGeometry[]][]) {
    if (list.length === 0) continue
    const geometry = mergeGeometries(
      list.map((g) => (surface === 'wood' || surface === 'trim' ? grain(g) : g)),
    )
    if (geometry === null) throw new Error(`the carriage's ${surface} will not merge`)
    merged[surface] = geometry
  }
  return merged
}

export function feltGeometry(): THREE.BufferGeometry {
  return new THREE.CircleGeometry(1, 128).rotateX(-Math.PI / 2).scale(TABLE.rx, 1, TABLE.rz)
}
