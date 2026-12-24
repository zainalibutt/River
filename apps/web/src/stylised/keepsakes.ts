/**
 * The small thing of your own by your right hand: what each of them is made of.
 *
 * Every one is built here, a quarter larger than life so that it is seen from a chair, and stands on its
 * own foot with the table ahead of it (+Z) and its owner behind it. Whatever about it moves is a part with
 * a name; keepsake-acts.ts says how far each of them has moved, and `live` puts it there.
 */

import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeDrink, SHARED } from './props'

export const KEEPSAKES = ['bourbon', 'pocket-watch', 'mirror', 'pistol'] as const
export type KeepsakeId = (typeof KEEPSAKES)[number]

/** Its name, as it is written on a tag and said by a screen reader. */
export const NAMES: Readonly<Record<KeepsakeId, string>> = {
  bourbon: 'Two Fingers',
  'pocket-watch': "Grandfather's Watch",
  mirror: 'The Honest Mirror',
  pistol: 'The Argument',
}

/** How far round a thing on the rail is turned, so that it faces its owner and not the wall behind them. */
export const TOWARD = -0.36

/** How far each moving part has gone, all nothing when it is only standing there. */
export interface Moved {
  /** The glass of the mirror leant back further, in degrees; and how much breath is on it, and how far it has been wiped. */
  tilt: number
  mist: number
  wipe: number
  /** The watch: its lid, from 0 open to 1 shut, and its crown, in turns. */
  lid: number
  crown: number
  /** The pistol: how far round its stand has gone, in turns; how far it is broken open; and the cloth. */
  spin: number
  open: number
  cloth: number
  /** The glass: how hard what is in it is going round, and which way it lies, in turns. */
  stir: number
  round: number
}
export const STILL: Readonly<Moved> = { tilt: 0, mist: 0, wipe: 0, lid: 0, crown: 0, spin: 0, open: 0, cloth: 0, stir: 0, round: 0 } // biome-ignore format: a row of nothings

/** One of them, made. `whole` is what a hand carries off; `stays` is what is left on the rail when it does. */
export interface Made {
  id: KeepsakeId
  whole: THREE.Group
  stays: THREE.Group | null
  parts: Readonly<Record<string, THREE.Object3D>>
}

const [PI, TAU, RAD] = [Math.PI, Math.PI * 2, Math.PI / 180]
type Line = readonly (readonly [radius: number, height: number])[]

/** Not all metal: there is one lamp in the room, and pure gold turned away from it is black. */
const metal = (color: string, roughness: number, metalness = 0.82) => {
  const made = new THREE.MeshStandardMaterial({ color, roughness, metalness })
  made.envMapIntensity = 1.7
  return made
}
const plain = (color: string, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 })

/** A drawing on a canvas, where there is one to draw on. */
function drawn(size: number, draw: (g: CanvasRenderingContext2D, size: number) => void) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (g === null) return null
  draw(g, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  return texture
}

/** A vine cut into metal: one long curling stem, with tendrils and leaves off it to either side. */
function vine(g: CanvasRenderingContext2D, size: number) {
  g.fillStyle = '#fff'
  g.fillRect(0, 0, size, size)
  g.strokeStyle = '#000'
  g.fillStyle = '#000'
  g.lineCap = 'round'
  const u = size / 256
  const curl = (x: number, y: number, r: number, from: number, way: number) => {
    g.lineWidth = 5 * u
    g.beginPath()
    for (let i = 0; i <= 40; i++) {
      const k = i / 40
      const a = from + way * k * 4.6
      const q = r * (1 - 0.82 * k)
      g[i === 0 ? 'moveTo' : 'lineTo']((x + Math.cos(a) * q) * u, (y + Math.sin(a) * q) * u)
    }
    g.stroke()
    for (const k of [0.15, 0.42, 0.68]) {
      const a = from + way * k * 4.6
      const q = r * (1 - 0.82 * k) * 1.22
      g.save()
      g.translate((x + Math.cos(a) * q) * u, (y + Math.sin(a) * q) * u)
      g.rotate(a + way * 0.7)
      g.beginPath()
      g.ellipse(0, 0, 9 * u, 3.8 * u, 0, 0, TAU)
      g.fill()
      g.restore()
    }
  }
  // Repeats both ways, so that it can run round a barrel without a seam that anybody would look for.
  for (const dx of [-256, 0, 256])
    for (const dy of [-256, 0, 256]) {
      curl(64 + dx, 64 + dy, 48, 0.4, 1)
      curl(192 + dx, 64 + dy, 48, PI - 0.4, -1)
      curl(64 + dx, 192 + dy, 48, -0.4, -1)
      curl(192 + dx, 192 + dy, 48, PI + 0.4, 1)
    }
}

/** What they are made of, made once and kept: nobody has two, but a room may have several people's. */
let stuff: ReturnType<typeof makeStuff> | null = null
function makeStuff() {
  const cut = drawn(512, vine)
  if (cut !== null) cut.wrapS = cut.wrapT = THREE.RepeatWrapping
  const engraved = metal('#f0bd58', 0.27)
  if (cut !== null) Object.assign(engraved, { bumpMap: cut, bumpScale: 0.5 })
  // The upright faces catch the warm return from the rail below the lamp.
  const gilt = metal('#ffce66', 0.25, 0.76)
  gilt.emissive.setRGB(0.33, 0.155, 0.024)
  const chased = gilt.clone()
  if (cut !== null) Object.assign(chased, { bumpMap: cut, bumpScale: 0.065 })
  const brass = metal('#eaca80', 0.34, 0.7)
  brass.emissive.setRGB(0.19, 0.107, 0.033)
  const lining = gilt.clone()
  lining.emissive.setRGB(0.54, 0.29, 0.062)
  for (const surface of [gilt, chased, brass, lining]) {
    surface.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 ray = reflect(-normalize(vViewPosition), normal);
         float band = dot(ray, vec3(0.55, 0.8, 0.24));
         float light = ${surface === lining ? '0.55' : '0.18'} + 0.88 * smoothstep(-0.55, 0.42, band);
         light += 1.9 * exp(-150.0 * pow(abs(band + 0.19), 2.0));
         light += 0.85 * pow(abs(ray.x), 8.0);
         #ifdef USE_BUMPMAP
           light *= mix(0.28, 1.0, texture2D(bumpMap, vBumpMapUv).r);
         #endif
         outgoingLight += totalEmissiveRadiance * (light - 1.0);
         #include <opaque_fragment>`,
      )
    }
    surface.customProgramCacheKey = () => (surface === lining ? 'lining' : 'polished')
  }
  const ivory = plain('#f7f2e5', 0.47)
  ivory.emissive.setRGB(0.36, 0.32, 0.26)
  return {
    gold: metal('#f0bd58', 0.2),
    engraved,
    brass,
    gilt,
    lining,
    chased,
    blued: new THREE.MeshBasicMaterial({ color: '#173963' }),
    enamel: plain('#08080c', 0.1),
    ivory,
    walnut: plain('#4d2a17', 0.34),
    leather: plain('#3a1216', 0.62),
    dark: plain('#070608', 0.8),
    crystal: crystal(0.16),
  }
}
const ours = () => {
  stuff ??= makeStuff()
  return stuff
}

/** Clear glass: next to nothing seen straight through, and the room in it at the edges. */
function crystal(cuts: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: '#0d1314',
    roughness: 0.07,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  material.envMapIntensity = 1.5
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float edge = pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 2.2 );
      // What a cut shows is some other part of the room, bent: bright from one side and dark from the next.
      vec3 bent = refract( -normalize( vViewPosition ), normal, 0.66 );
      float flash = pow( 0.5 + 0.5 * sin( dot( bent, vec3( 17.0, 23.0, 5.0 ) ) ), 5.0 );
      outgoingLight += vec3( 1.0, 0.86, 0.68 ) * ( edge * 0.12 + flash * ${cuts.toFixed(2)} );
      diffuseColor.a = 0.03 + 0.34 * edge + ${(cuts * 0.62).toFixed(2)} * flash;
      #include <opaque_fragment>`,
    )
  }
  material.customProgramCacheKey = () => `river-crystal-${cuts}`
  return material
}

const turn = (line: Line, segments = 40) =>
  new THREE.LatheGeometry(
    line.map(([r, h]) => new THREE.Vector2(r / 100, h / 100)),
    segments,
  )

/** Everything of one material as one thing, its corners kept as corners, and numbered for the engraver by the metre. */
function one(parts: readonly THREE.BufferGeometry[], crease = 0.6, cut = 0): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    const made = part.index === null ? part : part.toNonIndexed()
    for (const name of Object.keys(made.attributes))
      if (name !== 'position' && name !== 'uv') made.deleteAttribute(name)
    return made
  })
  const whole = toCreasedNormals(mergeGeometries(flat) as THREE.BufferGeometry, crease)
  if (cut > 0) {
    const [at, uv] = [whole.getAttribute('position'), whole.getAttribute('uv')]
    const [a, b, c, n] = [0, 0, 0, 0].map(() => new THREE.Vector3()) as [
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
    ]
    for (let i = 0; i < at.count; i += 3) {
      a.fromBufferAttribute(at, i)
      b.fromBufferAttribute(at, i + 1)
      c.fromBufferAttribute(at, i + 2)
      n.crossVectors(b.sub(a), c.sub(a))
      const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)]
      for (let k = i; k < i + 3; k++) {
        const [px, py, pz] = [at.getX(k), at.getY(k), at.getZ(k)]
        if (z >= x && z >= y) uv.setXY(k, px / cut, py / cut)
        else if (x >= y) uv.setXY(k, pz / cut, py / cut)
        else uv.setXY(k, px / cut, pz / cut)
      }
    }
  }
  return whole
}

function put(
  into: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  name = '',
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = !material.transparent
  mesh.receiveShadow = !material.transparent
  into.add(mesh)
  return mesh
}

const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z)
const ball = (r: number, x: number, y: number, z: number, wide = 8, high = 6) =>
  moved(new THREE.SphereGeometry(r, wide, high), x, y, z)
const cast = (shape: THREE.Shape, depth: number, bevel: number, fine = 24, steps = 3) =>
  new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-5, depth - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: steps,
    curveSegments: fine,
  }).translate(0, 0, bevel)
const wire = (points: readonly THREE.Vector3[], thick: number, along: number, round = 8) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...points]), along, thick, round)
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

// The mirror.

/** Half the glass's width, half its height, how round its lower corners are, and how high it hangs. */
export const LOOKING = { wide: 0.0445, high: 0.05, corner: 0.011, up: 0.0555 }
/** The outline of an arched glass, or of one this much larger all round. */
export function arch(out = 0): THREE.Shape {
  const [w, h, r] = [LOOKING.wide + out, LOOKING.high + out, Math.max(0.002, LOOKING.corner + out)]
  const spring = LOOKING.high - LOOKING.wide
  const shape = new THREE.Shape()
  shape.moveTo(-w, spring)
  shape.lineTo(-w, -h + r)
  shape.quadraticCurveTo(-w, -h, -w + r, -h)
  shape.lineTo(w - r, -h)
  shape.quadraticCurveTo(w, -h, w, -h + r)
  shape.lineTo(w, spring)
  shape.absarc(0, spring, w, 0, PI, false)
  return shape
}

function makeMirror(): Made {
  const { gold, engraved, enamel } = ours()
  const whole = new THREE.Group()
  const { up } = LOOKING
  // A stepped foot, a short stem, and two arms up to where the glass hangs.
  const foot = turn([[0, 0], [3.1, 0], [3.2, 0.12], [3.2, 0.3], [2.95, 0.42], [2.75, 0.44], [2.6, 0.62], [1.5, 0.86], [0.75, 1.05], [0.5, 1.25], [0.62, 1.4], [0.62, 1.5], [0.4, 1.62], [0, 1.66]], 48) // biome-ignore format: an outline
  const beads = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * TAU
    return ball(0.00135, Math.cos(a) * 0.0292, 0.0044, Math.sin(a) * 0.0292, 6, 5)
  })
  const reach = LOOKING.wide + 0.0112
  const arm = Array.from({ length: 21 }, (_, i) => {
    const a = PI + (i / 20) * PI
    return V(Math.cos(a) * reach, up + Math.sin(a) * (up - 0.016), 0)
  })
  const ends = [-1, 1].flatMap((side) => [
    turn([[0, -0.5], [0.3, -0.45], [0.42, -0.2], [0.42, 0.1], [0.3, 0.32], [0.14, 0.38], [0, 0.46]], 14)
      .rotateZ((-side * PI) / 2)
      .translate(side * (reach + 0.001), up, 0),
  ]) // biome-ignore format: an outline
  const yoke = wire(arm, 0.0026, 40, 10)
  put(whole, one([foot, ...beads, yoke, ...ends], 0.7), gold)

  const leaf = new THREE.Group()
  leaf.position.y = up
  whole.add(leaf)
  const ring = arch(0.0078)
  ring.holes.push(new THREE.Path(arch(0.0004).getPoints(24)))
  const lip = arch(0.0022)
  lip.holes.push(new THREE.Path(arch(-0.0006).getPoints(24)))
  put(leaf, one([moved(cast(ring, 0.0062, 0.0013, 30), 0, 0, -0.0042)], 0.5, 0.034), engraved)
  const round = arch(0.0048).getSpacedPoints(74).slice(0, -1)
  const studs = round.map(({ x, y }) => ball(0.00125, x, y, 0.002, 6, 4))
  // A shell at the crown of it, and the sun on the back.
  const shell = Array.from({ length: 7 }, (_, i) => {
    const a = PI / 2 + (i - 3) * 0.36
    const long = 0.0088 - Math.abs(i - 3) * 0.0011
    return new THREE.SphereGeometry(1, 10, 7)
      .scale(long, 0.0021, 0.0022)
      .translate(long * 0.85, 0, 0)
      .rotateZ(a)
      .translate(0, LOOKING.high + 0.0068, -0.0004)
  })
  const sun = V(0, -0.012, -0.0047)
  const rays = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * TAU
    const far = i % 2 === 0 ? 0.034 : 0.024
    const ray = new THREE.Shape()
    ray.moveTo(0.0112, -0.0009)
    ray.lineTo(far, 0)
    ray.lineTo(0.0112, 0.0009)
    return moved(cast(ray, 0.0007, 0.0002, 2, 1).rotateZ(a), sun.x, sun.y, sun.z - 0.0005)
  })
  const disc = turn([[0, 0.16], [0.5, 0.14], [0.8, 0.06], [0.92, 0]], 28).rotateX(-PI / 2) // biome-ignore format: an outline
  const crown = ball(0.0026, 0, LOOKING.high + 0.0066, 0.001, 10, 8)
  put(leaf, one([moved(cast(lip, 0.0022, 0.0006, 30, 2), 0, 0, 0.0002), ...studs, ...shell, crown, ...rays, moved(disc, sun.x, sun.y, sun.z)], 0.7), gold) // biome-ignore format: one thing
  put(leaf, one([moved(cast(arch(0.0066), 0.0032, 0.0009, 30), 0, 0, -0.0047)]), enamel)
  return { id: 'mirror', whole, stays: null, parts: { leaf } }
}

// The glass.

const CUTS = 10
/** Ten deep cuts round a heavy glass, each a blade's width at the foot and a point at the shoulder. */
function cutGlass(): THREE.BufferGeometry {
  const [round, tall] = [CUTS * 8, 18]
  const at: number[] = []
  const index: number[] = []
  const outside = (h: number) => (h < 0.3 ? 3.4 + h * 0.66 : 3.6 + ((h - 0.3) / 8.1) * 0.2)
  for (let j = 0; j <= tall; j++) {
    const h = 8.4 * (j / tall)
    for (let i = 0; i <= round; i++) {
      const a = (i / round) * TAU
      const off = Math.abs(((i / 8) % 1) - 0.5) * 2
      // The blade goes in between two ridges, and comes to a point where it leaves the glass.
      const shoulder = 5.6 - 2.1 * off ** 1.6
      const deep = 0.3 * (1 - off) * THREE.MathUtils.smoothstep(shoulder - h, 0, 0.9) * THREE.MathUtils.smoothstep(h, 0.35, 0.9) // biome-ignore format: one product
      const r = (outside(h) - deep) / 100
      at.push(Math.sin(a) * r, h / 100, Math.cos(a) * r)
      if (j === tall || i === round) continue
      const n = j * (round + 1) + i
      index.push(n, n + 1, n + round + 2, n, n + round + 2, n + round + 1)
    }
  }
  const wall = new THREE.BufferGeometry()
  wall.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  wall.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2),
  )
  wall.setIndex(index)
  // The rim, the inside of it, and a thick clear floor with a star cut in the bottom.
  const inside = turn([[3.8, 8.4], [3.72, 8.52], [3.56, 8.5], [3.5, 8.36], [3.34, 1.7], [3.1, 1.45], [0, 1.4]], 40) // biome-ignore format: an outline
  const star = Array.from({ length: 16 }, (_, i) => {
    const ray = new THREE.Shape()
    ray.moveTo(0.002, 0)
    ray.lineTo(0.02, -0.0021)
    ray.lineTo(0.031, 0)
    ray.lineTo(0.02, 0.0021)
    return cast(ray, 0.0016, 0.0006, 2, 1).rotateX(-PI / 2).rotateY((i / 16) * TAU).translate(0, 0.0015, 0) // biome-ignore format: one thing
  })
  return one([wall, inside, ...star], 0.35)
}

/** A block of clear ice, its corners melted and its middle a little cloudy. */
function iceBlock(): THREE.BufferGeometry {
  const block = new THREE.BoxGeometry(0.031, 0.029, 0.031, 5, 5, 5)
  const at = block.getAttribute('position')
  const p = V(0, 0, 0)
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i)
    const box = p.clone().clamp(V(-0.0105, -0.0098, -0.0105), V(0.0105, 0.0098, 0.0105))
    p.sub(box).setLength(0.0048).add(box)
    const lump = 1 + 0.025 * Math.sin(p.x * 310 + p.y * 170) * Math.cos(p.z * 260)
    at.setXYZ(i, p.x * lump, p.y * lump, p.z * lump)
  }
  return one([block], 0.45)
}

function makeBourbon(): Made {
  const whole = makeDrink('tumbler')
  const [vessel, drink, ice] = whole.children as [THREE.Mesh, THREE.Mesh, THREE.Mesh]
  vessel.geometry.dispose()
  vessel.geometry = cutGlass()
  vessel.material = ours().crystal
  vessel.castShadow = false
  // Over the drink and the ice in it, always.
  vessel.renderOrder = 3
  const amber = drink.material as THREE.MeshStandardMaterial
  amber.color.set('#a85a14')
  amber.opacity = 0.9
  amber.roughness = 0.08
  amber.emissive.set('#c4590a')
  amber.emissiveIntensity = 0.2
  drink.renderOrder = 1
  ice.geometry.dispose()
  ice.geometry = iceBlock()
  const clear = ice.material as THREE.MeshStandardMaterial
  clear.color.set('#f3dfbd')
  clear.opacity = 0.6
  clear.roughness = 0.12
  ice.renderOrder = 2
  ice.position.set(0.003, 0.0375, -0.003)
  const stays = new THREE.Group()
  // A silver coaster, so that it does not stand on somebody else's leather.
  const coaster = turn([[0, 0.02], [3.9, 0.02], [4.1, 0.35], [4.35, 0.42], [4.5, 0.3], [4.5, 0], [4.45, -0.7], [4.2, -1.2]], 48) // biome-ignore format: an outline
  const beads = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * TAU
    return ball(0.0014, Math.cos(a) * 0.0433, 0.0043, Math.sin(a) * 0.0433, 6, 4)
  })
  put(stays, one([coaster, ...beads], 0.6), ours().gold)
  return { id: 'bourbon', whole, stays, parts: { ice, drink } }
}

// The watch.

export const WATCH = { r: 0.032, rest: 17, open: 115 }
const NUMERALS = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
function dial(g: CanvasRenderingContext2D, size: number) {
  const c = size / 2
  const white = g.createRadialGradient(c, c, 0, c, c, c)
  white.addColorStop(0, '#fbf6ea')
  white.addColorStop(0.85, '#f3ead6')
  white.addColorStop(1, '#ddcfb2')
  g.fillStyle = white
  g.fillRect(0, 0, size, size)
  g.strokeStyle = g.fillStyle = '#17120f'
  const ticks = (x: number, y: number, r: number, n: number, long: number, wide: number, every: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      const big = i % every === 0
      g.lineWidth = wide * (big ? 2.4 : 1)
      g.beginPath()
      g.moveTo(x + Math.sin(a) * r, y - Math.cos(a) * r)
      g.lineTo(x + Math.sin(a) * (r - long * (big ? 1.5 : 1)), y - Math.cos(a) * (r - long * (big ? 1.5 : 1)))
      g.stroke()
    }
  } // biome-ignore format: a face
  ticks(c, c, c * 0.95, 60, c * 0.045, size / 330, 5)
  g.lineWidth = size / 420
  for (const r of [0.952, 0.9]) {
    g.beginPath()
    g.arc(c, c, c * r, 0, TAU)
    g.stroke()
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  NUMERALS.forEach((n, i) => {
    if (i === 6) return
    const a = (i / 12) * TAU
    g.save()
    g.translate(c + Math.sin(a) * c * 0.735, c - Math.cos(a) * c * 0.735)
    g.rotate(i > 3 && i < 9 ? a + PI : a)
    g.scale(0.78, 1)
    g.font = `600 ${size * 0.125}px Georgia, 'Times New Roman', serif`
    g.fillText(n, 0, 0)
    g.restore()
  })
  // The seconds have a small dial of their own, sunk a little.
  const y = c * 1.5
  g.fillStyle = 'rgba(120,96,60,0.13)'
  g.beginPath()
  g.arc(c, y, c * 0.31, 0, TAU)
  g.fill()
  ticks(c, y, c * 0.29, 60, c * 0.03, size / 700, 5)
  g.fillStyle = '#17120f'
  g.font = `italic ${size * 0.045}px Georgia, serif`
  g.fillText('Night Train', c, c * 0.68)
}

/** A hand of a watch pointing up the dial: a thin stem, a spade, and a boss at the pin. */
function pointer(long: number, wide: number, spade: number): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(-wide * 0.5, -long * 0.16)
  s.lineTo(wide * 0.5, -long * 0.16)
  s.lineTo(wide * 0.55, long * 0.6)
  if (spade > 0) {
    s.bezierCurveTo(spade, long * 0.58, spade * 1.1, long * 0.74, wide * 0.45, long * 0.82)
    s.lineTo(0, long)
    s.lineTo(-wide * 0.45, long * 0.82)
    s.bezierCurveTo(-spade * 1.1, long * 0.74, -spade, long * 0.58, -wide * 0.55, long * 0.6)
  } else {
    s.lineTo(0, long)
    s.lineTo(-wide * 0.55, long * 0.6)
  }
  const boss = new THREE.CylinderGeometry(wide * 1.5, wide * 1.5, 0.0006, 14).rotateX(PI / 2).translate(0, 0, 0.0003) // biome-ignore format: one thing
  return one([cast(s, 0.0005, 0.00012, 6, 1), boss])
}

/** Links along a line: every other one stood on its edge, as they hang in each other. */
function chainOf(points: readonly THREE.Vector3[], links: number): THREE.BufferGeometry {
  const line = new THREE.CatmullRomCurve3([...points])
  const [m, x, y, z] = [new THREE.Matrix4(), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]
  return mergeGeometries(
    Array.from({ length: links }, (_, i) => {
      const k = (i + 0.5) / links
      line.getTangentAt(k, x)
      y.set(0, 1, 0).addScaledVector(x, -x.y).normalize()
      z.crossVectors(x, y)
      if (i % 2 === 1) [y.x, y.y, y.z, z.x, z.y, z.z] = [z.x, z.y, z.z, -y.x, -y.y, -y.z]
      m.makeBasis(x, y, z).setPosition(line.getPointAt(k))
      return new THREE.TorusGeometry(0.0021, 0.00062, 6, 12).scale(1.5, 0.95, 1).applyMatrix4(m)
    }),
  ) as THREE.BufferGeometry
}

function makeWatch(): Made {
  const { gilt: gold, chased: engraved, blued, leather } = ours()
  const { r } = WATCH
  const whole = new THREE.Group()
  // On its back on a sloping pad, the twelve away from its owner: y is up out of its face.
  const body = new THREE.Group()
  whole.add(body)
  const cm = r * 100
  const shell = turn([[0, 0], [cm * 0.62, 0.02], [cm * 0.88, 0.16], [cm * 0.965, 0.34]], 64) // biome-ignore format: an outline
  // A milled edge, like a coin's.
  const mill = new THREE.CylinderGeometry(1, 1, 0.0042, 192, 1, true)
  const at = mill.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const a = Math.atan2(at.getX(i), at.getZ(i))
    const q = r * (i % 2 === 0 ? 1 : 0.975)
    at.setXYZ(i, Math.sin(a) * q, at.getY(i) + 0.0054, Math.cos(a) * q)
  }
  const bezel = turn([[cm * 0.965, 0.33], [cm * 1.012, 0.36], [cm * 1.0, 0.42]], 64) // biome-ignore format: an outline
  const rim = turn([[cm * 1.0, 0.74], [cm * 1.012, 0.79], [cm * 0.985, 0.9], [cm * 0.92, 1.0], [cm * 0.855, 0.98], [cm * 0.835, 0.84]], 64) // biome-ignore format: an outline
  // The crown at three, a bow round it, and the hinge at twelve.
  const pendant = turn([[0, 0], [0.3, 0], [0.3, 0.26], [0.2, 0.32], [0.2, 0.46], [0, 0.46]], 16) // biome-ignore format: an outline
  const bow = new THREE.TorusGeometry(0.0066, 0.00095, 8, 28).rotateX(PI / 2).translate(0, 0.0102, 0) // biome-ignore format: one thing
  const aside = (g: THREE.BufferGeometry) => g.rotateZ(PI / 2).translate(-r + 0.0006, 0.0055, 0)
  const hinge = moved(new THREE.CylinderGeometry(0.0013, 0.0013, 0.014, 12).rotateZ(PI / 2), 0, 0.0088, r + 0.0008) // biome-ignore format: one thing
  put(
    body,
    one([shell, mill, bezel, rim, aside(pendant), aside(bow.rotateX(0)), hinge], 0.35),
    gold,
  )
  const crown = new THREE.Group()
  crown.position.set(-r - 0.0052, 0.0055, 0)
  const knob = new THREE.CylinderGeometry(0.0033, 0.0033, 0.0036, 40, 1)
  const ka = knob.getAttribute('position')
  for (let i = 0; i < ka.count; i++) {
    const q = Math.hypot(ka.getX(i), ka.getZ(i)) > 0.003 && i % 2 === 1 ? 0.9 : 1
    ka.setX(i, ka.getX(i) * q)
    ka.setZ(i, ka.getZ(i) * q)
  }
  put(crown, one([knob.rotateZ(PI / 2)], 0.3), gold)
  body.add(crown)

  const paper = drawn(1024, dial)
  if (paper !== null) paper.colorSpace = THREE.SRGBColorSpace
  // Keep the lamp on the bevel and off the printed face.
  const face = new THREE.MeshBasicMaterial({ color: '#e3e5e7', map: paper })
  // Laid with its twelve toward +Z, as its owner reads it from behind.
  const disc = new THREE.CircleGeometry(r * 0.845, 56).rotateZ(PI).rotateX(-PI / 2)
  put(body, moved(disc, 0, 0.0078, 0), face).castShadow = false
  const hands = (['hour', 'minute', 'second'] as const).map((name, i) => {
    const pin = new THREE.Group()
    pin.name = name
    const small = name === 'second'
    pin.position.set(0, 0.0081 + (small ? 0 : i * 0.0006 + 0.0003), small ? -r * 0.845 * 0.5 : 0)
    const shape = small ? pointer(0.0072, 0.0006, 0) : name === 'hour' ? pointer(0.0145, 0.0014, 0.0036) : pointer(0.0222, 0.0011, 0.0026) // biome-ignore format: three hands
    // Flat on the dial, pointing at the twelve.
    put(pin, shape.rotateX(PI / 2).scale(-1, -1, 1), blued).castShadow = false
    body.add(pin)
    return pin
  }) as [THREE.Group, THREE.Group, THREE.Group]

  const lid = new THREE.Group()
  lid.position.set(0, 0.0098, r + 0.0008)
  const cover = turn([[cm * 0.8, 0.12], [cm * 0.93, 0.05], [cm * 0.95, 0], [cm * 0.985, -0.02], [cm * 0.97, 0.05], [cm * 0.82, 0.24], [cm * 0.5, 0.38], [0, 0.42]], 64) // biome-ignore format: an outline
  put(lid, moved(one([cover], 0.5, 0.03), 0, 0, -r - 0.0008), engraved)
  // Inside it: a plain polished plate with a ring round it, where somebody's initials would be.
  const plate = turn([[0, 0.17], [cm * 0.66, 0.155], [cm * 0.68, 0.09], [cm * 0.7, 0.15], [cm * 0.77, 0.15], [cm * 0.8, 0.045], [cm * 0.84, 0.1]], 48) // biome-ignore format: an outline
  put(lid, moved(one([plate], 0.5), 0, 0, -r - 0.0008), ours().lining)
  body.add(lid)

  body.rotation.x = -WATCH.rest * RAD
  body.position.set(0, 0.0148, 0)
  const stays = new THREE.Group()
  const pad = new THREE.CylinderGeometry(0.0375, 0.0405, 0.02, 40, 3)
  const pa = pad.getAttribute('position')
  for (let i = 0; i < pa.count; i++)
    if (pa.getY(i) > 0) pa.setY(i, 0.0012 + 0.0125 + pa.getZ(i) * Math.tan(WATCH.rest * RAD) - 0.001)
    else if (pa.getY(i) < -0.005) pa.setY(i, -0.011)
    else pa.setY(i, pa.getY(i) > -0.004 ? 0.0012 + (0.0125 + pa.getZ(i) * Math.tan(WATCH.rest * RAD)) * 0.5 : -0.002) // biome-ignore format: a wedge
  put(stays, one([pad], 0.5), leather)
  // Its chain, in a loose curve before it, with a bar at the end.
  const round = (a: number, q: number, y = 0.0015) => V(-Math.cos(a) * q, y, -Math.sin(a) * q)
  const run = [V(-r - 0.0115, 0.0075, 0.001), V(-0.0475, 0.0025, -0.006), ...[0.35, 0.75, 1.15, 1.55, 1.95].map((a, i) => round(a, 0.0475 + 0.002 * Math.sin(i * 2.1)))] // biome-ignore format: a line
  const chain = new THREE.Group()
  const bar = new THREE.CylinderGeometry(0.001, 0.001, 0.017, 10).rotateZ(PI / 2).rotateY(-0.5).translate(0.0205, 0.0016, -0.0455) // biome-ignore format: one thing
  chain.position.set(-r - 0.0115, 0.0075, 0.001)
  put(chain, one([chainOf(run, 27), bar], 0.7), gold)
    .position.copy(chain.position)
    .negate()
  whole.add(chain)
  return { id: 'pocket-watch', whole, stays, parts: { body, lid, crown, chain, hour: hands[0], minute: hands[1], second: hands[2] } } // biome-ignore format: its parts
}

// The pistol: a jeweller's piece, kept with its muzzle in a cup.

/** How high the muzzle is in the cup, how long the barrels are from there, and how far each is from the middle. */
export const ARGUMENT = { cup: 0.0165, barrel: 0.05, apart: 0.0066, bore: 0.0058 }

function makePistol(): Made {
  const { gilt: gold, chased: engraved, brass, ivory, walnut, dark } = ours()
  const { cup, barrel, apart, bore } = ARGUMENT
  const stays = new THREE.Group()
  const base = turn([[0, -0.6], [4.4, -0.6], [4.6, 0.1], [4.6, 0.45], [4.45, 0.62], [4.2, 0.7], [4.05, 0.92], [3.7, 1.1], [0, 1.12]], 64) // biome-ignore format: an outline
  put(stays, one([base], 0.5), walnut)
  const socket = turn([[2.75, 1.1], [2.5, 1.3], [1.9, 1.45], [1.6, 1.8], [1.68, 1.9], [1.6, 2], [1.64, 2.6], [1.74, 2.8], [1.76, 3], [1.62, 3.05], [1.52, 2.9], [1.42, 1.25], [0, 1.25]], 40) // biome-ignore format: an outline
  const pearls = Array.from({ length: 52 }, (_, i) => {
    const a = (i / 52) * TAU
    return ball(0.0013, Math.cos(a) * 0.0408, 0.0083, Math.sin(a) * 0.0408, 6, 4)
  })
  put(stays, one([socket, ...pearls], 0.6), brass)

  // Everything of it points straight down, and the grip goes off to its owner's left, above.
  const whole = new THREE.Group()
  const lift = new THREE.Group()
  lift.position.y = cup
  whole.add(lift)
  const tube = (x: number) => [
    turn([[bore * 62, 0], [bore * 88, 0], [bore * 104, 0.12], [bore * 104, 0.42], [bore * 96, 0.52], [bore * 98, 2.4], [bore * 106, 2.5], [bore * 106, 2.75], [bore * 100, 2.85], [bore * 104, barrel * 100]], 28).translate(x, 0, 0), // biome-ignore format: an outline
  ]
  const rib = moved(new THREE.BoxGeometry(0.0034, barrel, 0.0082), 0, barrel / 2, 0)
  put(lift, one([...tube(-apart), ...tube(apart), rib], 0.5, 0.026), engraved)
  const bores = [-apart, apart].flatMap((x) => [
    new THREE.CircleGeometry(bore * 0.63, 20).rotateX(PI / 2).translate(x, 0.0006, 0),
    new THREE.CircleGeometry(bore * 0.66, 20).rotateX(-PI / 2).translate(x, barrel + 0.0002, 0),
  ])
  put(lift, one(bores), dark).castShadow = false
  const rings = [-apart, apart].map((x) => new THREE.TorusGeometry(bore * 0.78, 0.0007, 6, 24).rotateX(PI / 2).translate(x, barrel, 0)) // biome-ignore format: one thing
  const bead = ball(0.0014, -apart - bore - 0.0006, 0.004, 0, 8, 6)
  put(lift, one([...rings, bead], 0.6), gold)

  // The frame turns on a pin at the shoulder of the barrels, so that it opens and they stay as they are.
  const frame = new THREE.Group()
  const pin = V(-apart - 0.0045, barrel, 0)
  frame.position.copy(pin)
  lift.add(frame)
  const inPin = (g: THREE.BufferGeometry) => g.translate(-pin.x, -pin.y, 0)
  const side = new THREE.Shape()
  const y0 = barrel + 0.0004
  side.moveTo(-0.0128, y0)
  side.lineTo(0.0134, y0)
  side.lineTo(0.0142, y0 + 0.008)
  side.quadraticCurveTo(0.0225, y0 + 0.0115, 0.026, y0 + 0.021)
  side.lineTo(0.0165, y0 + 0.0315)
  side.quadraticCurveTo(0.008, y0 + 0.0262, -0.001, y0 + 0.0245)
  side.quadraticCurveTo(-0.0112, y0 + 0.0215, -0.0128, y0 + 0.012)
  const thick = 0.0138
  put(
    frame,
    inPin(one([moved(cast(side, thick, 0.0026, 14, 3), 0, 0, -thick / 2)], 0.55, 0.021)),
    engraved,
  )
  // Flat ivory panels flare a little at the heel.
  const grip = new THREE.Shape()
  grip.moveTo(0.025, y0 + 0.0205)
  grip.lineTo(0.036, y0 + 0.0315)
  grip.lineTo(0.047, y0 + 0.049)
  grip.lineTo(0.033, y0 + 0.056)
  grip.lineTo(0.026, y0 + 0.04)
  grip.lineTo(0.016, y0 + 0.0305)
  const full = 0.0128
  put(frame, inPin(one([moved(cast(grip, full, 0.0023, 2, 1), 0, 0, -full / 2)], 0.25)), ivory)
  // A cap on the butt, two screws, the hammer, and the guard with its little trigger.
  const trim: THREE.BufferGeometry[] = []
  const cap = turn([[0, -0.18], [0.89, -0.18], [0.96, -0.1], [0.96, 0.12], [0.88, 0.21], [0.58, 0.26], [0, 0.27]], 10) // biome-ignore format: an outline
  trim.push(
    cap
      .scale(1, 1, 0.82)
      .rotateZ(-Math.atan(0.5))
      .translate(0.04, y0 + 0.053, 0),
  )
  for (const z of [-1, 1]) {
    trim.push(moved(new THREE.SphereGeometry(0.0021, 14, 8).scale(1, 1, 0.42), 0.0325, y0 + 0.0385, z * (full / 2 - 0.0002))) // biome-ignore format: a screw
    trim.push(moved(new THREE.SphereGeometry(0.0026, 14, 8).scale(1, 1, 0.45), -0.0082, y0 + 0.0052, z * (thick / 2 + 0.0002))) // biome-ignore format: a pin
  }
  const hammer = new THREE.Shape()
  hammer.moveTo(-0.0055, y0 + 0.0215)
  hammer.lineTo(0.0035, y0 + 0.0245)
  hammer.quadraticCurveTo(0.0015, y0 + 0.031, -0.0055, y0 + 0.0345)
  hammer.quadraticCurveTo(-0.0105, y0 + 0.036, -0.0125, y0 + 0.0325)
  hammer.quadraticCurveTo(-0.0068, y0 + 0.0305, -0.0055, y0 + 0.0215)
  trim.push(moved(cast(hammer, 0.0052, 0.001, 10, 2), 0, 0, -0.0026))
  const bowed = [[0.0142, 0.003], [0.021, 0.0004], [0.0275, 0.003], [0.0295, 0.0095], [0.0262, 0.0165], [0.0245, 0.0185]] as const // biome-ignore format: a line
  trim.push(
    wire(
      bowed.map(([x, y]) => V(x, y0 + y, 0)),
      0.0011,
      22,
      8,
    ),
  )
  trim.push(
    wire(
      [V(0.0168, y0 + 0.0098, 0), V(0.0195, y0 + 0.0082, 0), V(0.0212, y0 + 0.0048, 0)],
      0.001,
      8,
      6,
    ),
  )
  put(frame, inPin(one(trim, 0.7)), gold)
  return { id: 'pistol', whole, stays, parts: { lift, frame } }
}

export function makeKeepsake(id: KeepsakeId): Made {
  if (id === 'mirror') return makeMirror()
  if (id === 'bourbon') return makeBourbon()
  if (id === 'pocket-watch') return makeWatch()
  return makePistol()
}

/** Lets go of what was made for one of them. What they are all made of is kept. */
export function dropKeepsake(made: Made): void {
  const kept = new Set<THREE.Material>([...SHARED, ...Object.values(ours())])
  for (const root of [made.whole, made.stays])
    root?.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.geometry.dispose()
      const material = mesh.material as THREE.MeshStandardMaterial
      if (kept.has(material)) return
      material.map?.dispose()
      material.dispose()
    })
}

/** Where the hands of a watch are at a time of day, in turns: the hour's, the minute's, and the second's, which steps. */
export function handsAt(day: Date): readonly [hour: number, minute: number, second: number] {
  const [h, m, s] = [day.getHours(), day.getMinutes(), day.getSeconds()]
  // It goes past where it is meant to stop, and comes back: a tick, and not a slide.
  const since = day.getMilliseconds() / 1000
  const tick = since < 0.12 ? Math.sin((since / 0.12) * PI) * 0.22 * (1 - since / 0.12) : 0
  return [((h % 12) + m / 60 + s / 3600) / 12, (m + s / 60) / 60, (s + tick) / 60]
}

/** Puts every part of one where it is at a moment. `now` is the room's clock and `day` the real one. */
export function live(made: Made, by: Moved, now: number, day: Date): void {
  const { parts } = made
  if (made.id === 'pocket-watch') {
    const [hour, minute, second] = handsAt(day)
    // Seen from above with the twelve away: clockwise is the way a clock goes.
    parts.hour?.rotation.set(0, -hour * TAU, 0)
    parts.minute?.rotation.set(0, -minute * TAU, 0)
    parts.second?.rotation.set(0, -second * TAU, 0)
    parts.lid?.rotation.set(WATCH.open * RAD * (1 - by.lid), 0, 0)
    parts.crown?.rotation.set(by.crown * TAU, 0, 0)
  } else if (made.id === 'pistol') {
    const round = by.spin * TAU
    made.stays?.rotation.set(0, TOWARD + round, 0)
    parts.frame?.rotation.set(0, 0, by.open)
  } else if (made.id === 'bourbon') {
    const ice = parts.ice
    if (ice === undefined) return
    const around = by.round * TAU
    ice.position.set(0.003 + 0.004 * by.stir * Math.sin(around), 0.0375 + 0.0008 * Math.sin(now * 1.7), -0.003 + 0.004 * by.stir * Math.cos(around)) // biome-ignore format: a place
    ice.rotation.set(0.12 + 0.05 * Math.sin(now * 0.8), now * 0.05 + around / 3, 0.09)
    parts.drink?.rotation.set(
      0.045 * by.stir * Math.cos(around),
      0,
      0.045 * by.stir * Math.sin(around),
    )
  }
}

// Which of them the viewer has by them.

const KEY = 'river.keepsake'
let kept: KeepsakeId | null | undefined
const listeners = new Set<() => void>()
export function keepsake(): KeepsakeId | null {
  if (kept !== undefined) return kept
  if (typeof window === 'undefined') return null
  kept = process.env.NODE_ENV === 'development' ? 'mirror' : null
  try {
    const saved = window.localStorage.getItem(KEY)
    if (saved === 'none') kept = null
    else if (saved !== null) kept = KEEPSAKES.find((id) => id === saved) ?? kept
  } catch {
    // The choice lasts for this visit only.
  }
  return kept
}
export function keep(id: KeepsakeId | null): void {
  const changed = kept !== id
  kept = id
  try {
    window.localStorage.setItem(KEY, id ?? 'none')
  } catch {
    // A private window can refuse storage.
  }
  if (changed) for (const listener of listeners) listener()
}
export const onKeep = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
