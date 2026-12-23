import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, describe, expect, it } from 'vitest'
import { STYLISED_CAST, type StylisedId } from './cast'
import { RISES, walksOf } from './coming'
import { type Moving, movingAt, walkPose } from './coming-walk'
import { EngineTable } from './engine-table'
import { hold, holding, LIES } from './held'
import { LiveTable } from './live'
import { type Beat, type Manner, poseAt, type Stand } from './motion'
import { laidIn } from './props'
import { applyPose, createRig, RAIL, type Rig } from './rig'
import { arrange, banter, beatsFor, SEATS, standsFor } from './stage'
import { Memory } from './told'

const rigs = new Map<StylisedId, Rig>()
async function rigFor(id: StylisedId): Promise<Rig> {
  const had = rigs.get(id)
  if (had !== undefined) return had
  const file = readFileSync(
    `${process.cwd().replace(/[\\/]apps[\\/]web$/, '')}/apps/web/public${STYLISED_CAST[id].asset}`,
  )
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const rig = createRig((await loader.parseAsync(buffer as ArrayBuffer, '')).scene)
  rigs.set(id, rig)
  return rig
}

/** Somebody with something of theirs beside them, and where that and their hand are at a moment. */
async function keeper(id: StylisedId, drinkAt: { x: number; z: number }) {
  const { drink, manner } = STYLISED_CAST[id]
  if (drink === undefined) return null
  const rig = await rigFor(id)
  const has = holding(rig, drink, id)
  const place = new THREE.Vector3(drinkAt.x, RAIL.top + 0.002, drinkAt.z)
  const laid = new THREE.Quaternion()
  if (drink === 'cigar') {
    const from = new THREE.Vector3()
    laidIn(LIES, laid, from)
    place.add(from)
  }
  const thing = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
  const [hand, turn, point] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()]
  const was = new THREE.Vector3()
  let seen = Number.NEGATIVE_INFINITY
  const measure = () => {
    rig.root.updateWorldMatrix(true, true)
    rig.arms.r.hand.getWorldPosition(hand)
    rig.arms.r.hand.getWorldQuaternion(turn)
    hand.add(point.copy(has.at).applyQuaternion(turn))
    rig.root.worldToLocal(hand)
    point.copy(has.from).applyQuaternion(thing.quaternion).add(thing.position)
    return hand.distanceTo(point)
  }
  return {
    id,
    /** The same of somebody getting up from their chair: what they have is still where the chair is. */
    leaving(t: number, stands: readonly Stand[], as: Manner, moving: Moving | null) {
      const pose = poseAt(as, [], [], t, stands)
      if (moving !== null) walkPose(rig, pose, moving, t, true)
      applyPose(rig, pose)
      hold(rig, pose, has, place, laid, thing)
      const apart = measure()
      return { off: thing.position.distanceTo(place), apart, spot: thing.position.clone() }
    },
    /** How far it is from where it stands, how far the hand is from where it is held, and how fast it goes. */
    at(t: number, beats: readonly Beat[], stands: readonly Stand[], as: Manner = manner) {
      const pose = poseAt(as, beats, [], t, stands)
      applyPose(rig, pose)
      hold(rig, pose, has, place, laid, thing)
      const apart = measure()
      const speed = seen < t ? thing.position.distanceTo(was) / (t - seen) : 0
      was.copy(thing.position)
      seen = t
      return { off: thing.position.distanceTo(place), apart, speed, pose }
    },
  }
}

describe('a glass, a cup or a cigar at a table that is playing', () => {
  afterAll(() => arrange(5))

  it('stays where it is when its hand is called before it has hold of it', async () => {
    for (const id of ['ines', 'okoro', 'rafa', 'mei', 'harjit', 'anton'] as const) {
      const one = await keeper(id, { x: -0.38, z: 0.4 })
      if (one === null) throw new Error(id)
      const manner: Manner = {
        ...STYLISED_CAST[id].manner,
        habits: [id === 'anton' ? 'draw' : 'sip'],
        attitudes: [],
      }
      let start = 0
      while (poseAt(manner, [], [], start).reach === 0) start += 0.02
      for (let into = 0; into < 7; into += 0.1) {
        const at = start + into
        const beats: Beat[] = [{ at, gesture: 'allin' }]
        const stands: Stand[] = [{ up: at + 2.6, down: at + 14 }]
        for (let t = at; t < at + 9; t += 1 / 20) {
          const { off, apart } = one.at(t, beats, stands, manner)
          if (off > 0.003)
            expect(
              apart,
              `${id} called ${into.toFixed(1)} in, ${(t - at).toFixed(2)} on`,
            ).toBeLessThan(0.006)
        }
      }
    }
  }, 240_000)

  let [called, paid] = [0, 0]
  for (const others of [5, 8])
    it(`is in the hand or in its place through many hands with ${others + 1} playing`, async () => {
      arrange(others)
      for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
        const live = new LiveTable()
        const engine = new EngineTable(live, `held-${seed}`)
        const people = []
        for (const { index, id, drink } of SEATS) {
          const one = drink === null ? null : await keeper(id, drink)
          if (one !== null)
            people.push({
              ...one,
              index,
              memory: new Memory(),
              beats: [] as readonly Beat[],
              stands: [] as readonly Stand[],
            })
        }
        let version = -1
        let taken = 0
        for (let t = 0; t < 400; t += 1 / 30) {
          for (let i = 0; i < 400 && engine.play(t); i++);
          if (live.version !== version) {
            version = live.version
            const all = [...live.state.past, ...live.state.hand]
            const acts = [...all, ...banter(all)].sort((a, b) => a.at - b.at)
            for (const one of people) {
              const beats = beatsFor(one.index, acts).sort((a, b) => a.at - b.at)
              const next = one.memory.take({ beats, stands: standsFor(one.index, acts) }, t)
              one.beats = next.beats
              one.stands = next.stands
            }
          }
          for (const one of people) {
            const { off, apart, speed, pose } = one.at(t, one.beats, one.stands)
            if (off <= 0.003) continue
            taken++
            // Something else is asked of them with it off its place.
            for (const beat of one.beats)
              if (beat.at <= t && beat.at > t - 1 / 30 && pose.hold > 0.1) {
                called++
                if (beat.gesture === 'allin' || beat.gesture.startsWith('bet')) paid++
              }
            const when = `${one.id} at ${t.toFixed(2)}, seed ${seed}`
            expect(apart, `${when}: apart`).toBeLessThan(0.006)
            expect(speed, `${when}: speed`).toBeLessThan(3.6)
          }
        }
        expect(taken).toBeGreaterThan(200)
      }
    }, 600_000)

  it('was called away with it in the hand often enough to know', () => {
    expect(called).toBeGreaterThan(20)
    expect(paid).toBeGreaterThan(2)
  })

  it('goes with whoever gets up to leave in the middle of a drink', async () => {
    arrange(8)
    for (const { index, id, drink } of SEATS) {
      const one = drink === null ? null : await keeper(id, drink)
      const { drink: kind, manner } = STYLISED_CAST[id]
      if (one === null) continue
      const as: Manner = { ...manner, habits: [kind === 'cigar' ? 'draw' : 'sip'], attitudes: [] }
      let start = 0
      while (poseAt(as, [], [], start).reach === 0) start += 0.02
      for (let into = 0; into < 7; into += 0.35) {
        const [walk] = walksOf([{ place: index, kind: 'out', at: start + into }], [])
        if (walk === undefined) throw new Error(id)
        const up = walk.sets - RISES
        const stands: Stand[] = [{ up, down: Number.POSITIVE_INFINITY }]
        let was: THREE.Vector3 | null = null
        // Until they turn from the table; from there on it is carried.
        for (let t = up - 0.5; t < walk.sets; t += 1 / 60) {
          const seen = one.leaving(t, stands, as, movingAt([walk], index, t))
          const when = `${id} ${into.toFixed(1)} in, ${(t - up).toFixed(2)} on`
          if (seen.off > 0.003) expect(seen.apart, when).toBeLessThan(0.006)
          if (was !== null) expect(seen.spot.distanceTo(was), when).toBeLessThan(0.06)
          was = seen.spot
        }
      }
    }
  }, 240_000)
})
