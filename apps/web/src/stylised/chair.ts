import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/**
 * The seats, built from numbers like the rest of the joinery. All of them face +Z with the floor at
 * nought, and all of them are the height the cast is modelled sitting at.
 */

/** Pieces by what they are made of. */
export interface Upholstery {
  leather: THREE.BufferGeometry[]
  trim: THREE.BufferGeometry[]
  brass: THREE.BufferGeometry[]
}

type P = readonly [x: number, y: number, z: number]

const loose = (geometry: THREE.BufferGeometry) =>
  geometry.index === null ? geometry : geometry.toNonIndexed()

/** Triangles, each lit on its own: leather pulled tight between buttons. */
function facets(corners: readonly P[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3))
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array(corners.length * 2), 2),
  )
  geometry.computeVertexNormals()
  return geometry
}

/** A rounded surface through rows of points. */
function skin(rows: readonly (readonly P[])[], closed = false): THREE.BufferGeometry {
  const wide = rows[0]?.length ?? 0
  const index: number[] = []
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < (closed ? wide : wide - 1); i++) {
      const [a, b] = [j * wide + i, j * wide + ((i + 1) % wide)]
      index.push(a, b, a + wide, b, b + wide, a + wide)
    }
  const geometry = new THREE.BufferGeometry()
  const points = rows.flat()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3))
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array(points.length * 2), 2),
  )
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return loose(geometry)
}

/** A cord or a roll laid along a line, as thick as it is told at each point. */
function along(
  line: readonly P[],
  radius: number,
  { sides = 6, closed = false }: { sides?: number; closed?: boolean } = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    line.map((p) => new THREE.Vector3(...p)),
    closed,
  )
  return loose(new THREE.TubeGeometry(curve, line.length * 2, radius, sides, closed))
}

const ball = (at: P, radius: number, sides = 6) =>
  loose(new THREE.SphereGeometry(radius, sides, 4)).translate(...at)

const turned = (profile: readonly (readonly [r: number, y: number])[], sides = 10) =>
  loose(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      sides,
    ),
  )

/** The curve of a back: `a` round it from the middle, `out` from the face a sitter leans on. */
interface Curve {
  radius: number
  deep: number
  z: number
}
const round =
  ({ radius, deep, z }: Curve) =>
  (a: number, y: number, out = 0): P => [
    Math.sin(a) * (radius + out),
    y,
    -Math.cos(a) * (radius + out) * deep + z,
  ]

/**
 * Buttoned leather over a curve: a button wherever two seams cross, and the hide standing proud between
 * them. The seams are the edges of the triangles, so each diamond is four of them.
 */
function buttoned(
  at: (a: number, y: number, out?: number) => P,
  [from, to]: readonly [number, number],
  low: (a: number) => number,
  high: (a: number) => number,
  [across, up]: readonly [number, number],
  proud: number,
): { hide: THREE.BufferGeometry; buttons: THREE.BufferGeometry[] } {
  const corners: P[] = []
  const buttons: THREE.BufferGeometry[] = []
  const point = (i: number, j: number): P => {
    const a = from + ((to - from) * i) / across
    const [l, h] = [low(a), high(a)]
    const edge = i === 0 || i === across || j === 0 || j === up
    const seam = (i + j) % 2 === 0
    return at(a, l + ((h - l) * j) / up, edge ? 0 : seam ? 0.006 : -proud)
  }
  for (let j = 0; j <= up; j++)
    for (let i = 0; i <= across; i++) {
      if ((i + j) % 2 === 0) {
        if (i > 0 && i < across && j > 0 && j < up) buttons.push(ball(point(i, j), 0.0075))
        continue
      }
      const around = [
        [i + 1, j],
        [i, j + 1],
        [i - 1, j],
        [i, j - 1],
      ] as const
      around.forEach(([x, y], k) => {
        const [p, q] = around[(k + 1) % 4] as readonly [number, number]
        const off = (u: number, v: number) => u < 0 || v < 0 || u > across || v > up
        if (off(x, y) || off(p, q)) return
        corners.push(point(i, j), point(x, y), point(p, q))
      })
    }
  return { hide: facets(corners), buttons }
}

const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n)

/**
 * A player's: a tub chair in buttoned oxblood, rolled along the top and down the front of each arm, corded
 * at every seam, nailed in brass round the back, on turned legs with brass toes.
 */
export function playerChair(): Upholstery {
  const made: Upholstery = { leather: [], trim: [], brass: [] }
  const at = round({ radius: 0.302, deep: 0.92, z: 0.03 })
  const REACH = 1.32
  const THICK = 0.05
  const top = (a: number) =>
    0.725 + 0.245 * Math.cos(Math.min(1, Math.abs(a) / REACH) * Math.PI * 0.5) ** 0.7
  const FOOT = 0.4

  const inside = buttoned(at, [-REACH, REACH], () => FOOT, top, [16, 6], 0.012)
  made.leather.push(inside.hide, ...inside.buttons)
  // The outside, a little fuller in the middle than at its edges.
  const rows = steps(6).map((v) =>
    steps(24).map((u) => {
      const a = REACH * (1 - 2 * u)
      return at(a, FOOT - 0.02 + v * (top(a) - FOOT + 0.02), THICK + 0.008 * Math.sin(v * Math.PI))
    }),
  )
  made.leather.push(skin(rows.map((row) => [...row].reverse())))
  // Piped to the shape of the back, for whoever comes in by the window.
  const piped = steps(22).map((u) => {
    const a = 0.98 * (1 - 2 * u)
    const v = Math.min(1, (1 - Math.abs(1 - 2 * u)) * 4.5)
    const y = FOOT + 0.045 + v * (top(a) - FOOT - 0.15)
    return at(a, y, THICK + 0.0125)
  })
  made.leather.push(along(piped, 0.0048, { sides: 4 }))
  // The roll: up the front of one arm, over the back and down the other.
  const over = steps(24).map((u) => {
    const a = -REACH + 2 * REACH * u
    return at(a, top(a) - 0.004, THICK / 2)
  })
  const front = (side: 1 | -1) =>
    [0.44, 0.53, 0.63].map((y) => at(side * (REACH + 0.012), y, THICK / 2))
  made.leather.push(along([...front(-1), ...over, ...front(1).reverse()], 0.031, { sides: 9 }))
  // Cord where the roll meets the outside, and nails under it and along the foot.
  made.leather.push(
    along(
      steps(24).map((u) => {
        const a = (-REACH + 2 * REACH * u) * 0.985
        return at(a, top(a) - 0.036, THICK + 0.004)
      }),
      0.0052,
      { sides: 5 },
    ),
  )
  for (const u of steps(30)) {
    const a = (-REACH + 2 * REACH * u) * 0.965
    made.brass.push(ball(at(a, top(a) - 0.054, THICK + 0.003), 0.0055, 5))
    made.brass.push(ball(at(a, FOOT + 0.004, THICK + 0.001), 0.0055, 5))
  }

  // The seat: a crowned cushion with a cord round its edge, on a show-wood rail.
  const cushion = new RoundedBoxGeometry(0.535, 0.115, 0.5, 4, 0.042)
  const p = cushion.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    if (y > 0) p.setY(i, y + 0.012 * (1 - (x / 0.27) ** 2) * (1 - (z / 0.25) ** 2))
  }
  cushion.computeVertexNormals()
  made.leather.push(loose(cushion).translate(0, 0.4175, 0.045))
  const edge = (y: number, half: number, deep: number, z: number) =>
    steps(27)
      .slice(0, 27)
      .map((u): P => {
        const a = u * Math.PI * 2
        const k = (c: number) => Math.sign(c) * Math.abs(c) ** 0.42
        return [k(Math.sin(a)) * half, y, z + k(Math.cos(a)) * deep]
      })
  made.leather.push(along(edge(0.446, 0.262, 0.245, 0.045), 0.0055, { sides: 5, closed: true }))
  made.trim.push(
    loose(new RoundedBoxGeometry(0.52, 0.06, 0.475, 2, 0.018)).translate(0, 0.347, 0.045),
  )
  // The frame shows below the leather all the way round the back.
  made.trim.push(
    skin(
      [
        [0.372, THICK - 0.02],
        [0.372, THICK + 0.01],
        [0.389, THICK + 0.015],
        [0.402, THICK + 0.005],
      ].map(([y, out]) =>
        steps(24).map((u) => at(-REACH + 2 * REACH * u, y as number, out as number)),
      ),
    ),
  )
  for (const [x, z, splay] of [
    [-0.215, 0.235, 0],
    [0.215, 0.235, 0],
    [-0.2, -0.165, 0.16],
    [0.2, -0.165, 0.16],
  ] as const) {
    const lean = (g: THREE.BufferGeometry) =>
      g
        .translate(0, -0.33, 0)
        .rotateX(splay)
        .rotateZ(Math.sign(x) * splay * 0.5)
        .translate(x, 0.33, z)
    made.trim.push(
      lean(
        turned([
          [0.0105, 0.035],
          [0.0165, 0.16],
          [0.022, 0.23],
          [0.017, 0.243],
          [0.026, 0.256],
          [0.026, 0.27],
          [0.018, 0.282],
          [0.027, 0.3],
          [0.027, 0.335],
        ]),
      ),
    )
    made.brass.push(
      lean(
        turned([
          [0, 0.002],
          [0.012, 0.002],
          [0.0155, 0.012],
          [0.0125, 0.03],
          [0.0135, 0.036],
          [0.0115, 0.042],
        ]),
      ),
    )
  }
  return made
}

/**
 * The conductor's: a round buttoned seat on a turned column, with no arms to catch his elbows and a low
 * curved back that he can work in front of all night. It stands on four swept feet, clear of his own.
 */
export function dealerChair(): Upholstery {
  const made: Upholstery = { leather: [], trim: [], brass: [] }
  const SEAT = 0.482
  const WIDE = 0.225
  const Z = 0.015

  // The pad: buttons in a ring, and one in the middle.
  const ringed = (r: number, y: number, k = 24, turn = 0) =>
    steps(k)
      .slice(0, k)
      .map((u): P => {
        const a = (u + turn / k) * Math.PI * 2
        return [Math.sin(a) * r, y, Math.cos(a) * r * 0.97 + Z]
      })
  const RIBS = 12
  const corners: P[] = []
  const rings = [
    ringed(WIDE * 0.5, SEAT + 0.012, RIBS),
    ringed(WIDE * 0.76, SEAT + 0.006, RIBS, 0.5),
    ringed(WIDE * 0.97, SEAT - 0.016, RIBS),
  ]
  const middle: P = [0, SEAT + 0.004, Z]
  for (let i = 0; i < RIBS; i++) {
    const [a, b, c] = rings as [P[], P[], P[]]
    const n = (i + 1) % RIBS
    const [a0, a1, b0, b1, c0, c1] = [a[i], a[n], b[i], b[n], c[i], c[n]] as [P, P, P, P, P, P]
    corners.push(middle, a0, a1, a0, b0, a1, a0, c0, b0, b0, c0, c1, b0, c1, a1, a1, c1, b1)
  }
  made.leather.push(facets(corners), ball([0, SEAT + 0.004, Z], 0.009))
  for (const at of ringed(WIDE * 0.5, SEAT + 0.012, RIBS)) made.leather.push(ball(at, 0.0065))
  made.leather.push(
    skin(
      [
        [0.97, -0.016],
        [1.01, -0.03],
        [1.015, -0.05],
        [0.985, -0.068],
      ].map(([r, y]) => ringed(WIDE * (r as number), SEAT + (y as number), 24).reverse()),
      true,
    ),
    along(ringed(WIDE * 0.985, SEAT - 0.017), 0.0055, { sides: 5, closed: true }),
  )
  made.brass.push(along(ringed(WIDE * 1.0, SEAT - 0.074), 0.0065, { sides: 6, closed: true }))
  made.trim.push(
    turned(
      [
        [0, SEAT - 0.115],
        [0.12, SEAT - 0.115],
        [0.2, SEAT - 0.1],
        [WIDE * 0.97, SEAT - 0.085],
        [WIDE * 0.97, SEAT - 0.068],
      ],
      24,
    ).translate(0, 0, Z),
  )

  // The column and its feet.
  made.trim.push(
    turned(
      [
        [0.03, 0.1],
        [0.052, 0.115],
        [0.052, 0.15],
        [0.034, 0.175],
        [0.03, 0.24],
        [0.044, 0.275],
        [0.032, 0.295],
        [0.036, 0.34],
        [0.075, SEAT - 0.112],
      ],
      12,
    ).translate(0, 0, Z),
  )
  made.brass.push(
    along(
      ringed(0.047, 0.187, 16).map(([x, y, z]): P => [x, y, z]),
      0.006,
      { closed: true },
    ),
  )
  for (let i = 0; i < 4; i++) {
    const turn = Math.PI / 4 + (i * Math.PI) / 2
    const sweep: P[] = [
      [0, 0.135, 0.03],
      [0, 0.142, 0.085],
      [0, 0.112, 0.15],
      [0, 0.06, 0.205],
      [0, 0.036, 0.245],
    ]
    made.trim.push(along(sweep, 0.0175, { sides: 7 }).rotateY(turn).translate(0, 0, Z))
    made.brass.push(
      ball([0, 0.02, 0.25], 0.0195, 8).rotateY(turn).translate(0, 0, Z),
      ball([0, 0.04, 0.245], 0.0205, 8).scale(1, 0.92, 1).rotateY(turn).translate(0, 0, Z),
    )
  }

  // The back: a pad in a bent frame, on two uprights that come up from behind the seat.
  const at = round({ radius: 0.262, deep: 0.9, z: 0.02 })
  const REACH = 0.86
  const low = (a: number) => 0.665 + 0.02 * (a / REACH) ** 2
  const high = (a: number) => 0.9 - 0.055 * (a / REACH) ** 2
  const pad = buttoned(at, [-REACH, REACH], low, high, [10, 4], 0.012)
  made.leather.push(pad.hide, ...pad.buttons)
  const outside = steps(4).map((v) =>
    steps(16).map((u) => {
      const a = -REACH + 2 * REACH * u
      return at(a, low(a) + v * (high(a) - low(a)), 0.034 + 0.006 * Math.sin(v * Math.PI))
    }),
  )
  made.trim.push(skin(outside))
  const rim = [
    ...steps(14).map((u) => {
      const a = -REACH + 2 * REACH * u
      return at(a, high(a) + 0.004, 0.017)
    }),
    ...steps(14).map((u) => {
      const a = REACH - 2 * REACH * u
      return at(a, low(a) - 0.004, 0.017)
    }),
  ]
  made.trim.push(along(rim, 0.0205, { sides: 8, closed: true }))
  for (const u of steps(16)) {
    const a = (-REACH + 2 * REACH * u) * 0.94
    made.brass.push(ball(at(a, high(a) - 0.024, 0.037), 0.005, 5))
  }
  for (const side of [-1, 1] as const) {
    const a = side * 0.46
    made.trim.push(
      along(
        [
          [Math.sin(a) * 0.17, SEAT - 0.095, -Math.cos(a) * 0.17 + Z],
          [Math.sin(a) * 0.262, SEAT - 0.075, -Math.cos(a) * 0.25 + Z],
          at(a, 0.53, 0.032),
          at(a, 0.61, 0.026),
          at(a, 0.68, 0.022),
        ],
        0.0145,
        { sides: 7 },
      ),
    )
    made.brass.push(ball(at(a, 0.6, 0.026), 0.0195, 8).translate(0, 0, 0))
  }
  return made
}
