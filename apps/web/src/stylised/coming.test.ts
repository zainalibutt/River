import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { STYLISED_CAST, type StylisedId } from './cast'
import {
  type Coming,
  chairAt,
  comingsOf,
  DOORS,
  doorAt,
  drawnIn,
  looksAt,
  RISES,
  SETTLED,
  seatedAt,
  shownHand,
  theirs,
  WALL,
  type Walk,
  walkOf,
  walksOf,
  wayOf,
} from './coming'
import { cutShort } from './coming-table'
import { feetAt, movingAt, planted, walkBody, walkPose } from './coming-walk'
import { chair } from './director'
import { COATS, GRAMOPHONE } from './furnishings'
import { chance, dry, GESTURES, poseAt } from './motion'
import { CORNER, PLAYS, READS } from './patience'
import { holeAt } from './pieces'
import { applyPose, createRig, FELT, type Rig } from './rig'
import {
  type Act,
  arrange,
  BOARD,
  DEALER,
  fromSeat,
  HERO,
  HERO_AT,
  PLACE,
  POT,
  SEATS,
  TABLE,
} from './stage'

const TABLES = [5, 6, 8]
const rigs = new Map<StylisedId, Rig>()
beforeAll(async () => {
  const ids = new Set<StylisedId>()
  for (const others of TABLES) for (const { id } of arrange(others).seats) ids.add(id)
  await Promise.all(
    [...ids].map(async (id) => {
      const file = readFileSync(`apps/web/public${STYLISED_CAST[id].asset}`)
      const made = await new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(new Uint8Array(file).buffer as ArrayBuffer, '')
      rigs.set(id, createRig(made.scene as unknown as THREE.Object3D))
    }),
  )
}, 60_000)
afterAll(() => void arrange(6))

const all = (kind: Coming['kind'], at = 1): Coming[] =>
  SEATS.map(({ index }) => ({ place: index, at, kind }))
const deal = (at: number): Act => ({ at, kind: 'deal', places: SEATS.map(({ index }) => index) })

/** The body as it stands in the room at a moment of a walk. */
function stood(walks: readonly Walk[], walk: Walk, t: number): Rig {
  const seat = SEATS[walk.place]
  const rig = seat && rigs.get(seat.id)
  if (seat === undefined || rig === undefined) throw new Error('nobody')
  const { manner } = STYLISED_CAST[seat.id]
  const stands =
    walk.way.kind === 'in'
      ? [{ up: -1e6, down: walk.done }]
      : [{ up: walk.sets - RISES, down: Number.POSITIVE_INFINITY }]
  const pose = poseAt(seat.drink === null ? dry(manner) : manner, [], [], t, stands)
  const moving = movingAt(walks, walk.place, t)
  if (moving === null) planted(rig)
  else walkPose(rig, pose, moving, t, seat.drink !== null)
  applyPose(rig, pose)
  if (moving !== null) walkBody(rig, pose, moving)
  const at = moving ?? seat
  rig.root.position.set(at.x, 0, at.z)
  rig.root.rotation.set(0, at.facing, 0)
  rig.root.updateMatrixWorld(true)
  return rig
}
const spot = (rig: Rig, bone: string) =>
  (rig.bones.get(bone) as THREE.Object3D).getWorldPosition(new THREE.Vector3())

/** Every walk at every table, both ways. */
function each(check: (walk: Walk, walks: readonly Walk[], name: string) => void) {
  for (const others of TABLES) {
    arrange(others)
    for (const kind of ['in', 'out'] as const) {
      const walks = walksOf(all(kind))
      for (const walk of walks)
        check(walk, walks, `${kind} ${SEATS[walk.place]?.id} at ${others + 1}`)
    }
  }
}

describe('walking', () => {
  it('leaves a foot where it was put until it is lifted', () => {
    each((walk, _, name) => {
      for (const side of ['l', 'r'] as const) {
        let last: { heel: THREE.Vector2; pitch: number } | null = null
        for (let time = 0; time < walk.way.lasts; time += 1 / 60) {
          const foot = feetAt(walk, time)[side]
          // Whichever end is on the floor: the heel while the toes are up, the ball while the heel is.
          const end = foot.pitch > 0 ? 0.165 : -0.06
          const [c, d] = [Math.cos(foot.pitch), Math.sin(foot.pitch)]
          const ahead = end * c - 0.1 * d
          const heel = new THREE.Vector2(
            foot.x + Math.sin(foot.facing) * ahead,
            foot.z + Math.cos(foot.facing) * ahead,
          )
          if (foot.down && last !== null && foot.pitch > 0 === last.pitch > 0)
            expect(heel.distanceTo(last.heel), `${name} ${side} ${time}`).toBeLessThan(0.002)
          last = foot.down ? { heel, pitch: foot.pitch } : null
        }
      }
    })
  })

  it('puts the legs where the feet are, and nothing under the floor', () => {
    each((walk, walks, name) => {
      for (let time = 0.05; time < walk.way.lasts - 0.05; time += 0.05) {
        const t = walk.sets + time
        const moving = movingAt(walks, walk.place, t)
        if (moving === null || moving.legs < 1) continue
        const rig = stood(walks, walk, t)
        for (const side of ['l', 'r'] as const) {
          const foot = moving.feet[side]
          const at = spot(rig, `foot_${side}`)
          expect(at.distanceTo(new THREE.Vector3(foot.x, foot.y, foot.z)), `${name} ${side} ${time}`).toBeLessThan(0.02) // biome-ignore format: one question
          expect(foot.y).toBeGreaterThan(0.09)
        }
      }
    })
  })

  it('never jumps, from beyond the door to settled in the chair, or the other way', () => {
    each((walk, walks, name) => {
      const [from, to] =
        walk.way.kind === 'in'
          ? [walk.sets, walk.done + SETTLED + 0.3]
          : [walk.sets - RISES - 0.3, walk.done]
      const last = new Map<string, THREE.Vector3>()
      for (let t = from; t < to; t += 1 / 120) {
        if (movingAt(walks, walk.place, t)?.hidden) continue
        const rig = stood(walks, walk, t)
        for (const bone of ['hand_l', 'hand_r', 'foot_l', 'foot_r', 'head', 'pelvis']) {
          const at = spot(rig, bone)
          const was = last.get(bone)
          if (was !== undefined)
            expect(at.distanceTo(was), `${name} ${bone} ${(t - walk.done).toFixed(2)} from the end`).toBeLessThan(bone.startsWith('foot') ? 0.05 : 0.03) // biome-ignore format: one question
          last.set(bone, at)
        }
      }
    })
  }, 60_000)
})

describe('getting there', () => {
  const TOUCHES = 0.4
  /** The two at the bar. */
  const BAR = [
    { x: 2.16, z: -1.5 },
    { x: 2.3, z: -0.5 },
  ]
  /** The two in the corner and their table, and what stands along the wall. */
  const QUIET = [PLAYS, READS, CORNER, GRAMOPHONE, COATS]
  it('goes round the table, everybody at it and everybody else on their feet', () => {
    each((walk, walks, name) => {
      const { way } = walk
      for (let time = 0; time < way.lasts; time += 0.05) {
        const { x, z } = way.at(time)
        const where = `${name} at ${time.toFixed(2)} (${x.toFixed(2)}, ${z.toFixed(2)})`
        expect((x / (TABLE.rx + 0.1)) ** 2 + (z / (TABLE.rz + 0.1)) ** 2, where).toBeGreaterThan(1)
        expect(z, where).toBeGreaterThan(-1.95 + 0.2)
        if (Math.abs(x) > WALL - 0.2 && Math.abs(x) < WALL + 0.1)
          expect(Math.abs(z - DOORS[way.door]), where).toBeLessThan(0.18)
        for (const other of [...SEATS, HERO_AT, DEALER, ...BAR, ...QUIET])
          if (other !== SEATS[walk.place])
            expect(Math.hypot(x - other.x, z - other.z), `${where} by ${other.x},${other.z}`).toBeGreaterThan(TOUCHES) // biome-ignore format: one question
        for (const other of walks) {
          if (other === walk) continue
          const theirs = movingAt(walks, other.place, walk.sets + time)
          if (theirs === null || theirs.hidden) continue
          const at = other.way.at(theirs.time)
          expect(Math.hypot(x - at.x, z - at.z), `${where} and ${SEATS[other.place]?.id}`).toBeGreaterThan(TOUCHES) // biome-ignore format: one question
        }
      }
    })
  })

  it('goes round every chair, however that is standing', () => {
    each((walk, walks, name) => {
      for (let time = 0; time < walk.way.lasts; time += 0.05) {
        const t = walk.sets + time
        const at = walk.way.at(time)
        for (const seat of SEATS) {
          const theirs = walkOf(walks, seat.index, t)
          const chair = (theirs && chairAt(theirs, t)) ?? { back: 0, side: 0, turn: 0 }
          const [c, d] = [Math.cos(seat.facing), Math.sin(seat.facing)]
          const [dx, dz] = [at.x - seat.x, at.z - seat.z]
          const [sx, sz] = [dx * c - dz * d - chair.side, dx * d + dz * c + chair.back]
          const [e, f] = [Math.cos(chair.turn), Math.sin(chair.turn)]
          const [x, z] = [sx * e - sz * f, sx * f + sz * e]
          // Round at the back, and square in front.
          const off = z < 0 ? Math.hypot(x, z) - 0.33 : Math.max(Math.abs(x) - 0.33, z - 0.3)
          // Half of somebody is narrower than this below the shoulders; their own they stand up against.
          expect(off, `${name} by ${seat.id} at ${time}`).toBeGreaterThan(seat.index === walk.place ? -0.01 : 0.18) // biome-ignore format: one question
        }
      }
    })
  })

  it('lets people come while others go, and somebody take a place just given up', () => {
    for (const others of [5, 8]) {
      arrange(others)
      for (let run = 0; run < 24; run++) {
        const comings: Coming[] = SEATS.flatMap(({ index }) => {
          const [a, b] = [chance(run, index), chance(run + 40, index)]
          const one: Coming = { place: index, at: 1 + 6 * b, kind: a < 0.5 ? 'in' : 'out' }
          return a < 0.2
            ? [
                { ...one, kind: 'out' },
                { ...one, at: one.at + 0.5 },
              ]
            : [one]
        })
        const walks = walksOf(comings, [deal(3)])
        expect(walks.length).toBe(comings.length)
        for (let t = 0; t < 40; t += 0.1) {
          const up = walks.flatMap((walk) => {
            const time = walk.into(t)
            return time <= 0 || time >= walk.way.lasts ? [] : [walk.way.at(time)]
          })
          for (const [i, a] of up.entries())
            for (const b of up.slice(i + 1))
              expect(Math.hypot(a.x - b.x, a.z - b.z), `${others} ${run} ${t}`).toBeGreaterThan(TOUCHES) // biome-ignore format: one question
        }
        expect(Math.max(...walks.map(({ done }) => done)), `${others} ${run}`).toBeLessThan(40)
      }
    }
  })

  it('never comes between the viewer and the table', () => {
    // From over the viewer’s shoulder to the middle of the felt.
    const [from, to] = [new THREE.Vector3(-0.34, 0, 2.2), new THREE.Vector3(0, 0, 0)]
    const line = new THREE.Line3(from, to)
    const near = new THREE.Vector3()
    each((walk, _, name) => {
      for (let time = 0; time < walk.way.lasts; time += 0.05) {
        const { x, z } = walk.way.at(time)
        const at = new THREE.Vector3(x, 0, z)
        line.closestPointToPoint(at, true, near)
        expect(at.distanceTo(near), `${name} ${time}`).toBeGreaterThan(0.6)
      }
    })
  })

  it('never stands before the viewer’s cards, the board or the pot, whoever it is', () => {
    const eye = new THREE.Vector3(...chair().at)
    const near = new THREE.Vector3()
    each((walk, walks, name) => {
      const seen = [...BOARD, POT, fromSeat(HERO, 0, FELT, PLACE.cards.z)].map(
        (at) => new THREE.Line3(eye, new THREE.Vector3(...at)),
      )
      const from = walk.way.kind === 'in' ? walk.sets : walk.sets - RISES
      for (let t = from; t < walk.done + SETTLED; t += 0.1) {
        const rig = stood(walks, walk, t)
        for (const bone of [
          'head',
          'chest',
          'pelvis',
          'forearm_l',
          'forearm_r',
          'hand_l',
          'hand_r',
        ]) {
          const at = spot(rig, bone)
          for (const line of seen)
            expect(line.closestPointToPoint(at, true, near).distanceTo(at), `${name} ${bone} ${t}`).toBeGreaterThan(bone === 'chest' || bone === 'pelvis' ? 0.22 : 0.12) // biome-ignore format: one question
        }
      }
    })
  })

  it('keeps whoever sits by the viewer’s left hand where they are while the viewer decides', () => {
    arrange(8)
    const turn: Act = { at: 1.2, kind: 'turn', seat: HERO }
    const done: Act = { at: 9, kind: 'check', seat: HERO }
    for (const kind of ['in', 'out'] as const) {
      const comings: Coming[] = [
        { place: 0, at: 1.3, kind },
        { place: 1, at: 1.25, kind: 'in' },
        { place: 2, at: 1.4, kind: 'in' },
        { place: 7, at: 9.5, kind: 'in' },
      ]
      const [free, held, let_] = [[], [turn], [turn, done]].map((hand) => walksOf(comings, hand))
      const at = (walks: readonly Walk[] | undefined, place: number, t: number) =>
        movingAt(walks ?? [], place, t)
      for (let t = 1; t < 30; t += 0.1) {
        const still = at(held, 0, t)
        expect(kind === 'in' ? still?.hidden : still === null, `${kind} ${t}`).toBe(true)
        // What has been does not change when the viewer has decided, for them or for anybody.
        if (t < 9)
          for (const place of [0, 1, 2])
            expect(at(let_, place, t)?.x ?? 99, `${place} ${t}`).toBeCloseTo(
              at(held, place, t)?.x ?? 99,
              5,
            )
      }
      const own = let_?.find(({ place }) => place === 0)
      expect(own?.sets).toBeGreaterThanOrEqual(9)
      expect(own?.sets).toBeLessThan(15)
      expect(free?.find(({ place }) => place === 0)?.sets).toBeLessThan(6)
    }
  })

  it('has the door open for whoever goes through it, and shut when nobody does', () => {
    each((walk, walks) => {
      let t = walk.sets
      while (walk.into(t) < walk.way.through) t += 0.02
      expect(doorAt(walks, walk.way.door, t)).toBeGreaterThan(0.97)
    })
    const walks = walksOf(all('in'))
    expect(doorAt(walks, 'left', 0)).toBe(0)
    expect(doorAt(walks, 'left', 60)).toBe(0)
  })

  it('keeps three who come at once apart, and does not keep the last of them long', () => {
    arrange(8)
    const walks = walksOf(
      [0, 2, 5].map((place) => ({ place, at: 1, kind: 'in' })),
      [deal(1.4)],
    )
    expect(new Set(walks.map(({ way }) => way.door)).size).toBe(2)
    for (const walk of walks) expect(walk.free, SEATS[walk.place]?.id).toBeLessThan(11)
  })

  it('hurries whoever is dealt in, and more when it is their turn, and changes nothing that has been', () => {
    for (const others of TABLES) {
      arrange(others)
      const comings: Coming[] = [0, 1, 3].map((place) => ({ place, at: 1, kind: 'in' }))
      const hands: Act[][] = [[], [deal(2)], [deal(2), { at: 4.2, kind: 'turn', seat: 1 }]]
      const runs = hands.map((hand) => walksOf(comings, hand))
      const news = [2, 4.2]
      const latest = runs.map((walks) => Math.max(...walks.map(({ done }) => done)))
      expect(latest[1]).toBeLessThan(latest[0] ?? 0)
      expect(latest[2]).toBeLessThan(latest[1] ?? 0)
      for (const [i, at] of news.entries())
        for (const place of [0, 1, 3])
          for (let t = 1; t <= at; t += 0.1) {
            const [a, b] = [
              movingAt(runs[i] ?? [], place, t),
              movingAt(runs[i + 1] ?? [], place, t),
            ]
            expect(b?.x).toBeCloseTo(a?.x ?? 0, 3)
            expect(b?.z).toBeCloseTo(a?.z ?? 0, 3)
          }
    }
  })
})

describe('the hand somebody walks in on', () => {
  it('lies face down until they have sat down, and is looked at then', () => {
    arrange(5)
    const hand: Act[] = [deal(1.5), { at: 3.4, kind: 'mood', seat: 1, gesture: 'peek' }]
    const walks = walksOf([{ place: 1, at: 1, kind: 'in' }], hand)
    const [walk] = walks
    if (walk === undefined) throw new Error('nobody')
    expect(seatedAt(walks, 1, 3.4)).toBe(false)
    const shown = shownHand(hand, walks)
    const peeks = shown.filter((act) => act.kind === 'mood')
    expect(peeks.map(({ at }) => at)).toEqual([looksAt(walk)])
    expect(looksAt(walk)).toBeGreaterThan(walk.free)
    // Not if they have thrown them away by then.
    const folded: Act[] = [...hand, { at: 5, kind: 'fold', seat: 1 }]
    const after = walksOf([{ place: 1, at: 1, kind: 'in' }], folded)
    expect(shownHand(folded, after).filter((act) => act.kind === 'mood')).toEqual([])
    // The cards still go, with nobody's body doing it.
    expect(shownHand(folded, after).some((act) => act.kind === 'fold')).toBe(true)
    expect(theirs(folded, after, 1).some((act) => act.kind === 'fold')).toBe(false)
  })

  it('is as it was for everybody when nobody has come', () => {
    const hand: Act[] = [deal(1), { at: 3, kind: 'mood', seat: 1, gesture: 'peek' }]
    expect(shownHand(hand, [])).toBe(hand)
    expect(seatedAt([], 1, 0)).toBe(true)
    expect(movingAt([], 1, 0)).toBe(null)
  })

  it('lets a look be cut short without a jump', () => {
    const { manner } = STYLISED_CAST.sato
    for (const at of [0.3, 0.7, 0.9, 1.4, 1.9]) {
      const [whole, short] = [GESTURES.peek, cutShort(GESTURES.peek, at)].map(
        (keys) => (t: number) => poseAt(manner, [{ at: 0, gesture: 'peek', keys }], [], t),
      )
      expect(short?.(at / manner.tempo).rx).toBeCloseTo(whole?.(at / manner.tempo).rx ?? 0, 4)
    }
  })
})

describe('the chair', () => {
  it('is drawn back for them, never through anybody, and is where the table has it in the end', () => {
    each((walk, _, name) => {
      let last = null as ReturnType<typeof chairAt>
      for (let t = walk.sets - RISES - 0.1; t < walk.done + 4; t += 1 / 60) {
        const chair = chairAt(walk, t)
        if (chair !== null && last !== null)
          for (const key of ['back', 'side', 'turn'] as const)
            expect(Math.abs(chair[key] - last[key]), `${name} ${key} ${t - walk.done}`).toBeLessThan(0.025) // biome-ignore format: one question
        if (chair === null && last !== null)
          for (const key of ['back', 'side', 'turn'] as const)
            expect(
              Math.abs(last[key] + (key === 'back' ? drawnIn(walk.place) : 0)),
              `${name} left ${key}`,
            ).toBeLessThan(0.01)
        last = chair
      }
    })
  })
})

it('lets the corner of a card down before anything else is done', () => {
  arrange(6)
  for (const kind of ['bet', 'fold', 'check', 'allin'] as const)
    for (let after = 0.1; after < 2.4; after += 0.1) {
      const peek: Act = { at: 5, kind: 'mood', seat: 1, gesture: 'peek' }
      const act = (kind === 'bet' || kind === 'allin' ? { at: 5 + after, kind, seat: 1, amount: 100 } : { at: 5 + after, kind, seat: 1 }) as Act // biome-ignore format: one act
      const facing = SEATS[1]?.facing ?? 0
      let last = 0
      for (let t = 5; t < 9; t += 1 / 120) {
        const peel = holeAt([deal(1), peek, act], 1, 0, t, facing)?.peel ?? 0
        expect(Math.abs(peel - last), `${kind} ${after} ${t}`).toBeLessThan(0.12)
        if (t > 5 + after + 0.3) expect(peel, `${kind} ${after} ${t}`).toBe(0)
        last = peel
      }
      // Until they do act it is only a look like any other.
      const before = 5 + after - 0.01
      expect(holeAt([deal(1), peek, act], 1, 0, before, facing)?.peel).toBe(
        holeAt([deal(1), peek], 1, 0, before, facing)?.peel,
      )
    }
})

it('reads who comes and goes from an address', () => {
  expect(comingsOf(null)).toBeUndefined()
  expect(comingsOf('in3@0.5,out4@20')).toEqual([
    { kind: 'in', place: 3, at: 0.5 },
    { kind: 'out', place: 4, at: 20 },
  ])
  arrange(8)
  expect(wayOf(0, 'in').door).toBe('left')
  expect(fromSeat(0, 0, 0, 0)[0]).toBeCloseTo(SEATS[0]?.x ?? 0)
})
