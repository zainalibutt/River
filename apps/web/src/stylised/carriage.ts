import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { dealerChair, playerChair } from './chair'
import { DOORS } from './coming'
import { FELT, RAIL } from './rig'
import { DEALER, TABLE } from './stage'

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

/** Triangles with an edge between every two of them: how planed wood takes the light. */
function facets(position: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2),
  )
  geometry.computeVertexNormals()
  return geometry
}

type Step = readonly [across: number, out: number]
/**
 * A moulding mitred round a rectangle that faces +Z. Each step is how far in from the edge and how far
 * out from the wall; `filled` closes the middle.
 */
function mitred(w: number, h: number, steps: readonly Step[], filled = false) {
  const position: number[] = []
  const corners = ([inset, out]: Step) => {
    const [x, y] = [w / 2 - inset, h / 2 - inset]
    return [
      [-x, -y, out],
      [x, -y, out],
      [x, y, out],
      [-x, y, out],
    ] as const
  }
  for (let s = 0; s + 1 < steps.length; s++) {
    const [a, b] = [corners(steps[s] as Step), corners(steps[s + 1] as Step)]
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4
      const [p, q, r, t] = [a[k], a[n], b[n], b[k]] as (typeof a)[number][]
      position.push(...[p, q, r, p, r, t].flatMap((v) => [...(v as readonly number[])]))
    }
  }
  if (filled) {
    const [p, q, r, t] = corners(steps[steps.length - 1] as Step)
    position.push(...p, ...q, ...r, ...p, ...r, ...t)
  }
  return facets(position)
}

/** A length of moulding along X, facing +Z: its section as heights and how far out it stands, upwards. */
function run(length: number, section: readonly (readonly [y: number, out: number])[]) {
  const position: number[] = []
  const l = length / 2
  for (let i = 0; i + 1 < section.length; i++) {
    const [[a, p], [b, q]] = [section[i], section[i + 1]] as [Step, Step]
    position.push(-l, a, p, l, a, p, l, b, q, -l, a, p, l, b, q, -l, b, q)
  }
  return facets(position)
}

type At = readonly [x: number, y: number, z: number]
/** Something made facing +Z, turned to face another way and put where it goes. */
const stood = (geometry: THREE.BufferGeometry, [x, y, z]: At, turn = 0) =>
  geometry.rotateY(turn).translate(x, y, z)

/** A fielded panel: a moulding with a quirk inside it, and a raised field with a wide chamfer. */
function panel(parts: Parts, w: number, h: number, at: At, turn = 0) {
  parts.trim.push(
    stood(
      mitred(w, h, [
        [0, 0],
        [0.001, 0.013],
        [0.01, 0.021],
        [0.024, 0.017],
        [0.032, 0.003],
      ]),
      at,
      turn,
    ),
  )
  const chamfer = Math.min(0.05, w * 0.16)
  parts.wood.push(
    stood(
      mitred(
        w - 0.06,
        h - 0.06,
        [
          [0, 0.003],
          [0.012, 0.004],
          [0.012 + chamfer, 0.021],
          [0.016 + chamfer, 0.0245],
        ],
        true,
      ),
      at,
      turn,
    ),
  )
}

const SKIRTING = [
  [0, 0.03],
  [0.085, 0.03],
  [0.096, 0.022],
  [0.108, 0.019],
  [0.122, 0.004],
  [0.124, 0],
] as const
const DADO = [
  [-0.055, 0],
  [-0.048, 0.014],
  [-0.024, 0.02],
  [-0.016, 0.052],
  [-0.004, 0.066],
  [0.012, 0.064],
  [0.02, 0.05],
  [0.022, 0],
] as const
const CORNICE = [
  [-0.05, 0],
  [-0.044, 0.016],
  [-0.018, 0.022],
  [0.004, 0.046],
  [0.016, 0.05],
  [0.018, 0.066],
  [0.036, 0.066],
  [0.04, 0],
] as const

const lathed = (profile: readonly (readonly [r: number, y: number])[], sides: number) =>
  plain(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      sides,
    ),
  )
const knob = (radius: number, x: number, y: number, z: number, sides = 8) =>
  plain(new THREE.SphereGeometry(radius, sides, Math.max(3, sides - 3))).translate(x, y, z)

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
  const turn = into === 1 ? 0 : Math.PI
  for (const [section, y] of [
    [SKIRTING, 0],
    [DADO, SILL],
    [CORNICE, HEAD + 0.1],
  ] as const)
    parts.trim.push(stood(run(HALF * 2, section), [0, y, z], turn))
  put('brass', HALF * 2, 0.012, 0.016, 0, SILL - 0.07, 0.006, 0.004)
  put('brass', HALF * 2, 0.012, 0.016, 0, HEAD + 0.16, 0.012, 0.004)
  // Raised panels under the windows.
  for (let i = -4; i <= 4; i++) panel(parts, 0.6, 0.68, [i * 0.69, 0.505, z], turn)
  // Piers between the windows.
  const edges = [-HALF, ...WINDOWS.flatMap((x) => [x - WINDOW_HALF, x + WINDOW_HALF]), HALF]
  for (let i = 0; i < edges.length; i += 2) {
    const [a, b] = [edges[i] ?? 0, edges[i + 1] ?? 0]
    const [w, x] = [b - a, (a + b) / 2]
    put('wood', w, HEAD - SILL + 0.12, 0.08, x, (SILL + HEAD) / 2, -0.01)
    if (w < 0.3) continue
    panel(parts, Math.min(0.28, w - 0.05), 0.84, [x, 1.49, z + into * 0.03], turn)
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
  const door = DOORS[side === 1 ? 'right' : 'left']
  const turn = (-side * Math.PI) / 2
  const gap = LEAF.wide / 2 + 0.01
  const beside = [
    [FAR, door - gap],
    [door + gap, NEAR],
  ] as const
  for (const [from, to] of beside)
    put('wood', to - from, 2.9, (from + to) / 2, 1.45, -0.03, 0.06, 0.002)
  put('wood', gap * 2 + 0.01, 2.9 - LEAF.high, door, (2.9 + LEAF.high) / 2, -0.03, 0.06, 0.002)
  for (const [section, y] of [
    [SKIRTING, 0],
    [DADO, SILL],
    [CORNICE, 2.24],
  ] as const)
    for (const [from, to] of section === CORNICE ? [[FAR, NEAR] as const] : beside)
      parts.trim.push(stood(run(to - from, section), [x, y, (from + to) / 2], turn))
  for (const [from, to] of beside)
    put('brass', to - from, 0.012, (from + to) / 2, SILL - 0.07, 0.006, 0.014, 0.004)
  for (const z of side === 1 ? [0.75, 2.75] : [-1.42, -0.95, 0.75, 1.25, 1.75, 2.25, 2.75]) {
    panel(parts, 0.42, 0.68, [x, 0.505, z], turn)
    panel(parts, 0.42, 1.0, [x, 1.56, z], turn)
  }
  if (side === 1) bar(parts)
  // The door to the corridor: an architrave with a cap. The leaf is hung apart from the room, to open.
  const on = (out: number, y: number, z = door): At => [x - side * out, y, z]
  parts.trim.push(
    stood(
      // It runs on down through the floor: there is nothing across the way to trip on.
      mitred(1.0, 2.34, [
        [0, 0],
        [0, 0.034],
        [0.018, 0.046],
        [0.034, 0.046],
        [0.042, 0.036],
        [0.085, 0.032],
        [0.1, 0.018],
      ]),
      on(0, 1.0),
      turn,
    ),
    stood(run(1.1, CORNICE), on(0.03, 2.19), turn),
  )
  put('trim', 1.1, 0.09, door, 2.19, 0.015, 0.03, 0.004)
}

/** The leaf of a door: how big, and where it hangs from its middle. */
export const LEAF = { wide: 0.82, high: 2.06, hinge: -0.405 }
/** The door itself, with its brass and a place for a lit pane, about its hinges. */
export function buildLeaf(side: 1 | -1): Partial<Record<Surface, THREE.BufferGeometry>> {
  const parts = nothing()
  const [x, door, turn] = [0, -LEAF.hinge, (-side * Math.PI) / 2]
  const on = (out: number, y: number, z = door): At => [x - side * out, y, z]
  parts.wood.push(block(0.05, 2.06, LEAF.wide, x - side * 0.03, 1.04, door, 0.012))
  panel(parts, 0.58, 0.56, on(0.055, 0.56), turn)
  parts.brass.push(block(0.008, 0.13, 0.66, x - side * 0.056, 0.155, door, 0.003))
  parts.brass.push(
    stood(
      mitred(0.54, 0.88, [
        [0, 0],
        [0.001, 0.016],
        [0.012, 0.024],
        [0.026, 0.02],
        [0.034, 0.024],
        [0.046, 0.011],
      ]),
      on(0.055, 1.42),
      turn,
    ),
    stood(
      mitred(
        0.055,
        0.21,
        [
          [0, 0],
          [0, 0.006],
          [0.008, 0.011],
        ],
        true,
      ),
      on(0.055, 1.0, door + 0.335),
      turn,
    ),
    rod(0.009, 0.05, 'x', x - side * 0.088, 1.03, door + 0.335),
    rod(0.0095, 0.12, 'z', x - side * 0.112, 1.03, door + 0.285),
    knob(0.0135, x - side * 0.112, 1.03, door + 0.225),
    knob(0.0125, x - side * 0.112, 1.03, door + 0.339),
  )
  for (const y of [0.42, 1.1, 1.8])
    parts.brass.push(
      rod(0.0095, 0.1, 'y', x - side * 0.06, y, door - 0.405),
      knob(0.011, x - side * 0.06, y + 0.055, door - 0.405, 6),
      knob(0.011, x - side * 0.06, y - 0.055, door - 0.405, 6),
    )
  return merge(parts)
}

/** Where the nearer row of bottles stands, out from the wall, and how deep that makes the shelves. */
const ROW = 0.195
const SHELF = 0.255

/**
 * A panelled counter between turned columns, with a heavy polished top and a brass foot rail, and
 * shelves up the wall behind it under a cornice.
 */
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
  const [front, end] = [-Math.PI / 2, 0]
  put('wood', [face, top - 0.04, long - 0.06], [face / 2, (top - 0.04) / 2, mid])
  parts.trim.push(
    plain(new RoundedBoxGeometry(out + 0.01, 0.05, long, 3, 0.023)).translate(
      HALF - out / 2,
      top - 0.025,
      mid,
    ),
  )
  // Mouldings along the front, and round the end that shows.
  const under = [
    [-0.075, 0],
    [-0.068, 0.014],
    [-0.04, 0.018],
    [-0.028, 0.034],
    [-0.008, 0.052],
    [0, 0.054],
  ] as const
  for (const [section, y] of [
    [SKIRTING, 0],
    [under, top - 0.048],
  ] as const)
    parts.trim.push(
      stood(run(long - 0.06, section), [HALF - face, y, mid], front),
      stood(run(face + 0.03, section), [HALF - face / 2, y, to - 0.03], end),
    )
  put('brass', [0.006, 0.003, long - 0.07], [out - 0.045, top + 0.0002, mid], 0.001)
  put('brass', [0.01, 0.009, long - 0.06], [face + 0.004, top - 0.138, mid], 0.003)
  const count = 5
  const wide = (long - 0.12) / count
  for (let i = 0; i <= count; i++) {
    const z = from + 0.06 + i * wide
    if (i < count) panel(parts, wide - 0.085, 0.74, [HALF - face, 0.53, z + wide / 2], front)
    // A turned column on each join, brass at its neck and its foot.
    parts.trim.push(
      lathed(
        [
          [0.03, 0.122],
          [0.03, 0.15],
          [0.021, 0.166],
          [0.026, 0.2],
          [0.021, 0.5],
          [0.026, 0.84],
          [0.02, 0.868],
          [0.03, 0.885],
          [0.03, 0.915],
        ],
        8,
      ).translate(HALF - face - 0.004, 0, z),
    )
    parts.brass.push(
      lathed(
        [
          [0.022, 0.862],
          [0.0275, 0.868],
          [0.022, 0.874],
        ],
        8,
      ).translate(HALF - face - 0.004, 0, z),
    )
  }
  panel(parts, face - 0.08, 0.74, [HALF - face / 2, 0.53, to - 0.03], end)
  // The rail for a foot: on posts from the floor, held back to the counter, a ball at each end.
  const rail = HALF - face - 0.1
  parts.brass.push(
    plain(new THREE.CylinderGeometry(0.0205, 0.0205, long - 0.1, 14))
      .rotateX(Math.PI / 2)
      .translate(rail, 0.19, mid),
    knob(0.029, rail, 0.19, from + 0.05, 10),
    knob(0.029, rail, 0.19, to - 0.05, 10),
  )
  for (let i = 0; i < 4; i++) {
    const z = from + 0.2 + (i * (long - 0.4)) / 3
    parts.brass.push(
      lathed(
        [
          [0.036, 0],
          [0.034, 0.008],
          [0.014, 0.018],
          [0.0095, 0.04],
          [0.0095, 0.14],
          [0.016, 0.15],
          [0.0255, 0.168],
          [0.0255, 0.19],
        ],
        8,
      ).translate(rail, 0, z),
      rod(0.0095, 0.1, 'x', HALF - face - 0.05, 0.19, z),
    )
  }

  for (const y of shelves) {
    put('trim', [SHELF, 0.022, long - 0.1], [SHELF / 2, y, mid], 0.008)
    parts.brass.push(rod(0.0045, long - 0.14, 'z', HALF - SHELF + 0.012, y + 0.045, mid))
    for (const z of [from + 0.09, mid, to - 0.09])
      parts.brass.push(rod(0.0035, 0.04, 'y', HALF - SHELF + 0.012, y + 0.026, z))
  }
  for (const z of [from + 0.03, to - 0.03]) {
    put('trim', [SHELF, head - top, 0.05], [SHELF / 2, (head + top) / 2, z])
    parts.trim.push(
      lathed(
        [
          [0.034, 0],
          [0.034, 0.035],
          [0.023, 0.05],
          [0.028, 0.09],
          [0.021, 0.5],
          [0.026, 0.93],
          [0.021, 0.95],
          [0.034, 0.975],
          [0.034, head - top],
        ],
        10,
      ).translate(HALF - SHELF - 0.006, top, z),
    )
    for (const y of [0.05, 0.95])
      parts.brass.push(
        lathed(
          [
            [0.022, y - 0.007],
            [0.029, y],
            [0.022, y + 0.007],
          ],
          10,
        ).translate(HALF - SHELF - 0.006, top, z),
      )
  }
  // The cornice, with a row of teeth under it.
  put('trim', [SHELF + 0.03, 0.08, long + 0.02], [(SHELF + 0.03) / 2, head + 0.03, mid], 0.004)
  parts.trim.push(
    stood(run(long + 0.14, CORNICE), [HALF - SHELF - 0.03, head + 0.03, mid], front),
    stood(run(SHELF + 0.09, CORNICE), [HALF - (SHELF + 0.03) / 2, head + 0.03, to + 0.01], end),
  )
  for (let z = from + 0.05; z < to; z += 0.062)
    parts.trim.push(
      plain(new THREE.BoxGeometry(0.018, 0.02, 0.03)).translate(
        HALF - SHELF - 0.034,
        head - 0.016,
        z,
      ),
    )
  put('brass', [0.008, 0.008, long], [SHELF + 0.036, head - 0.034, mid], 0.002)
  // An ice pail at the quiet end.
  parts.brass.push(
    lathed(
      [
        [0, 0.004],
        [0.052, 0.004],
        [0.058, 0.012],
        [0.05, 0.022],
        [0.078, 0.15],
        [0.085, 0.156],
        [0.08, 0.163],
        [0.072, 0.156],
        [0.066, 0.12],
        [0, 0.12],
      ],
      12,
    ).translate(HALF - 0.32, top, to - 0.3),
    knob(0.013, HALF - 0.32, top + 0.13, to - 0.3 + 0.085, 6),
    knob(0.013, HALF - 0.32, top + 0.13, to - 0.3 - 0.085, 6),
  )
}

/** Sides of what stands on the bar, in centimetres; how high the label goes; the height of the neck foil. */
const GLASSWARE: readonly {
  side: readonly (readonly [number, number])[]
  label?: readonly [number, number]
  foil?: number
}[] = [
  { side: [[0, 0], [3.7, 0], [4.1, 0.8], [4.1, 12], [3.5, 14], [1.5, 16.4], [1.35, 20.5], [1.7, 20.7], [1.7, 22], [0, 22]], label: [3.4, 10], foil: 19 },
  { side: [[0, 0], [4.4, 0], [5.2, 2.4], [4.9, 7.4], [2.2, 10], [1.5, 13.2], [2.1, 13.6], [1.3, 14.6], [2.5, 16.6], [0, 18.6]] },
  { side: [[0, 0], [3.4, 0], [3.8, 0.8], [3.6, 9], [2.3, 14.5], [1.4, 18.5], [1.4, 21], [1.75, 21.3], [1.6, 23], [0, 23]], label: [3, 8], foil: 16.5 },
  { side: [[0, 0], [4.9, 0], [5.1, 0.6], [5.1, 8.6], [4.2, 10], [1.5, 10.8], [1.4, 13], [2.2, 13.2], [2.2, 15.6], [0, 15.8]], label: [2, 7] },
  { side: [[0, 0], [3.1, 0], [3.6, 0.6], [4.1, 9], [3.75, 9], [3.3, 4.4], [0, 4.2]] },
] // biome-ignore format: a shape a line
const TINTS = ['#c4661c', '#3f7a3a', '#d79a35', '#8c2a22', '#b9c7bd', '#2c5650', '#e0ab58']

/**
 * The nearer row on the shelves, with gaps, and what is out on the counter: cut in flat faces, so that
 * each one has a side that catches the lamp. One draw, coloured point by point.
 */
export function buildGlass(): THREE.BufferGeometry {
  let seed = 5
  const chance = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const [paper, gold, glass] = [
    new THREE.Color('#a08a62'),
    new THREE.Color('#c99a45'),
    new THREE.Color(),
  ]
  const all: THREE.BufferGeometry[] = []
  const put = (kind: number, tint: string, [x, y, z]: At, size = 1, lean = 0) => {
    const shape = GLASSWARE[kind] as (typeof GLASSWARE)[number]
    const geometry = lathed(
      shape.side.map(([r, h]) => [(r * size) / 100, (h * size) / 100] as const),
      8,
    )
    geometry.computeVertexNormals()
    geometry.deleteAttribute('uv')
    const at = geometry.getAttribute('position')
    const colour = new Float32Array(at.count * 3)
    glass.set(tint)
    for (let i = 0; i < at.count; i += 3) {
      const h = ((at.getY(i) + at.getY(i + 1) + at.getY(i + 2)) / 3 / size) * 100
      const { label, foil } = shape
      const c =
        label !== undefined && h > label[0] && h < label[1]
          ? paper
          : foil !== undefined && h > foil
            ? gold
            : glass
      for (let k = 0; k < 3; k++) colour.set([c.r, c.g, c.b], (i + k) * 3)
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3))
    all.push(
      geometry
        .rotateY(chance() * 0.8)
        .rotateZ(lean)
        .translate(x, y, z),
    )
  }
  const tint = () => TINTS[Math.floor(chance() * TINTS.length)] as string
  for (const [row, y] of BAR.shelves.entries())
    for (let z = BAR.from + 0.13; z < BAR.to - 0.1; z += 0.105 + 0.02 * chance())
      if (chance() < 0.56)
        put(Math.floor(chance() * 4), tint(), [HALF - ROW, y + 0.011, z], row === 2 ? 0.76 : 0.94)
  const top = BAR.top + 0.001
  put(0, '#2c5a35', [HALF - 0.31, top + 0.075, BAR.to - 0.3], 1.15, 0.22)
  put(1, '#d08a35', [HALF - 0.2, top, -0.98], 1.1)
  put(1, '#c25a22', [HALF - 0.17, top, -0.84], 1.0)
  for (const [x, z] of [
    [0.3, -0.86],
    [0.33, -0.95],
    [0.24, -0.74],
    [0.18, -0.12],
    [0.27, -0.09],
    [0.2, -0.02],
  ] as const)
    put(4, '#4c5a58', [HALF - x, top, z], 0.9)
  const merged = mergeGeometries(all)
  if (merged === null) throw new Error('the glass on the bar will not merge')
  return merged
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
      [outer + 0.003, top - 0.109],
      [outer + 0.012, top - 0.104],
      [outer + 0.003, top - 0.099],
    ]),
  )
  parts.trim.push(
    sweep([
      [outer - 0.004, top - 0.045],
      [outer + 0.016, top - 0.049],
      [outer + 0.02, top - 0.058],
      [outer + 0.018, top - 0.072],
      [outer + 0.006, top - 0.08],
      [outer + 0.004, top - 0.144],
      [outer + 0.012, top - 0.15],
      [outer + 0.012, top - 0.166],
      [outer - 0.002, top - 0.176],
      [outer - 0.03, top - 0.186],
      [outer - 0.3, top - 0.19],
    ]),
  )
  // Nailed under the roll, all the way round.
  const NAILS = 96
  for (let i = 0; i < NAILS; i++) {
    const a = (i / NAILS) * Math.PI * 2
    const [x, z] = [Math.cos(a) * TABLE.rx, Math.sin(a) * TABLE.rz]
    const l = Math.hypot(x / TABLE.rx ** 2, z / TABLE.rz ** 2)
    const off = outer + 0.003
    parts.brass.push(
      knob(
        0.0058,
        x + (x / TABLE.rx ** 2 / l) * off,
        top - 0.036,
        z + (z / TABLE.rz ** 2 / l) * off,
        5,
      ),
    )
  }
  // Two turned pedestals on swept feet, with a stretcher between.
  for (const x of [-0.55, 0.55]) {
    parts.trim.push(
      lathed(
        [
          [0.05, 0.075],
          [0.088, 0.09],
          [0.092, 0.125],
          [0.062, 0.15],
          [0.056, 0.19],
          [0.074, 0.21],
          [0.056, 0.23],
          [0.098, 0.32],
          [0.104, 0.38],
          [0.07, 0.46],
          [0.052, 0.51],
          [0.075, 0.53],
          [0.058, 0.55],
          [0.13, 0.64],
        ],
        12,
      ).translate(x, 0, 0),
    )
    parts.brass.push(
      lathed(
        [
          [0.063, 0.142],
          [0.073, 0.15],
          [0.063, 0.158],
        ],
        12,
      ).translate(x, 0, 0),
    )
    for (let i = 0; i < 4; i++) {
      const turn = Math.PI / 4 + (i * Math.PI) / 2
      const line = new THREE.CatmullRomCurve3(
        [
          [0.05, 0.12],
          [0.11, 0.118],
          [0.17, 0.075],
          [0.225, 0.036],
          [0.262, 0.03],
        ].map(([z, y]) => new THREE.Vector3(0, y, z)),
      )
      parts.trim.push(
        plain(new THREE.TubeGeometry(line, 8, 0.023, 7))
          .rotateY(turn)
          .translate(x, 0, 0),
      )
      parts.brass.push(knob(0.027, 0, 0.027, 0.27).rotateY(turn).translate(x, 0, 0))
    }
  }
  parts.trim.push(rod(0.017, 1.0, 'x', 0, 0.21, 0), knob(0.036, 0, 0.21, 0))
}

const nothing = (): Parts => ({ wood: [], trim: [], brass: [], velvet: [], leather: [], cloth: [] })

/** One chair at the origin, facing +Z, a piece for each surface it is made of. */
export function buildChair(): Partial<Record<Surface, THREE.BufferGeometry>> {
  const parts = nothing()
  for (const [surface, made] of Object.entries(playerChair()) as [
    Surface,
    THREE.BufferGeometry[],
  ][])
    parts[surface].push(...made)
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
  // His stays where it is, so it is part of the room and costs no draw of its own.
  for (const [surface, made] of Object.entries(dealerChair()) as [
    Surface,
    THREE.BufferGeometry[],
  ][])
    for (const piece of made)
      parts[surface].push(piece.rotateY(DEALER.facing).translate(DEALER.x, 0, DEALER.z))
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
