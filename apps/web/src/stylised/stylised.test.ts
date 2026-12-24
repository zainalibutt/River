import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { drag, facingTable, follow, letGo, nearer, ROOM, turned } from './around'
import { PATRONS, talkAt } from './bar'
import { CAST_IDS, STYLISED_CAST, type StylisedId } from './cast'
import { handful, TALLEST } from './chips'
import { dealerBeats, STREET, servedAt } from './dealing'
import { BERTH, chair, cuesFor, deciding, HOMEWARD, shotAt } from './director'
import { EngineTable } from './engine-table'
import { TableFeed, type TableNews } from './feed'
import { LiveTable, placeOf } from './live'
import {
  addGesture,
  dry,
  GESTURES,
  type GestureName,
  gestureLength,
  type Pose,
  poseAt,
  rest,
} from './motion'
import { holeAt, pilesAt, pushAt } from './pieces'
import { HOLD } from './props'
import { applyPose, brace, createRig, FELT, palmOf, RAIL, type Rig, tableFloor } from './rig'
import { due, score } from './sound'
import {
  type Act,
  arrange,
  banter,
  beatsFor,
  contact,
  DEALER,
  DEMO_HAND,
  DEMO_LENGTH,
  DEMO_STACKS,
  dealerLooks,
  dealOrder,
  fromSeat,
  HERO,
  HERO_AT,
  layoutFor,
  looksFor,
  SEATS,
  type Spot,
  standsFor,
} from './stage'

const names = Object.keys(GESTURES) as GestureName[]
const sum = (piles: readonly { amount: number }[]) =>
  piles.reduce((total, pile) => total + pile.amount, 0)
const worth = (columns: readonly { value: number; count: number }[]) =>
  columns.reduce((sum, c) => sum + c.value * c.count, 0)

describe('chips', () => {
  it('are always worth exactly the amount they stand for', () => {
    for (let amount = 1; amount < 4000; amount++) expect(worth(handful(amount, 30))).toBe(amount)
    for (const amount of [9_750, 41_250, 154_999, 1_000_001, 73_456_789])
      expect(worth(handful(amount, 30))).toBe(amount)
  })

  it('stand in countable columns, and nothing is nothing', () => {
    for (const column of handful(987_654, 30)) expect(column.count).toBeLessThanOrEqual(TALLEST)
    expect(handful(0, 30)).toEqual([])
  })

  it('never need more of them than the table can draw', () => {
    for (const amount of [1e7, 987_654_321, 99_999_999_999]) {
      const columns = handful(amount, 30)
      expect(worth(columns)).toBe(amount)
      // Sixteen hundred are drawn at most: seven stacks, seven bets and a pot.
      expect(columns.reduce((n, c) => n + c.count, 0)).toBeLessThan(1600 / 15)
    }
  })

  it('cannot be paid twice by the same message, or by somebody who has run out', () => {
    const bet = { at: 1, kind: 'bet', seat: 0, amount: 100 } as const
    expect(sum(pilesAt([bet, bet], [100], 10))).toBe(100)
    const live = new LiveTable()
    live.begin(0, [0], [100, 0, 0, 0, 0, 0, 0])
    live.commit(1, 0, 80)
    live.commit(1, 0, 80)
    const paid = live.state.hand.flatMap((act) =>
      act.kind === 'bet' || act.kind === 'allin' ? [[act.kind, act.amount]] : [],
    )
    // The second is the last of their chips, whatever the game called it.
    expect(paid).toEqual([
      ['bet', 80],
      ['allin', 20],
    ])
  })

  it('are neither made nor lost at any moment of a hand', () => {
    const start = DEMO_STACKS.reduce((a, b) => a + b, 0)
    for (let t = 0; t < DEMO_LENGTH; t += 0.05) {
      const piles = pilesAt(DEMO_HAND, DEMO_STACKS, t)
      expect(piles.reduce((sum, pile) => sum + pile.amount, 0)).toBe(start)
      for (const pile of piles) expect(pile.amount).toBeGreaterThan(0)
    }
  })
})

describe('cards', () => {
  it('have a face only once the table, or the viewer alone, has been given it', () => {
    for (let seat = 0; seat <= HERO; seat++) {
      const shown = DEMO_HAND.find((act) => act.kind === 'reveal' && act.seat === seat)
      const from = shown === undefined ? Number.POSITIVE_INFINITY : contact(shown).grip
      for (const which of [0, 1])
        for (let t = 0; t < DEMO_LENGTH; t += 0.05) {
          const card = holeAt(DEMO_HAND, seat, which, t, 0)
          if (seat !== HERO && t <= from) expect(card?.shown ?? false).toBe(false)
        }
    }
  })

  it('do not move for something that has not happened yet', () => {
    const dealt = [{ at: 0, kind: 'deal' }] as const
    const later = [
      { at: 10, kind: 'reveal', seat: 2 },
      { at: 11, kind: 'fold', seat: 3 },
    ] as const
    for (const seat of [2, 3])
      for (let t = 0; t < 10; t += 0.1)
        expect(holeAt([...dealt, ...later], seat, 0, t, 0)).toEqual(holeAt(dealt, seat, 0, t, 0))
  })

  it('never jump from one place to another', () => {
    // Nothing at a card table goes faster than a pitched card, about nine metres a second.
    const step = 0.002
    let worst = 0
    for (let seat = 0; seat <= HERO; seat++)
      for (const which of [0, 1])
        for (let t = step; t < DEMO_LENGTH; t += step) {
          const [a, b] = [
            holeAt(DEMO_HAND, seat, which, t - step, 0),
            holeAt(DEMO_HAND, seat, which, t, 0),
          ]
          if (a === null || b === null) continue
          worst = Math.max(
            worst,
            Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]),
          )
        }
    expect(worst).toBeLessThan(10 * step)
  })
})

describe('gestures', () => {
  it('begin and end at rest', () => {
    const manner = STYLISED_CAST.sato.manner
    for (const name of names)
      for (const t of [0, gestureLength(name), gestureLength(name) + 1]) {
        const pose = rest()
        addGesture(pose, name, t, manner)
        expect(pose).toEqual(rest())
      }
  })

  it('are not performed in step by any two players', () => {
    for (let t = 1; t < 60; t += 1) {
      const poses = CAST_IDS.map((id) => poseAt(STYLISED_CAST[id].manner, [], [], t))
      const sat = poses.map(({ hr, hp, twist }) => [hr, hp, twist].map((x) => x.toFixed(2)).join())
      expect(new Set(sat).size).toBe(CAST_IDS.length)
    }
  })

  it('come only from what happened at the table', () => {
    // A seat's whole performance is the same whatever is later found to be in its hand.
    const unseen = DEMO_HAND.filter((act) => act.kind !== 'reveal' && act.kind !== 'win')
    for (let seat = 0; seat < HERO; seat++) {
      const id = CAST_IDS[seat] ?? 'sato'
      const pose = (hand: typeof DEMO_HAND, t: number) =>
        poseAt(STYLISED_CAST[id].manner, beatsFor(seat, hand), looksFor(seat, hand), t)
      for (let t = 0; t < 60; t += 1.7) expect(pose(unseen, t)).toEqual(pose(DEMO_HAND, t))
    }
  })
})

describe('the body', () => {
  const rigs = new Map<string, Rig>()
  beforeAll(async () => {
    for (const id of [...CAST_IDS, 'albin' as const]) {
      const file = readFileSync(new URL(`../../public${STYLISED_CAST[id].asset}`, import.meta.url))
      const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const gltf = await loader.parseAsync(buffer as ArrayBuffer, '')
      rigs.set(id, createRig(gltf.scene))
    }
  })

  it.each([0, 0.1])(
    "never puts an arm through a drink, anybody's, at any size of table (from %s s)",
    (first) => {
      const acts = [...DEMO_HAND, ...banter(DEMO_HAND)].sort((a, b) => a.at - b.at)
      const from = new THREE.Vector3()
      const to = new THREE.Vector3()
      const part = new THREE.Vector3()
      const near = new THREE.Vector3()
      for (const others of [1, 2, 3, 4, 5, 6, 7, 8]) {
        arrange(others)
        const glasses = SEATS.flatMap((seat) => {
          const kind = STYLISED_CAST[seat.id].drink
          if (kind === undefined || seat.drink === null) return []
          const [x, , z] = fromSeat(seat.index, seat.drink.x, 0, seat.drink.z)
          return [{ seat, x, z, how: HOLD[kind] }]
        })
        expect(glasses.length).toBeGreaterThan(0)
        for (const seat of SEATS) {
          const rig = rigs.get(seat.id)
          if (rig === undefined) throw new Error(seat.id)
          const beats = beatsFor(seat.index, acts)
          const { manner } = STYLISED_CAST[seat.id]
          const sits = seat.drink === null ? dry(manner) : manner
          for (let t = first; t < DEMO_LENGTH; t += 0.2) {
            const pose = poseAt(sits, beats, [], t)
            applyPose(rig, pose)
            const push = pushAt(acts, seat.index, t)
            if (push !== null) brace(rig, pose, push, 0)
            rig.root.updateMatrixWorld(true)
            for (const arm of [rig.arms.l, rig.arms.r]) {
              // A hand on its way to its own glass is meant to reach it.
              const drinking = arm.side === 'r' && pose.reach + pose.hold + pose.tip > 0
              for (const [a, b, thick] of [
                [arm.fore, arm.hand, 0.04],
                [arm.hand, arm.fingers[0]?.[2] ?? arm.hand, 0.016],
                [arm.hand, arm.fingers[3]?.[2] ?? arm.hand, 0.016],
              ] as const) {
                for (const [bone, into] of [
                  [a, from],
                  [b, to],
                ] as const) {
                  bone.getWorldPosition(into)
                  into.fromArray(fromSeat(seat.index, into.x, into.y, into.z))
                }
                for (const glass of glasses) {
                  if (drinking && glass.seat === seat) continue
                  for (const [up, wide] of [
                    [0.01, glass.how.foot],
                    [glass.how.rim, glass.how.lip],
                  ] as const) {
                    part.set(glass.x, RAIL.top + up, glass.z)
                    const line = near.subVectors(to, from)
                    const along = Math.max(
                      0,
                      Math.min(
                        1,
                        part.clone().sub(from).dot(line) / Math.max(1e-9, line.lengthSq()),
                      ),
                    )
                    const gap = part.distanceTo(line.multiplyScalar(along).add(from)) - thick - wide
                    expect(
                      gap,
                      `${seat.id}'s ${arm.side} at ${t.toFixed(1)}, ${glass.seat.id}'s drink, ${others} others`,
                    ).toBeGreaterThan(0)
                  }
                }
              }
            }
          }
        }
      }
      arrange(6)
    },
    60_000,
  )

  it('keeps sleeves out of each other while nobody is reaching, the conductor among them', () => {
    const elbow = new THREE.Vector3()
    const cuff = new THREE.Vector3()
    for (const others of [1, 2, 3, 4, 5, 6, 7, 8]) {
      arrange(others)
      const chairs = [
        ...SEATS.map((seat) => ({ ...seat, at: [seat.x, seat.z, seat.facing] as const })),
        { id: 'albin' as const, at: [DEALER.x, DEALER.z, DEALER.facing] as const },
      ]
      const sleeves = chairs.map(({ id, at: [x, z, facing] }) => {
        const rig = rigs.get(id) as Rig
        applyPose(rig, poseAt({ ...STYLISED_CAST[id].manner, habits: [] }, [], [], 0))
        rig.root.updateMatrixWorld(true)
        const [c, s] = [Math.cos(facing), Math.sin(facing)]
        return [rig.arms.l, rig.arms.r].flatMap((arm) => {
          arm.fore.getWorldPosition(elbow)
          arm.hand.getWorldPosition(cuff)
          return Array.from({ length: 13 }, (_, i) => {
            const p = elbow.clone().lerp(cuff, i / 12)
            return p.set(x + p.x * c + p.z * s, p.y, z - p.x * s + p.z * c)
          })
        })
      })
      sleeves.forEach((mine, i) => {
        sleeves.slice(i + 1).forEach((theirs, j) => {
          const gap = Math.min(...mine.flatMap((p) => theirs.map((q) => p.distanceTo(q))))
          expect(
            gap,
            `${chairs[i]?.id} and ${chairs[i + 1 + j]?.id}, ${others} others`,
          ).toBeGreaterThan(0.08)
        })
      })
    }
    arrange(6)
  })

  it('leaves room between the hands of any two neighbours at rest', () => {
    for (const others of [1, 2, 3, 4, 5, 6, 7, 8]) {
      arrange(others)
      const hands = SEATS.map((seat) => {
        const rig = rigs.get(seat.id) as Rig
        applyPose(rig, poseAt({ ...STYLISED_CAST[seat.id].manner, habits: [] }, [], [], 0))
        rig.root.updateMatrixWorld(true)
        const joints = [rig.arms.l, rig.arms.r].flatMap((arm) => [
          arm.hand,
          ...arm.fingers.flatMap((finger) => finger.slice(1)),
        ])
        return joints.map((joint) => {
          const at = joint.getWorldPosition(new THREE.Vector3())
          return at.fromArray(fromSeat(seat.index, at.x, at.y, at.z))
        })
      })
      hands.forEach((mine, i) => {
        const gap = Math.min(
          ...mine.flatMap((p) => (hands[i + 1] ?? []).map((q) => p.distanceTo(q))),
        )
        expect(gap, `chairs ${i} and ${i + 1} of ${others}`).toBeGreaterThan(0.045)
      })
    }
    arrange(6)
  })

  it('stands up on its own two feet, with its hands on the rail and off the neighbours', () => {
    /** The limbs, head and trunk of whoever is in a chair, as capsules in the room. */
    const solid = (
      { id, x, z, facing }: { id: StylisedId; x: number; z: number; facing: number },
      pose: Pose,
    ) => {
      const rig = rigs.get(id) as Rig
      applyPose(rig, pose)
      rig.root.updateMatrixWorld(true)
      const [c, s] = [Math.cos(facing), Math.sin(facing)]
      const at = (bone: THREE.Object3D | undefined, up = 0) => {
        const p = (bone as THREE.Object3D).localToWorld(new THREE.Vector3(0, up, 0))
        return p.set(x + p.x * c + p.z * s, p.y, z - p.x * s + p.z * c)
      }
      const arms = [rig.arms.l, rig.arms.r].flatMap((arm) => [
        { from: at(arm.upper), to: at(arm.fore), thick: 0.05 },
        { from: at(arm.fore), to: at(arm.hand), thick: 0.04 },
        { from: at(arm.hand), to: at(arm.fingers[1]?.[1]), thick: 0.02 },
      ])
      const head = { from: at(rig.bones.get('head'), 0.09), to: at(rig.bones.get('head'), 0.15) }
      const trunk = { from: at(rig.bones.get('pelvis')), to: at(rig.bones.get('chest'), 0.05) }
      return { rig, arms, all: [...arms, { ...head, thick: 0.1 }, { ...trunk, thick: 0.13 }] }
    }
    const [near, on, spot] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const line = new THREE.Line3()
    for (const others of [5, 8]) {
      arrange(others)
      const chairs = [...SEATS, { index: -1, id: 'albin' as const, drink: null, ...DEALER }]
      for (const hot of SEATS) {
        const acts: Act[] = [
          { at: 10, kind: 'allin', seat: hot.index, amount: 5000 },
          { at: 20, kind: 'win', seat: hot.index, amount: 9000, big: true },
        ]
        for (let t = 12; t < 26; t += 0.25) {
          const bodies = chairs.map((sitter) => {
            const { manner } = STYLISED_CAST[sitter.id]
            const pose =
              sitter.index < 0
                ? poseAt(manner, dealerBeats(acts), dealerLooks(acts), t)
                : poseAt(
                    sitter.drink === null ? dry(manner) : manner,
                    beatsFor(sitter.index, acts),
                    looksFor(sitter.index, acts),
                    t,
                    standsFor(sitter.index, acts),
                  )
            const body = solid(sitter, pose)
            for (const side of ['l', 'r'] as const) {
              // Feet: at most a step off the floor, and never in it.
              const foot = body.rig.bones.get(`foot_${side}`)?.getWorldPosition(spot).y ?? 0
              expect(foot, `${sitter.id} ${side} foot, ${t}`).toBeGreaterThan(0.09)
              expect(foot, `${sitter.id} ${side} foot, ${t}`).toBeLessThan(0.17)
            }
            return body
          })
          const mine = bodies[chairs.findIndex((sitter) => sitter.index === hot.index)]
          bodies.forEach((body, i) => {
            if (body === mine) return
            // Cloth may touch cloth for a moment, elbow to elbow at a full table; nothing goes in.
            let gap = Number.POSITIVE_INFINITY
            for (const a of mine?.arms ?? [])
              for (const b of body.all) {
                line.set(b.from, b.to)
                for (let k = 0; k <= 4; k++) {
                  near.lerpVectors(a.from, a.to, k / 4)
                  line.closestPointToPoint(near, true, on)
                  gap = Math.min(gap, near.distanceTo(on) - a.thick - b.thick)
                }
              }
            expect(
              gap,
              `${hot.id} up beside ${chairs[i]?.id}, ${others} others, ${t}`,
            ).toBeGreaterThan(-0.025)
          })
        }
      }
    }
    arrange(6)
  })

  it('never snaps an elbow from one side to the other between two frames', () => {
    const at = new THREE.Vector3()
    const acts = [...DEMO_HAND, ...banter(DEMO_HAND)].sort((a, b) => a.at - b.at)
    for (const seat of SEATS) {
      const rig = rigs.get(seat.id) as Rig
      const { manner } = STYLISED_CAST[seat.id]
      const [beats, stands] = [beatsFor(seat.index, acts), standsFor(seat.index, acts)]
      const last = { l: [at.clone(), at.clone()], r: [at.clone(), at.clone()] } as const
      for (const [from, to] of [
        [12, 21],
        [55, 61],
        [76, 82],
      ] as const)
        for (let t = from; t < to; t += 1 / 60) {
          applyPose(rig, poseAt(seat.drink === null ? dry(manner) : manner, beats, [], t, stands))
          rig.root.updateMatrixWorld(true)
          for (const arm of [rig.arms.l, rig.arms.r]) {
            const [elbow, wrist] = last[arm.side]
            const moved = arm.fore.getWorldPosition(at).distanceTo(elbow)
            elbow.copy(at)
            const led = arm.hand.getWorldPosition(at).distanceTo(wrist)
            wrist.copy(at)
            if (t > from) expect(moved - led, `${seat.id} ${arm.side}, ${t}`).toBeLessThan(0.06)
          }
        }
    }
  })

  it('is on its feet only from an all-in everybody has seen until the hand is settled', () => {
    for (const seat of [0, 1, 2, 3, 4]) {
      const stands = standsFor(seat, DEMO_HAND)
      const shoved = DEMO_HAND.filter((act) => act.kind === 'allin' && act.seat === seat)
      expect(stands).toHaveLength(shoved.length)
      for (const [i, act] of shoved.entries()) {
        expect(stands[i]?.up).toBeGreaterThan(contact(act).release)
        const won = DEMO_HAND.find((next) => next.kind === 'win' && next.at > act.at)
        expect(stands[i]?.down).toBeGreaterThanOrEqual(won?.at ?? 0)
        // Until it is settled nobody knows when they will sit, so the figure does not either.
        const sofar = DEMO_HAND.filter((next) => next.at < (won?.at ?? 0))
        expect(standsFor(seat, sofar)[i]).toEqual({
          ...stands[i],
          down: Number.POSITIVE_INFINITY,
          beaten: false,
        })
        expect(stands[i]?.beaten).toBe(won?.kind === 'win' && won.seat !== seat)
      }
    }
  })

  it('keeps the palms against the chips they push, whoever is pushing', () => {
    const palm = new THREE.Vector3()
    for (const id of CAST_IDS) {
      const rig = rigs.get(id) as Rig
      const seat = SEATS.find((chair) => chair.id === id)?.index ?? 0
      for (const act of [
        { at: 0, kind: 'bet', seat, amount: 100 },
        { at: 0, kind: 'bet', seat, amount: 100, big: true },
        { at: 0, kind: 'allin', seat, amount: 100 },
      ] as const) {
        const { grip, release } = contact(act)
        for (let k = 0.05; k <= 1; k += 0.05) {
          const t = grip + (release - grip) * k
          const push = pushAt([act], seat, t)
          expect(push).not.toBeNull()
          if (push === null) continue
          const pose = poseAt(STYLISED_CAST[id].manner, beatsFor(seat, [act]), [], t)
          applyPose(rig, pose)
          brace(rig, pose, push, 0)
          rig.root.updateMatrixWorld(true)
          for (const side of push.both ? (['l', 'r'] as const) : (['r'] as const)) {
            palmOf(rig, side, palm)
            const what = `${id}'s ${side} palm, ${act.kind}, ${k.toFixed(2)} of the way`
            expect(Math.abs(push.z - palm.z), what).toBeLessThan(0.03)
            expect(palm.y, what).toBeGreaterThan(FELT + 0.03)
          }
        }
      }
    }
  })

  it('never puts a wrist through the table, and never breaks', () => {
    const at = new THREE.Vector3()
    for (const id of CAST_IDS) {
      const rig = rigs.get(id) as Rig
      for (const name of names)
        for (let t = 0; t <= 6; t += 0.1) {
          applyPose(rig, poseAt(STYLISED_CAST[id].manner, [{ at: 0, gesture: name }], [], t))
          rig.root.updateMatrixWorld(true)
          for (const side of ['l', 'r'] as const) {
            rig.arms[side].hand.getWorldPosition(at)
            expect(Number.isFinite(at.x + at.y + at.z)).toBe(true)
            expect(at.y).toBeGreaterThan(tableFloor(at.z) - 0.012)
          }
        }
    }
  })
})

describe('the camera', () => {
  // A shot that was running when the turn came has HOMEWARD seconds to get back; from then on, nothing moves.
  it('stays in the chair while the viewer is deciding', () => {
    const cues = cuesFor(DEMO_HAND)
    const spans = deciding(DEMO_HAND)
    expect(spans.length).toBeGreaterThan(0)
    for (const [from, to] of spans)
      for (let t = from + HOMEWARD; t <= to; t += 0.1)
        expect(
          Math.hypot(...shotAt(cues, t, false).at.map((v, i) => v - (chair().at[i] ?? 0))),
        ).toBeLessThan(0.006)
  })

  it('does not move at all for somebody who asked it not to', () => {
    const cues = cuesFor(DEMO_HAND)
    const still = { ...chair(), focus: chair().aim, blur: 0, dim: 0 }
    for (let t = 0; t < DEMO_LENGTH; t += 0.5) expect(shotAt(cues, t, true)).toEqual(still)
  })

  it('holds the camera dead still, sway and all, while the viewer is deciding', () => {
    const cues = cuesFor(DEMO_HAND)
    const calm = deciding(DEMO_HAND)
    for (const [from, to] of calm) {
      const end = Math.min(to, DEMO_LENGTH)
      const first = shotAt(cues, from + HOMEWARD, false, calm)
      for (let t = from + HOMEWARD; t <= end; t += 0.1)
        expect(shotAt(cues, t, false, calm).at).toEqual(first.at)
    }
  })

  it('keeps the lens sharp and the lights up while the viewer is deciding', () => {
    const cues = cuesFor(DEMO_HAND)
    for (const [from, to] of deciding(DEMO_HAND))
      for (let t = from + HOMEWARD; t <= Math.min(to, DEMO_LENGTH); t += 0.1) {
        const shot = shotAt(cues, t, false)
        expect(shot.blur).toBeLessThan(0.001)
        expect(shot.dim).toBeLessThan(0.001)
      }
  })

  it('never cuts', () => {
    const cues = cuesFor(DEMO_HAND)
    for (let t = 0.05; t < DEMO_LENGTH; t += 0.05) {
      const [a, b] = [shotAt(cues, t - 0.05, false), shotAt(cues, t, false)]
      expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2])).toBeLessThan(0.2)
    }
  })
})

describe('looking round', () => {
  it('stays inside the carriage wherever it is dragged', () => {
    for (const others of [6, 8]) {
      arrange(others)
      for (let yaw = -7; yaw <= 7; yaw += 0.25)
        for (let pitch = -0.75; pitch <= 0.95; pitch += 0.17)
          for (const zoom of [0.38, 1, 1.25]) {
            const [x, y, z] = turned(chair(), { yaw, pitch, zoom }).at
            expect(x).toBeGreaterThanOrEqual(-ROOM.left - 1e-6)
            expect(x).toBeLessThanOrEqual(ROOM.right + 1e-6)
            for (const { at } of PATRONS)
              expect(Math.hypot(x - at[0], z - at[2]), 'clear of the bar').toBeGreaterThan(0.3)
            expect(z).toBeLessThanOrEqual(ROOM.front + 1e-6)
            expect(z).toBeGreaterThanOrEqual(ROOM.back - 1e-6)
            expect(y).toBeGreaterThanOrEqual(ROOM.low)
            expect(y).toBeLessThanOrEqual(ROOM.high)
          }
    }
    arrange(6)
  })

  it('goes over heads and not through them, whoever is moving the camera', () => {
    const near = ([x, y, z]: Spot) =>
      Math.min(
        ...[...SEATS, HERO_AT, DEALER].map((head) => Math.hypot(x - head.x, y - 1.24, z - head.z)),
      )
    for (const others of [6, 8]) {
      arrange(others)
      for (let yaw = -3.2; yaw <= 3.2; yaw += 0.05)
        for (const pitch of [-0.75, -0.3, 0, 0.5])
          for (const zoom of [0.38, 0.6, 0.8, 1])
            expect(near(turned(chair(), { yaw, pitch, zoom }).at)).toBeGreaterThan(BERTH - 1e-6)
    }
    arrange(6)
    // Filmed as well, all the way through.
    const cues = cuesFor(DEMO_HAND)
    for (let t = 0; t < DEMO_LENGTH; t += 0.05) {
      expect(near(shotAt(cues, t, false).at), `at ${t.toFixed(2)}`).toBeGreaterThan(BERTH - 0.01)
    }
  })

  it('begins from the chair and comes back to it', () => {
    const at = turned(chair(), { yaw: 0, pitch: 0, zoom: 1 })
    expect(Math.hypot(...at.at.map((v, i) => v - (chair().at[i] ?? 0)))).toBeLessThan(1e-6)
    const around = facingTable()
    drag(around, 2000, 40)
    nearer(around, -300)
    for (let i = 0; i < 120; i++) follow(around, 1 / 60)
    expect(around.now.w).toBeGreaterThan(0.99)
    letGo(around)
    for (let i = 0; i < 300; i++) follow(around, 1 / 60)
    expect(around.now.w).toBe(0)
  })
})

describe('the bar', () => {
  it('talks on through the night without losing its place', () => {
    // The stretch after picks up what the one before was in the middle of.
    const seam = 8 * 4.6
    for (const who of [0, 1]) {
      const [before, after] = [talkAt(0)[who], talkAt(1)[who]]
      if (before === undefined || after === undefined) throw new Error('nobody there')
      const { manner } = PATRONS[who] as (typeof PATRONS)[number]
      const stands = [{ up: -1e6, down: Number.POSITIVE_INFINITY }]
      const [was, is] = [before, after].map(({ beats, looks }) =>
        poseAt(manner, beats, looks, seam, stands),
      )
      for (const [channel, value] of Object.entries(was ?? {}))
        expect(is?.[channel as keyof Pose], channel).toBeCloseTo(value, 6)
      // Both hands are always somewhere sane: no gesture throws an arm across the room.
      for (let t = 0; t < seam; t += 0.1)
        expect(Math.abs(poseAt(manner, before.beats, before.looks, t, stands).ry)).toBeLessThan(1)
    }
  })
})

describe('a live table', () => {
  it('ends every hand with exactly what the engine says each place has', () => {
    let shared = 0
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const live = new LiveTable()
      const engine = new EngineTable(live, seed)
      let hands = 0
      for (let now = 0; now < 4_000 && hands < 30; now += 0.5) {
        const { state } = live
        const { sittings } = engine
        const over = engine.idle && state.hand.length > 0
        if (!engine.play(now) || !over) continue
        const total = state.stacks.reduce((a, b) => a + b, state.pot)
        if (state.hand.filter((act) => act.kind === 'win').length > 1) shared++
        for (let t = state.hand[0]?.at ?? 0; t < now; t += 0.37)
          expect(sum(pilesAt(state.hand, state.stacks, t, state.pot))).toBe(total)
        // The pot is always paid before the next deal, so only stacks are left.
        const settled = pilesAt(state.hand, state.stacks, now, state.pot)
        expect(sum(settled)).toBe(total)
        if (engine.sittings !== sittings) continue
        // The next hand starts from the engine's own account of this one.
        expect(
          state.stacks.map((_, place) => sum(settled.filter((pile) => pile.facing === place))),
        ).toEqual(live.state.stacks)
        hands++
      }
      expect(hands).toBeGreaterThan(5)
    }
    expect(shared).toBeGreaterThan(0)
  })

  it('finishes a sweep before anybody bets on the next street, however fast the news comes', () => {
    const live = new LiveTable()
    live.begin(0, [0, 1], [500, 500, 0, 0, 0, 0, 0])
    live.commit(0.1, 0, 100)
    live.commit(0.1, 1, 100)
    live.sweep(0.1)
    live.board(0.1, ['Ah', 'Kd', '2c'])
    live.commit(0.1, 0, 50)
    const kinds = live.state.hand.map((act) => act.kind).filter((kind) => kind !== 'mood')
    expect(kinds).toEqual(['deal', 'bet', 'bet', 'gather', 'board', 'bet'])
    const bets = live.state.hand.filter((act) => act.kind === 'bet')
    const gather = live.state.hand.find((act) => act.kind === 'gather')
    expect(gather?.at).toBeGreaterThan(
      Math.max(...bets.slice(0, 2).map((act) => contact(act).release)),
    )
    expect(bets[2]?.at).toBeGreaterThan((gather?.at ?? 0) + 0.8)
  })

  it('lets nobody act on cards they have not looked at, however fast the news comes', () => {
    for (const others of [1, 3, 6, 8]) {
      arrange(others)
      const live = new LiveTable()
      const places = SEATS.map((seat) => seat.index)
      live.begin(0, places, new Array(9).fill(500))
      for (const place of places) {
        if (place % 3 === 0) live.fold(0.1, place)
        else if (place % 3 === 1) live.commit(0.1, place, 100)
        else live.check(0.1, place)
      }
      for (const place of places) {
        const own = live.state.hand.filter((act) => 'seat' in act && act.seat === place)
        const [look, act] = own
        expect(look?.kind === 'mood' && look.gesture === 'peek', `${place} looks first`).toBe(true)
        expect(look?.at ?? 0).toBeGreaterThanOrEqual(servedAt(0, place))
        expect(act?.at ?? 0).toBeGreaterThan((look?.at ?? 0) + 1.5)
      }
    }
    arrange(6)
  })

  it('looks when chance says and not when the cards do', () => {
    // The same hand with other cards in it: every body at the table does the same.
    const play = (own: readonly [string, string], board: readonly string[]) => {
      const live = new LiveTable()
      live.begin(0, [0, 1, 2, HERO], new Array(9).fill(500), own)
      live.commit(6, 0, 200)
      live.sweep(9)
      live.board(9, board)
      return live.state.hand
    }
    expect(play(['Ah', 'Ad'], ['As', 'Ac', '2h'])).toEqual(play(['7h', '2d'], ['9s', '4c', 'Jh']))
  })

  it("holds the viewer's cards up for exactly as long as they are held", () => {
    const live = new LiveTable()
    live.begin(0, [0, HERO], new Array(9).fill(500), ['Ah', 'Kd'])
    const up = (t: number) => holeAt(live.state.hand, HERO, 0, t, Math.PI)?.raised ?? 0
    expect(up(20)).toBe(0)
    live.look(20, true)
    expect(up(22)).toBe(1)
    expect(up(300)).toBe(1)
    live.look(23, false)
    expect(up(22.9)).toBe(1)
    expect(up(24)).toBe(0)
    // Without the cards themselves there is nothing to show, whoever is asking.
    live.look(30, true)
    expect(holeAt(live.state.hand, HERO, 0, 32, Math.PI, false)?.shown).toBe(false)
    expect(holeAt(live.state.hand, 0, 0, 32, 0)?.shown).toBe(false)
  })

  it("puts the viewer's cards down before their hands do anything else", () => {
    for (const holding of [false, true])
      for (let wait = 0; wait < 8; wait += 0.23)
        for (const act of ['shove', 'fold', 'check'] as const) {
          const live = new LiveTable()
          live.begin(0, [0, 1, HERO], new Array(9).fill(500), ['Ah', 'Kd'])
          if (holding) live.look(Math.max(0, wait - 0.2), true)
          if (act === 'shove') live.commit(wait, HERO, 500, true)
          else live[act](wait, HERO)
          const { hand } = live.state
          const done = hand.find((a) => 'seat' in a && a.seat === HERO && a.kind !== 'look')
          expect(done).toBeDefined()
          expect(holeAt(hand, HERO, 0, (done?.at ?? 0) + 0.05, Math.PI)?.raised ?? 0).toBe(0)
          // And nobody is kept waiting for it.
          expect((done?.at ?? 0) - wait).toBeLessThan(5)
        }
  })

  it('deals a street at a time, however many cards come at once', () => {
    const live = new LiveTable()
    live.begin(0, [0, 1], new Array(9).fill(500))
    live.board(8, ['Ah', 'Kd', '2c', '9s', '4h'])
    const streets = live.state.hand.flatMap((act) => (act.kind === 'board' ? [act] : []))
    expect(streets.map((act) => [act.from, act.count])).toEqual([
      [0, 3],
      [3, 1],
      [4, 1],
    ])
    expect(streets[1]?.at ?? 0).toBeGreaterThan((streets[0]?.at ?? 0) + STREET.flop.done)
    expect(streets[2]?.at ?? 0).toBeGreaterThan((streets[1]?.at ?? 0) + STREET.turn.done)
  })

  it('puts the cards down before it pays, however fast the news comes', () => {
    const live = new LiveTable()
    live.begin(0, [0, 1], [100, 100, 0, 0, 0, 0, 0])
    live.commit(0.1, 0, 100)
    live.commit(0.1, 1, 100)
    live.reveal(0.2, 0, ['As', 'Ah'])
    live.reveal(0.2, 1, ['Ks', 'Kh'])
    live.award(0.2, [{ seat: 0, amount: 200 }])
    const shown = live.state.hand.filter((act) => act.kind === 'reveal')
    const paid = live.state.hand.find((act) => act.kind === 'win')
    expect(shown).toHaveLength(2)
    expect((shown[1]?.at ?? 0) - (shown[0]?.at ?? 0)).toBeGreaterThan(0.4)
    for (const act of shown) expect(paid?.at).toBeGreaterThan(contact(act).release)
  })

  it('keeps the viewer near and the others in order, whatever seat they took', () => {
    for (let seats = 2; seats <= 7; seats++)
      for (let hero = 0; hero < seats; hero++) {
        const places = Array.from({ length: seats }, (_, i) =>
          placeOf((hero + i) % seats, hero, seats),
        )
        expect(places[0]).toBe(HERO)
        const others = places.slice(1)
        expect(others.every((place) => place !== null && place >= 0 && place < HERO)).toBe(true)
        expect([...others].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual(others)
        expect(new Set(others).size).toBe(seats - 1)
      }
  })
})

describe('the game table feeding the room', () => {
  const quiet = { revealDelay: 0, secondRevealDelay: 0 }
  const news = (over: Partial<TableNews>): TableNews => ({
    seats: 6,
    heroSeat: 2,
    handNumber: 1,
    stacks: [0, 1, 2].map((seat) => ({ seat, amount: 1000 })),
    holeSeats: [0, 1, 2].map((seat) => ({ seat, mucked: false, shown: null, ...quiet })),
    moments: [],
    cues: [],
    board: [],
    ...over,
  })
  const first = {
    serial: 1,
    handNumber: 1,
    commits: [
      { seat: 0, amount: 50, path: 'push' as const },
      { seat: 1, amount: 100, path: 'push' as const },
    ],
    sweep: false,
    awards: [],
    truth: {
      bets: [
        { seat: 0, amount: 50 },
        { seat: 1, amount: 100 },
      ],
      pot: 0,
    },
  }
  const blinds = [
    { seat: 0, amount: 950 },
    { seat: 1, amount: 900 },
    { seat: 2, amount: 1000 },
  ]
  const at = (feed: TableFeed, t: number, place: number) =>
    sum(
      pilesAt(feed.live.state.hand, feed.live.state.stacks, t, feed.live.state.pot).filter(
        (pile) => pile.facing === place,
      ),
    )

  it('moves the chips it is told of and lands on the view', () => {
    const feed = new TableFeed()
    feed.tell(0, news({ stacks: blinds, moments: [first] }))
    const total = sum(pilesAt(feed.live.state.hand, feed.live.state.stacks, 0, feed.live.state.pot))
    expect(total).toBe(3000)
    expect(at(feed, 60, placeOf(0, 2, 6) ?? -1)).toBe(1000)
    // The same message again changes nothing.
    expect(feed.tell(1, news({ stacks: blinds, moments: [first] }))).toBe(false)
  })

  it('puts itself right when it joins late or misses something', () => {
    const feed = new TableFeed()
    feed.tell(0, news({ stacks: blinds }))
    const second = {
      ...first,
      serial: 9,
      commits: [{ seat: 2, amount: 100, path: 'push' as const }],
      truth: { bets: [{ seat: 2, amount: 100 }], pot: 700 },
    }
    feed.tell(
      5,
      news({
        stacks: [
          { seat: 0, amount: 950 },
          { seat: 1, amount: 900 },
          { seat: 2, amount: 900 },
        ],
        moments: [second],
      }),
    )
    const { hand, stacks, pot } = feed.live.state
    expect(sum(pilesAt(hand, stacks, 60, pot))).toBe(950 + 900 + 900 + 800)
  })

  it("has nobody else's cards until the table shows them", () => {
    const feed = new TableFeed()
    feed.tell(0, news({}))
    expect(feed.live.state.faces).toEqual({ board: [], shown: {}, own: null })
    const hands = news({}).holeSeats.map((hole) =>
      hole.seat === 1
        ? {
            ...hole,
            shown: [
              { rank: 'A', suit: 'h' },
              { rank: 'K', suit: 'd' },
            ] as never,
          }
        : hole,
    )
    feed.tell(4, news({ holeSeats: hands }))
    expect(feed.live.state.faces.shown).toEqual({ [placeOf(1, 2, 6) ?? -1]: ['Ah', 'Kd'] })
  })

  it('deals to people it only hears about after the hand has started', () => {
    const feed = new TableFeed()
    feed.tell(0, news({ stacks: blinds, moments: [first], holeSeats: [] }))
    feed.tell(1, news({ stacks: blinds, moments: [first] }))
    for (const seat of [0, 1, 2])
      expect(holeAt(feed.live.state.hand, placeOf(seat, 2, 6) ?? -1, 0, 8, 0)).not.toBeNull()
    // Nothing is on the felt before the table said so, and the camera knows the viewer is in.
    expect(holeAt(feed.live.state.hand, HERO, 0, 0.9, 0)).toBeNull()
    feed.tell(
      4,
      news({ stacks: blinds, moments: [first], board: [{ rank: '2', suit: 'h' }] as never }),
    )
    expect(cuesFor(feed.live.state.hand)).toEqual([])
  })

  it('deals a run-out while the last bets are drawn in, not after', () => {
    const feed = new TableFeed()
    feed.tell(0, news({ stacks: blinds, moments: [first] }))
    const board = ['2', '7', '9', 'J', 'K'].map((rank) => ({ rank, suit: 'h' })) as never
    const end = {
      ...first,
      serial: 2,
      commits: [],
      sweep: true,
      awards: [{ seat: 0, amount: 150 }],
      awardDelaySeconds: 4,
      truth: { bets: [], pot: 0 },
    }
    feed.tell(
      6,
      news({
        stacks: [
          { seat: 0, amount: 1100 },
          { seat: 1, amount: 900 },
          { seat: 2, amount: 1000 },
        ],
        moments: [first, end],
        board,
      }),
    )
    const { hand, stacks, pot } = feed.live.state
    const when = (kind: string) => hand.find((act) => act.kind === kind)?.at ?? 0
    expect(when('board')).toBeLessThanOrEqual(when('gather'))
    expect(when('win')).toBeGreaterThan(when('gather') + 0.9)
    for (let t = 0; t < 20; t += 0.1) expect(sum(pilesAt(hand, stacks, t, pot))).toBe(3000)
  })

  it('lets the camera go to a showdown the viewer is part of', () => {
    const feed = new TableFeed()
    feed.tell(0, news({ stacks: blinds, moments: [first] }))
    const hands = news({}).holeSeats.map((hole) =>
      hole.seat === 0
        ? hole
        : {
            ...hole,
            shown: [
              { rank: 'A', suit: 'h' },
              { rank: 'K', suit: 'd' },
            ] as never,
          },
    )
    feed.tell(9, news({ stacks: blinds, moments: [first], holeSeats: hands }))
    feed.tell(10, news({ stacks: blinds, moments: [first], holeSeats: hands }))
    // The whole table, and the one hand turned over.
    expect(cuesFor(feed.live.state.hand).length).toBe(2)
  })

  it('keeps the camera in the chair for as long as the viewer has cards', () => {
    const feed = new TableFeed()
    const board = [
      { rank: '2', suit: 'h' },
      { rank: '7', suit: 'd' },
      { rank: '9', suit: 's' },
    ] as never
    feed.tell(0, news({ stacks: blinds, moments: [first] }))
    feed.tell(4, news({ stacks: blinds, moments: [first], board }))
    expect(cuesFor(feed.live.state.hand)).toEqual([])
    const out = news({}).holeSeats.map((hole) =>
      hole.seat === 2 ? { ...hole, mucked: true } : hole,
    )
    const watching = new TableFeed()
    watching.tell(0, news({ stacks: blinds, moments: [first], holeSeats: out }))
    watching.tell(6, news({ stacks: blinds, moments: [first], holeSeats: out, board }))
    expect(cuesFor(watching.live.state.hand).length).toBe(1)
  })
})

describe('two all in, one after the other', () => {
  it('makes room for a neighbour who is already standing, and only for a neighbour', () => {
    arrange(6)
    const hand = (first: number): Act[] => [
      { at: 10, kind: 'allin', seat: first, amount: 500 },
      { at: 14, kind: 'allin', seat: 3, amount: 500 },
    ]
    // The second is still in their chair, with the camera on them.
    const aim = (first: number) => shotAt(cuesFor(hand(first)), 15.4, false).aim[1]
    expect(aim(4)).toBeGreaterThan(aim(0) + 0.15)
  })
})

describe('the viewer all in', () => {
  const hand: Act[] = [
    { at: 1, kind: 'turn', seat: HERO },
    { at: 3, kind: 'allin', seat: HERO, amount: 500 },
  ]
  it('gets up with everybody else, and only once the choice is made', () => {
    const cues = cuesFor(hand)
    const calm = deciding(hand)
    expect(shotAt(cues, 2.9, false, calm).at[1]).toBeCloseTo(chair().at[1], 2)
    expect(shotAt(cues, 9, false, calm).at[1]).toBeGreaterThan(chair().at[1] + 0.2)
    // Somebody who has asked for a still camera keeps one.
    expect(shotAt(cues, 9, true).at).toEqual(chair().at)
  })

  it('sits down again when it is over', () => {
    const over: Act[] = [...hand, { at: 12, kind: 'win', seat: 2, amount: 900, big: false }]
    expect(shotAt(cuesFor(over), 25, false).at[1]).toBeCloseTo(chair().at[1], 2)
  })
})

describe('the sound', () => {
  it('scores a hand the same way every time, in time order', () => {
    const a = score(DEMO_HAND)
    expect(score(DEMO_HAND)).toEqual(a)
    for (let i = 1; i < a.length; i++)
      expect(a[i]?.at ?? 0).toBeGreaterThanOrEqual(a[i - 1]?.at ?? 0)
    expect(a.some((hit) => hit.effect === 'made:land')).toBe(true)
    expect(a.some((hit) => hit.effect === 'pot_push')).toBe(true)
  })

  it('makes a sound for a card only once it is shown being turned', () => {
    // A face-down card going round makes no flip: only the board and a reveal turn cards over.
    const hits = score(DEMO_HAND).filter((hit) => hit.effect === 'card_flip')
    const turned = DEMO_HAND.filter((act) => act.kind === 'board' || act.kind === 'reveal')
    for (const hit of hits)
      expect(turned.some((act) => hit.at >= act.at && hit.at < act.at + STREET.river.done)).toBe(
        true,
      )
  })

  it('plays nothing for a jump in time, so a seek is not a burst', () => {
    const hits = score(DEMO_HAND)
    expect(due(hits, 0, 60)).toEqual([])
    expect(due(hits, 30, 30.1).every((hit) => hit.at > 30 && hit.at <= 30.1)).toBe(true)
  })
})

describe('what players idly do', () => {
  const beats = [6.1, 14.4, 23.2, 31.7, 40.3, 48.8, 57.5, 66.2, 74.9].map((at) => ({
    at,
    gesture: 'bet' as const,
  }))

  it('never depends on something that has not happened yet', () => {
    for (const id of CAST_IDS) {
      const { manner } = STYLISED_CAST[id]
      for (let t = 0; t < 84; t += 0.21) {
        const known = beats.filter((beat) => beat.at <= t)
        expect(poseAt(manner, beats, [], t)).toEqual(poseAt(manner, known, [], t))
      }
    }
  })

  it('is left off, not cut off: no hand jumps when the table calls or a habit runs late', () => {
    for (const id of CAST_IDS) {
      const { manner } = STYLISED_CAST[id]
      let last = poseAt(manner, beats, [], 0)
      // Asked once for each of them: the question costs more than the pose.
      let [most, when] = [0, 0]
      for (let t = 1 / 120; t < 120; t += 1 / 120) {
        const pose = poseAt(manner, beats, [], t)
        const moved = Math.hypot(pose.rx - last.rx, pose.ry - last.ry, pose.rz - last.rz)
        if (!(moved <= most || Number.isNaN(most))) [most, when] = [moved, t]
        last = pose
      }
      expect(most, `${id} at ${when.toFixed(2)}`).toBeLessThan(0.03)
    }
  })

  it('keeps hold of a cigar when the table calls, and puts it back when that is done', () => {
    const smokers = CAST_IDS.filter((id) => STYLISED_CAST[id].drink === 'cigar')
    expect(smokers.length).toBeGreaterThan(0)
    for (const id of smokers) {
      const { manner } = STYLISED_CAST[id]
      let lit = 0
      while (lit < 200 && poseAt(manner, [], [], lit).tip < 0.95) lit += 0.05
      expect(lit).toBeLessThan(200)
      for (const later of [0, 0.7, 1.6]) {
        const call = [{ at: lit + later, gesture: 'fold' as const }]
        const done = lit + later + gestureLength('fold') / manner.tempo
        for (let t = lit + later; t < done; t += 0.02)
          expect(poseAt(manner, call, [], t).hold, `${id} at ${t.toFixed(2)}`).toBe(1)
        expect(poseAt(manner, call, [], done + 2.4).hold).toBe(0)
        // On their feet they still have it.
        const stands = [{ up: lit + later + 1, down: lit + later + 20 }]
        expect(poseAt(manner, call, [], lit + later + 15, stands).hold).toBe(1)
        let last = poseAt(manner, call, [], lit)
        for (let t = lit; t < done + 3; t += 1 / 120) {
          const pose = poseAt(manner, call, [], t)
          const moved = Math.hypot(pose.rx - last.rx, pose.ry - last.ry, pose.rz - last.rz)
          expect(moved, `${id} at ${t.toFixed(2)}`).toBeLessThan(0.03)
          last = pose
        }
      }
    }
  })
})

describe('the carriage for each size of table', () => {
  it("has a chair for everybody, each a shoulder-width from the next and in the viewer's picture", () => {
    for (let others = 1; others <= HERO; others++) {
      const layout = layoutFor(others)
      expect(layout.seats).toHaveLength(others)
      expect(new Set(layout.seats.map((seat) => seat.id)).size).toBe(others)
      for (const [i, seat] of layout.seats.entries()) {
        const next = layout.seats[i + 1]
        if (next !== undefined)
          expect(Math.hypot(seat.x - next.x, seat.z - next.z)).toBeGreaterThan(0.5)
        // The whole head is in the viewer's own picture at 16:9, and the hands on the rail.
        const shot = chair()
        const lens = new THREE.PerspectiveCamera(shot.fov, 16 / 9, 0.1, 20)
        lens.position.set(...shot.at)
        lens.lookAt(...shot.aim)
        lens.updateMatrixWorld()
        for (const [up, wide, toward] of [
          [1.24, 0.13, 0],
          [1.4, 0.05, 0],
          [0.82, 0.2, 0.36],
        ] as const)
          for (const side of [-wide, wide]) {
            const [c, s] = [Math.cos(seat.facing), Math.sin(seat.facing)]
            const seen = new THREE.Vector3(
              seat.x + side * c + toward * s,
              up,
              seat.z - side * s + toward * c,
            ).project(lens)
            expect(Math.max(Math.abs(seen.x), Math.abs(seen.y)), `${i} of ${others}`).toBeLessThan(
              1,
            )
          }
      }
    }
    arrange(6)
  })

  it("deals once to every chair and the viewer, from the conductor's left", () => {
    for (const others of [5, 6, 8]) {
      arrange(others)
      const order = [...SEATS.map((seat) => dealOrder(seat.index)), dealOrder(HERO)]
      expect([...order].sort((a, b) => a - b)).toEqual(order.map((_, i) => i))
    }
    arrange(6)
  })

  it('lays a folded hand on the cards folded before it, whichever chair it came from', () => {
    const at = (seat: number, t: number) => holeAt(DEMO_HAND, seat, 0, t, 0)?.at[1] ?? 9
    // The first two folds of the demonstration: chairs 0 and 4.
    expect(at(0, 14)).toBeCloseTo(FELT + 0.001, 4)
    expect(at(4, 24)).toBeCloseTo(FELT + 0.001 + 2 * 0.0012, 4)
  })

  it('puts every player of a nine-seat table in a chair, in order round the table', () => {
    arrange(8)
    for (const hero of [0, 4, 8]) {
      const places = Array.from({ length: 9 }, (_, seat) => placeOf(seat, hero, 9))
      expect(places[hero]).toBe(HERO)
      expect(places.filter((place) => place !== HERO).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
      expect(placeOf((hero + 1) % 9, hero, 9)).toBe(0)
    }
    arrange(6)
  })
})
