import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { PATRONS } from './bar'
import { CAST_IDS, type Drink, STYLISED_CAST } from './cast'
import { hold, holding, LIES, lipsOf } from './held'
import { partFingers } from './held-hand'
import {
  type Beat,
  GESTURES,
  type Keys,
  type Manner,
  type Pose,
  poseAt,
  type Stand,
} from './motion'
import { CIGAR, HOLD, laidIn } from './props'
import { applyPose, createRig, RAIL } from './rig'

/** The outside of each thing, from its foot to its rim: how far out, and how high, in centimetres. */
const OUTSIDE: Readonly<Record<Exclude<Drink, 'cigar'>, readonly (readonly [number, number])[]>> = {
  tumbler: [[0, 0], [3.4, 0], [3.6, 0.3], [3.8, 8.4], [0, 8.4]],
  martini: [[0, 0], [3.6, 0], [3.6, 0.3], [0.4, 0.6], [0.35, 9], [5.4, 15], [0, 15]],
  flute: [[0, 0], [3.2, 0], [3.2, 0.3], [0.35, 0.6], [0.3, 9], [2.3, 13], [2.6, 21], [0, 21]],
  cup: [[0, 0], [2.6, 0], [3.1, 0.6], [3.4, 4], [3.65, 7.8], [3.57, 8], [0, 8]],
  tea: [[0, 0.9], [2.4, 0.9], [2.6, 1.3], [4.3, 4], [4.8, 6.2], [0, 6.2]],
} // biome-ignore format: a table

/** How far a point is from the outside of a thing, less than nothing within it, in metres. */
function away(kind: Drink, point: THREE.Vector3): number {
  if (kind === 'cigar') {
    const across = Math.hypot(point.x, point.y) - 0.0072
    return Math.max(across, -CIGAR.mouth - point.z, point.z - CIGAR.lit)
  }
  const line = OUTSIDE[kind]
  const [r, h] = [Math.hypot(point.x, point.z) * 100, point.y * 100]
  let [nearest, within] = [Number.POSITIVE_INFINITY, false]
  line.forEach(([bx, by], i) => {
    const [ax, ay] = line.at(i - 1) as readonly [number, number]
    const [ex, ey] = [bx - ax, by - ay]
    if (ax > 0 || bx > 0) {
      const along = ((r - ax) * ex + (h - ay) * ey) / (ex * ex + ey * ey)
      const k = Math.min(1, Math.max(0, along))
      nearest = Math.min(nearest, Math.hypot(r - ax - ex * k, h - ay - ey * k))
    }
    if (ay > h !== by > h && r < (ex * (h - ay)) / ey + ax) within = !within
  })
  return (within ? -nearest : nearest) / 100
}

interface Sitter {
  id: string
  kind: Drink
  manner: Manner
  keys?: Keys
}
const EVERYBODY: readonly Sitter[] = [
  ...CAST_IDS.flatMap((id) => {
    const { drink, manner } = STYLISED_CAST[id]
    return drink === undefined ? [] : [{ id, kind: drink, manner }]
  }),
  ...PATRONS.map(({ id, carries, manner, has }) => ({ id, kind: carries, manner, keys: has })),
]
const who = (id: string) => EVERYBODY.find((one) => one.id === id) as Sitter

async function seated({ id, kind, manner, keys }: Sitter) {
  const file = readFileSync(
    `${process.cwd().replace(/[\\/]apps[\\/]web$/, '')}/apps/web/public${STYLISED_CAST[id as keyof typeof STYLISED_CAST].asset}`,
  )
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const scene = (await loader.parseAsync(buffer as ArrayBuffer, '')).scene
  const rig = createRig(scene)
  const body = scene.getObjectByName(`${id}_body`) as THREE.SkinnedMesh
  if (kind === 'cigar') body.geometry = partFingers(body, rig)
  const bones = body.geometry.getAttribute('skinIndex')
  const weights = body.geometry.getAttribute('skinWeight')
  const hand: number[] = []
  for (let i = 0; i < bones.count; i++) {
    let own = 0
    for (let k = 0; k < 4; k++) {
      const name = body.skeleton.bones[bones.getComponent(i, k)]?.name ?? ''
      if (/^(hand|(thumb|index|middle|ring|pinky)\d)_r$/.test(name))
        own += weights.getComponent(i, k)
    }
    if (own > 0.5) hand.push(i)
  }
  const has = holding(rig, kind, id)
  const place = new THREE.Vector3(-0.38, RAIL.top + 0.002, 0.4)
  const laid = new THREE.Quaternion()
  if (kind === 'cigar') {
    const from = new THREE.Vector3()
    laidIn(LIES, laid, from)
    place.add(from)
  }
  const thing = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
  const wrist = new THREE.Vector3()
  const point = new THREE.Vector3()
  const back = new THREE.Quaternion()
  const still: Manner = { ...manner, habits: [], attitudes: [] }
  return {
    has,
    thing,
    wrist,
    rig,
    /** Puts them as they are at a moment, and says how. */
    at(t: number, beats: readonly Beat[], stands: readonly Stand[] = [], as = still): Pose {
      const pose = poseAt(as, beats, [], t, stands)
      if (keys !== undefined) pose.reach = pose.hold = pose.lift = 1
      applyPose(rig, pose)
      hold(rig, pose, has, place, laid, thing)
      scene.updateMatrixWorld(true)
      rig.arms.r.hand.getWorldPosition(wrist)
      return pose
    },
    /** How far the hand is clear of the thing, or how deep it is in it. */
    clear(): number {
      let least = Number.POSITIVE_INFINITY
      back.copy(thing.quaternion).invert()
      for (const i of hand) {
        body.getVertexPosition(i, point).applyMatrix4(body.matrixWorld)
        least = Math.min(least, away(kind, point.sub(thing.position).applyQuaternion(back)))
      }
      return least
    },
  }
}

const STANDS: readonly Stand[] = [{ up: -1e6, down: Number.POSITIVE_INFINITY }]
const lasts = (keys: Keys) => keys.at(-1)?.[0] ?? 0

describe('a hand on a glass or a cigar', () => {
  it('never goes into it, from first to last', { timeout: 240_000 }, async () => {
    for (const one of EVERYBODY) {
      const sitter = await seated(one)
      const gesture = one.kind === 'cigar' ? 'draw' : 'sip'
      const keys = one.keys ?? GESTURES[gesture]
      const beats: Beat[] = [{ at: 0, gesture, keys }]
      const length = lasts(keys) / one.manner.tempo
      for (let k = 0; k < 30; k++) {
        const pose = sitter.at((length * k) / 30, beats, one.keys === undefined ? [] : STANDS)
        // Fingers brush a stem as they close on it; once closed they are on it and not in it.
        const deep = pose.hold === 1 ? 0.002 : 0.004
        expect(sitter.clear(), `${one.id} at ${k} of 30`).toBeGreaterThan(-deep)
      }
    }
  })

  it('takes it all the way to the lips', { timeout: 60_000 }, async () => {
    for (const one of EVERYBODY) {
      const sitter = await seated(one)
      const gesture = one.kind === 'cigar' ? 'draw' : 'sip'
      const keys = one.keys ?? GESTURES[gesture]
      const full = keys.find(([, values]) => values.tip === 1)?.[0] ?? 0
      sitter.at(
        (full + 0.1) / one.manner.tempo,
        [{ at: 0, gesture, keys }],
        one.keys === undefined ? [] : STANDS,
      )
      const lips = lipsOf(sitter.rig, sitter.has.parting, new THREE.Vector3())
      lips.sub(sitter.thing.position).applyQuaternion(sitter.thing.quaternion.clone().invert())
      const short =
        one.kind === 'cigar'
          ? lips.distanceTo(new THREE.Vector3(0, 0, -CIGAR.mouth))
          : Math.hypot(Math.hypot(lips.x, lips.z) - HOLD[one.kind].lip, lips.y - HOLD[one.kind].rim)
      expect(short, one.id).toBeLessThan(0.012)
    }
  })

  it('has a glass by the side, the elbow low, from picking up to setting down', {
    timeout: 60_000,
  }, async () => {
    for (const one of EVERYBODY) {
      if (one.kind !== 'tumbler' && one.kind !== 'cup') continue
      const sitter = await seated(one)
      const keys = one.keys ?? GESTURES.sip
      const arm = sitter.rig.arms.r
      const [turn, back, up] = [new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()]
      const [shoulder, elbow] = [new THREE.Vector3(), new THREE.Vector3()]
      for (let k = 0; k < 40; k++) {
        const t = (lasts(keys) * k) / 40 / one.manner.tempo
        const pose = sitter.at(
          t,
          [{ at: 0, gesture: 'sip', keys }],
          one.keys === undefined ? [] : STANDS,
        )
        if (pose.hold < 1) continue
        // The back of the hand faces out from the glass, and never up over it.
        back.copy(arm.backAxis).applyQuaternion(arm.hand.getWorldQuaternion(turn))
        up.set(0, 1, 0).applyQuaternion(sitter.thing.quaternion)
        expect(Math.abs(back.dot(up)), `${one.id} at ${t.toFixed(1)}`).toBeLessThan(0.25)
        arm.upper.getWorldPosition(shoulder)
        arm.fore.getWorldPosition(elbow)
        const below = shoulder.y - elbow.y
        expect(below, `${one.id}'s elbow at ${t.toFixed(1)}`).toBeGreaterThan(0.045)
      }
    }
  })

  it('is neither dropped nor let into when the table calls', { timeout: 240_000 }, async () => {
    for (const id of ['okoro', 'rafa', 'samira', 'anton']) {
      const one = who(id)
      const sitter = await seated(one)
      const habit = one.kind === 'cigar' ? 'draw' : 'sip'
      const manner: Manner = { ...one.manner, habits: [habit], attitudes: [] }
      let start = 0
      while (poseAt(manner, [], [], start, []).reach === 0 && start < 200) start += 0.05
      for (const into of [0.4, 0.7, 0.75, 0.8, 0.9, 1.5, 2.6, 4, 5]) {
        const beats: Beat[] = [{ at: start + into, gesture: 'bet' }]
        const was = new THREE.Vector3()
        const thingWas = new THREE.Vector3()
        for (let k = 0; k < 560; k++) {
          sitter.at(start + into - 0.1 + k / 120, beats, [], manner)
          if (k > 0) {
            expect(sitter.wrist.distanceTo(was), `${id} hand, ${into}`).toBeLessThan(0.03)
            expect(sitter.thing.position.distanceTo(thingWas), `${id}, ${into}`).toBeLessThan(0.03)
          }
          was.copy(sitter.wrist)
          thingWas.copy(sitter.thing.position)
          if (k % 14 === 0)
            expect(sitter.clear(), `${id} called at ${into}, ${k} on`).toBeGreaterThan(-0.004)
        }
      }
    }
  })
})
