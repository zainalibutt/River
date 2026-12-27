'use client'

/**
 * The far corner of the carriage: a small table with a green lamp on it, somebody at patience and
 * somebody with a book. Once in each game the patience is cheated at, and she who is reading raps the
 * table without looking up. Like the two at the bar, they have nothing to do with the hand being played.
 */

import { useFrame } from '@react-three/fiber'
import {
  type RefObject,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Character, type Clock, type Grip } from './character'
import { coloured } from './instanced'
import { type Beat, type Channel, chance, type Keys, type Look, type Manner } from './motion'
import { OWN } from './wardrobe'

/** The middle of their table, and how high it is. */
export const CORNER = { x: -2.35, z: -1.2, top: 0.795, r: 0.215 }
const AWAY = 0.42
export const PLAYS = { x: CORNER.x, z: CORNER.z - AWAY, facing: 0 }
/** Beside it and turned from it, toward the room. */
export const READS = { x: -2.82, z: -1.32, facing: 0.22 }

/** One game, in seconds: a card at a time, the cheat, and the cards gathered in. */
export const GAME = 46
const EVERY = 4.3
const LAID = 6
/** When he looks round, has the card up, is caught, and puts it back; and when it is all gathered in. */
export const CHEAT = { looks: 26.6, takes: 29.4, raps: 31.8, back: 37, gathers: 42.4 } as const
/** Seconds into laying a card: when it leaves the pack, and when it is down. */
const [TAKEN, DOWN] = [0.62, 1.5]

const COLUMNS = 6
const PACK = { x: -0.115, z: -0.05 }
const spotOf = (column: number, row: number) => ({ x: -0.062 + column * 0.037, z: -0.075 + row * 0.021 }) // biome-ignore format: a place
/** Which column each card of a game goes on. */
const columnOf = (game: number, n: number) => Math.floor(chance(400 + game, n) * COLUMNS)
const CHEATED = { from: 2, to: 4 }

const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x))
  return k * k * (3 - 2 * k)
}

/** Laying the next one, out to its column. */
const lay = (column: number): Keys => {
  const x = 0.07 + column * 0.033
  return [
    [0, {}],
    [0.4, { rx: 0.03, ry: 0.012, rz: 0.03, rg: 0.35, hp: 6 }],
    [TAKEN, { rx: 0.03, ry: -0.004, rz: 0.03, rg: 0.9, hp: 7 }],
    [0.95, { rx: x * 0.7, ry: 0.05, rz: 0.03, rg: 0.9, rp: -8, hp: 9 }],
    [DOWN, { rx: x, ry: 0, rz: 0.05, rg: 0.8, hp: 10 }],
    [1.8, { rx: x, ry: 0.03, rz: 0.04, rg: 0.1, hp: 8 }],
    [2.5, {}],
  ]
}
const [taking, giving] = [0.07 + CHEATED.from * 0.033, 0.07 + CHEATED.to * 0.033]
const caught = CHEAT.raps - CHEAT.takes
const put = CHEAT.back - CHEAT.takes
/** Up with one that should have stayed where it was; and at the rap both hands go up, the card in one of them. */
const cheat: Keys = [
  [0, {}],
  [0.5, { rx: taking, ry: 0.01, rz: 0.04, rg: 0.4, lean: 5 }],
  [0.9, { rx: taking, ry: -0.004, rz: 0.04, rg: 0.9, lean: 7, tight: 0.4 }],
  [1.7, { rx: giving, ry: 0.06, rz: 0.04, rg: 0.9, lean: 7, tight: 0.5 }],
  [caught + 0.12, { rx: giving, ry: 0.05, rz: 0.04, rg: 0.9, lean: 7, tight: 0.5 }],
  [caught + 0.4, { rx: 0.05, ry: 0.25, rz: 0.03, rp: -46, rg: 0.9, lx: 0.15, ly: 0.25, lz: 0.06, lp: -46, lc: 0.05, lean: -5, shrug: 9, browUpL: 1, browUpR: 1, open: 0.25 }],
  [put - 2, { rx: 0.04, ry: 0.23, rz: 0.03, rp: -46, rg: 0.9, lx: 0.14, ly: 0.23, lz: 0.06, lp: -46, lc: 0.05, lean: -5, shrug: 7, browUpL: 0.8, browUpR: 0.8, hr: 6 }],
  [put - 1.1, { rx: 0.03, ry: 0.13, rz: 0.05, rg: 0.9, lean: 0, shrug: -3, frown: 0.5 }],
  [put, { rx: taking, ry: 0, rz: 0.04, rg: 0.8, lean: 4, shrug: -4, frown: 0.6, hp: 8 }],
  [put + 0.4, { rx: taking, ry: 0.03, rz: 0.03, rg: 0.1, shrug: -4, frown: 0.5 }],
  [put + 1.5, {}],
] // biome-ignore format: one key a line reads as a timeline
const gather: Keys = [
  [0, {}],
  [0.6, { rx: 0.16, ry: 0.01, rz: 0.1, rw: 30, rc: 0.1, lean: 5, hp: 8 }],
  [1.7, { rx: 0.02, ry: 0.005, rz: 0.04, rw: 20, rc: 0.2, lean: 2, hp: 5 }],
  [2.6, {}],
]
/** Two raps with the hand nearer to him, and a finger shaken at him. The book does not move, and nor do her eyes. */
const rap: Keys = [
  [0, {}],
  [0.3, { lx: 0.2, ly: 0.03, lz: 0, lc: 0.8, lg: 0 }],
  [0.42, { lx: 0.23, ly: -0.075, lz: 0.01, lc: 0.85, lg: 0 }],
  [0.58, { lx: 0.23, ly: 0, lz: 0.01, lc: 0.85, lg: 0 }],
  [0.7, { lx: 0.23, ly: -0.075, lz: 0.01, lc: 0.85, lg: 0 }],
  [1.2, { lx: 0.2, ly: 0.2, lz: 0.05, lc: 0.85, lp: -60, lg: 0 }],
  ...[0, 1, 2, 3, 4].map((n): [number, Partial<Record<Channel, number>>] => [
    1.5 + n * 0.26,
    { lx: n % 2 ? 0.16 : 0.25, ly: 0.2, lz: 0.05, lc: 0.85, lp: -60, lw: n % 2 ? 18 : -18 },
  ]),
  [3.4, {}],
]
const turnPage: Keys = [
  [0, {}],
  [0.45, { rx: 0.03, ry: 0.05, rz: 0.03, rg: 0.8 }],
  [0.95, { rx: 0.13, ry: 0.075, rz: 0.02, rg: 0.8, hy: 4 }],
  [1.3, { rx: 0.14, ry: 0.05, rz: 0.03, rg: 0.2, hy: 5 }],
  [2, {}],
]

const quiet = { tempo: 1, habits: [], habitEvery: 1e6 }
const HIS: Manner = { ...quiet, seed: 61, size: 0.7, blinkEvery: 4.2, breath: 5.4, posture: { tight: 0.2 } } // biome-ignore format: a person
const HERS: Manner = {
  ...quiet,
  seed: 62,
  size: 0.6,
  blinkEvery: 3.6,
  breath: 4.8,
  posture: { rx: 0.045, ry: 0.075, rz: -0.02, rw: 20, rr: 40, rg: 0.5, lx: -0.045, ly: 0.075, lz: -0.02, lw: -20, lr: -40, lg: 0.5, smileL: 0.05, smileR: 0.1 }, // biome-ignore format: a person
}

/** Everything the two of them do in one game. */
export function gameAt(game: number): { his: Part; hers: Part } {
  const from = game * GAME
  const his: Part = { beats: [], looks: [{ at: from, yaw: 6, pitch: 30 }] }
  const hers: Part = { beats: [], looks: [{ at: from, yaw: 0, pitch: 24 }] }
  for (let n = 0; n < LAID; n++) {
    const at = from + 1 + n * EVERY
    his.beats.push({ at, gesture: 'nod', keys: lay(columnOf(game, n)) })
    // The eyes go along the columns for somewhere to put the next.
    his.looks.push({ at: at + 2.5, yaw: -4, pitch: 30 }, { at: at + 3.4, yaw: 12, pitch: 31 })
    if (n % 3 === 1) hers.beats.push({ at: at + 2.7, gesture: 'nod', keys: turnPage })
  }
  const at = (t: number) => from + t
  his.looks.push(
    { at: at(CHEAT.looks), yaw: -58, pitch: 4 },
    { at: at(CHEAT.looks + 1.4), yaw: 42, pitch: 2 },
    { at: at(CHEAT.takes - 0.1), yaw: 8, pitch: 30 },
    { at: at(CHEAT.raps + 0.6), yaw: -62, pitch: 2 },
    { at: at(CHEAT.back - 1.2), yaw: 6, pitch: 30 },
  )
  his.beats.push({ at: at(CHEAT.takes), gesture: 'nod', keys: cheat })
  his.beats.push({ at: at(CHEAT.gathers), gesture: 'nod', keys: gather })
  hers.beats.push({ at: at(CHEAT.raps - 0.42), gesture: 'check', keys: rap })
  // Only when he has put it back does she look, and only for as long as it takes.
  hers.looks.push({ at: at(CHEAT.back + 1.6), yaw: 58, pitch: 4 })
  hers.looks.push({ at: at(CHEAT.back + 3), yaw: 0, pitch: 24 })
  hers.beats.push({ at: at(CHEAT.back + 4), gesture: 'nod', keys: turnPage })
  return { his, hers }
}
interface Part {
  beats: Beat[]
  looks: Look[]
}

/** Where she holds her book, before her. */
const BOOK = { out: 0.43, up: 0.985 }
const CARD = { w: 0.034, h: 0.05, thin: 0.0006 }
const PACKED = 14
/** The table, its lamp and the book, a colour a corner: one draw. */
function furniture(): THREE.BufferGeometry {
  const { x, z, top, r } = CORNER
  const all: THREE.BufferGeometry[] = []
  const put = (geometry: THREE.BufferGeometry, colour: string, glow = 0) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    flat.deleteAttribute('uv')
    const c = new THREE.Color(colour)
    const count = flat.getAttribute('position').count
    const [colours, lit] = [new Float32Array(count * 3), new Float32Array(count)]
    for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3)
    lit.fill(glow)
    flat.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    flat.setAttribute('glow', new THREE.BufferAttribute(lit, 1))
    all.push(flat)
  }
  put(new THREE.CylinderGeometry(r, r - 0.012, 0.026, 40).translate(x, top - 0.013, z), '#3a1c10')
  put(new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.002, 40).translate(x, top, z), '#12382a')
  put(new THREE.TorusGeometry(r - 0.002, 0.005, 8, 48).rotateX(Math.PI / 2).translate(x, top - 0.004, z), '#a87432') // biome-ignore format: the rim
  put(new THREE.CylinderGeometry(0.022, 0.03, top - 0.04, 14).translate(x, top / 2, z), '#2c150d')
  put(new THREE.CylinderGeometry(0.05, 0.16, 0.04, 24).translate(x, 0.02, z), '#2c150d')
  // The lamp stands clear of the cards, on the side away from her.
  const [lx, lz] = [x + 0.14, z + 0.1]
  put(new THREE.CylinderGeometry(0.034, 0.042, 0.014, 20).translate(lx, top + 0.007, lz), '#a87432')
  put(new THREE.CylinderGeometry(0.005, 0.005, 0.19, 8).translate(lx, top + 0.1, lz), '#a87432')
  const shade = new THREE.CylinderGeometry(0.03, 0.075, 0.062, 24, 1, true)
  put(shade.clone().translate(lx, top + 0.21, lz), '#14623a', 0.5)
  put(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 20).translate(lx, top + 0.242, lz), '#a87432')
  put(new THREE.SphereGeometry(0.021, 12, 10).translate(lx, top + 0.19, lz), '#ffd08a', 3)
  // Her book, open and leaning toward her, with its cover to the room.
  const book = new THREE.Matrix4()
    .makeTranslation(READS.x, 0, READS.z)
    .multiply(new THREE.Matrix4().makeRotationY(READS.facing - Math.PI / 2))
    .multiply(new THREE.Matrix4().makeTranslation(BOOK.out, BOOK.up, 0))
    .multiply(new THREE.Matrix4().makeRotationZ(-0.3))
  for (const side of [-1, 1]) {
    const leaf = new THREE.Matrix4().makeRotationX(side * 0.16)
    const page = (thick: number, w: number, h: number, out: number) =>
      new THREE.BoxGeometry(thick, h, w)
        .translate(out, 0, (side * w) / 2)
        .applyMatrix4(leaf)
        .applyMatrix4(book)
    put(page(0.004, 0.088, 0.135, 0.006), '#a02a34', 0.12)
    put(page(0.008, 0.082, 0.126, 0), '#d9c9a4')
  }
  return mergeGeometries(all)
}

const inTheirLight = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }) // biome-ignore format: one thing
inTheirLight.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;')
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;',
    )
}
inTheirLight.customProgramCacheKey = () => 'patience'

/** What the lamp lays on the cloth. */
function pool(): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(CORNER.r - 0.022, 40).rotateX(-Math.PI / 2)
  const at = geometry.getAttribute('position')
  const colours = new Float32Array(at.count * 3)
  const warm = new THREE.Color('#ffb45e')
  for (let i = 0; i < at.count; i++) {
    const k = 0.42 * Math.exp(-((at.getX(i) - 0.13) ** 2 + (at.getZ(i) + 0.09) ** 2) / 0.045)
    colours.set([warm.r * k, warm.g * k, warm.b * k], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry.translate(CORNER.x, CORNER.top + 0.0018, CORNER.z)
}

const red = new THREE.Color('#8c1d28')
const ivory = new THREE.Color('#efe4c8')

function Game({ clock, grip }: { clock: RefObject<Clock>; grip: Grip }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const at = useMemo(() => new THREE.Object3D(), [])
  useLayoutEffect(() => coloured(mesh.current), [])
  useFrame(() => {
    const cards = mesh.current
    if (cards === null) return
    const t = clock.current.now
    const game = Math.max(0, Math.floor(t / GAME))
    const s = t - game * GAME
    const swept = ease((s - CHEAT.gathers - 0.6) / 1.1)
    const pack = { x: CORNER.x + PACK.x, z: CORNER.z + PACK.z }
    let i = 0
    const put = (x: number, y: number, z: number, turn: number, tint: THREE.Color, tip = 0) => {
      at.position.set(x, y, z)
      at.rotation.set(tip, turn, 0)
      at.updateMatrix()
      cards.setMatrixAt(i, at.matrix)
      cards.setColorAt(i, tint)
      i++
    }
    for (let n = 0; n < PACKED; n++)
      put(pack.x, CORNER.top + 0.002 + n * 0.001, pack.z, 0.06 * (chance(9, n) - 0.5), red)
    // The first row is there from the start, and each one laid goes further down its column.
    const rows = Array.from({ length: COLUMNS }, () => 0)
    for (let n = -COLUMNS; n < LAID; n++) {
      const column = n < 0 ? n + COLUMNS : columnOf(game, n)
      const row = rows[column] ?? 0
      rows[column] = row + 1
      const since = n < 0 ? 99 : s - 1 - n * EVERY
      const spot = spotOf(column, row)
      let [x, z] = [CORNER.x + spot.x, CORNER.z + spot.z]
      let y = CORNER.top + 0.002 + row * 0.0011
      let tip = 0
      const carried =
        n < 0 ? 0 : ease((since - TAKEN) / 0.12) * (1 - ease((since - DOWN + 0.05) / 0.12))
      const isCheated = n === CHEATED.from - COLUMNS
      const held =
        isCheated || carried > 0
          ? isCheated
            ? ease((s - CHEAT.takes - 0.9) / 0.15) * (1 - ease((s - CHEAT.back) / 0.15))
            : carried
          : 0
      if (since < TAKEN) [x, y, z] = [pack.x, CORNER.top + 0.004, pack.z]
      if (held > 0) {
        const from = since < (TAKEN + DOWN) / 2 && !isCheated ? pack : { x, z }
        x = from.x + (grip.pinch.x - from.x) * held
        z = from.z + (grip.pinch.z + 0.012 - from.z) * held
        y += Math.max(0, grip.pinch.y - 0.006 - y) * held
        // Held up beside him it shows its face to the room.
        tip = (0.35 + 1.1 * ease((grip.pinch.y - CORNER.top - 0.08) / 0.15)) * held
      }
      x += (pack.x - x) * swept
      z += (pack.z - z) * swept
      put(x, y, z, 0.12 * (chance(10 + game, n + 9) - 0.5), since < TAKEN ? red : ivory, tip)
    }
    cards.instanceMatrix.needsUpdate = true
    if (cards.instanceColor) cards.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, PACKED + COLUMNS + LAID]}
      frustumCulled={false}
    >
      <boxGeometry args={[CARD.w, CARD.thin, CARD.h]} />
      <meshStandardMaterial roughness={0.6} />
    </instancedMesh>
  )
}

function Two({ clock }: { clock: RefObject<Clock> }) {
  const [game, setGame] = useState(0)
  const grip = useMemo<Grip>(
    () => ({ at: new THREE.Vector3(), under: 0, pinch: new THREE.Vector3(CORNER.x, 1, CORNER.z) }),
    [],
  )
  useFrame(() => {
    const now = Math.max(0, Math.floor(clock.current.now / GAME))
    if (now !== game) setGame(now)
  })
  const { his, hers } = useMemo(() => {
    const games = [game - 1, game, game + 1].map(gameAt)
    const all = (who: 'his' | 'hers'): Part => ({
      beats: games.flatMap((one) => one[who].beats),
      looks: games.flatMap((one) => one[who].looks),
    })
    return { his: all('his'), hers: all('hers') }
  }, [game])
  return (
    <>
      <Character
        id="avery"
        position={[PLAYS.x, 0, PLAYS.z]}
        facing={PLAYS.facing}
        clock={clock}
        beats={his.beats}
        looks={his.looks}
        manner={HIS}
        worn={HIM}
        hand={grip}
        drinkAt={null}
      />
      <Character
        id="quinn"
        position={[READS.x, 0, READS.z]}
        facing={READS.facing}
        clock={clock}
        beats={hers.beats}
        looks={hers.looks}
        manner={HERS}
        worn={HER}
        drinkAt={null}
      />
      <Game clock={clock} grip={grip} />
    </>
  )
}
const HIM = { ...OWN.avery, cut: 'slick', hair: 9, beard: 'full', eyes: 'halfmoon', outfit: 'waistcoat', jacket: 10, skin: 1 } as const // biome-ignore format: a person
const HER = { ...OWN.quinn, cut: 'bun', hair: 5, eyes: 'round', outfit: 'mandarin', jacket: 9, ears: 'pearls', skin: 6 } as const // biome-ignore format: a person

export function Patience({ clock }: { clock: RefObject<Clock> }) {
  const made = useMemo(() => ({ furniture: furniture(), pool: pool() }), [])
  useEffect(
    () => () => {
      made.furniture.dispose()
      made.pool.dispose()
    },
    [made],
  )
  return (
    <>
      <mesh geometry={made.furniture} material={inTheirLight} dispose={null} />
      <mesh geometry={made.pool} name="flat">
        <meshBasicMaterial
          vertexColors
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <Suspense fallback={null}>
        <Two clock={clock} />
      </Suspense>
    </>
  )
}
