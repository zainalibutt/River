/**
 * Hands on glasses, cups and cigars.
 *
 * The thing is moved and the hand is on it, not the other way about: a glass goes from its place on the
 * rail to the lips by a path of its own, upright until it is tipped, and the hand is wherever a hand
 * holding it has to be. So nothing ever slides in the fingers or stops short of the mouth.
 *
 * How the fingers close on each thing was found by closing the modelled hand on it, joint by joint,
 * until every pad touched and nothing went in. Every hand in the cast is the same, so one set does.
 */

import * as THREE from 'three'
import type { Drink } from './cast'
import type { Pose } from './motion'
import { CIGAR, HANDLE, HOLD } from './props'
import { type Grasped, type Rig, reachWith } from './rig'

type Three = readonly [number, number, number]
type Four = readonly [number, number, number, number]

/** A hand on a thing. Places are toward the thumb, up through the back of the hand and along the fingers. */
export interface Grasp {
  /** The point on the thing's own axis that the hand is about, and which way that axis runs. */
  at: Three
  axis: Three
  /** How far up the thing that point is, in metres. */
  grip: number
  /** Which way round it is held, for something with a handle. */
  ear?: Three
  /** Each finger from the first to the little one: spread, and its three joints, in degrees. */
  fingers: readonly [Four, Four, Four, Four]
  /** The thumb: across the palm, out from it, and its three joints. */
  thumb: readonly [number, number, number, number, number]
}

export const GRASPS: Readonly<Record<Drink, Grasp>> = {
  // Wrapped from the side, the thumb opposite.
  tumbler: {
    at: [-0.0035, -0.0536, 0.0925],
    axis: [0.967, 0.1075, 0.2308],
    grip: 0.0458,
    fingers: [[2.1, -1.7, 26.1, 9.8], [1.9, 1.3, 26.9, 14.8], [-2, 6.8, 19.2, 10.9], [-3.7, 0.5, 11, 2.1]],
    thumb: [-75.5, 31.1, -8.6, -0.7, -9],
  },
  // By the stem, between the thumb and the first two, the others under them.
  martini: {
    at: [0.0202, -0.0526, 0.0795],
    axis: [0.9436, 0.3281, -0.0448],
    grip: 0.0607,
    fingers: [[0.1, 44.3, 55.4, 25], [1.1, 40.8, 46.4, 23.1], [-3.5, 40.2, 41.4, 28.2], [-3.4, 63.2, 53.7, 29.6]],
    thumb: [-55.9, 17.4, -12.6, 14.3, 11.6],
  },
  flute: {
    at: [0.0233, -0.0528, 0.0824],
    axis: [0.9573, 0.2165, 0.1914],
    grip: 0.0689,
    fingers: [[-0.6, 39.5, 41, 17.8], [0.4, 41.3, 48.5, 25], [-1.3, 46.6, 34.6, 21.7], [-3.6, 56, 57.1, 27.4]],
    thumb: [-53.1, 16.1, -7.1, 12.4, 0.9],
  },
  cup: {
    at: [-0.0048, -0.0543, 0.0922],
    axis: [0.9677, 0.1516, 0.2012],
    grip: 0.0401,
    fingers: [[0.2, -2.4, 22.9, 11.1], [3.2, 3.2, 28.7, 14.6], [-2.1, 9.5, 21, 9.1], [-4.9, 7.9, 7.5, 0.5]],
    thumb: [-75.1, 30.3, -8.6, 5.2, -7.7],
  },
  // The handle pinched, the cup well clear of the knuckles.
  tea: {
    at: [0.0078, -0.0674, 0.0957],
    axis: [0.982, 0.1855, -0.0363],
    grip: 0.04,
    ear: [-0.1806, 0.8646, -0.4689],
    fingers: [[1.9, 29.9, 34.8, 16.8], [-6.6, 30.1, 33.3, 26.9], [-2, 27.7, 45.2, 22.2], [-7.6, 85.5, 57.4, 25.7]],
    thumb: [-45.8, 17, 22.9, 7.9, -1.7],
  },
  // Between the first two fingers, near their ends, and the hand all but flat.
  cigar: {
    at: [0.0235, -0.0072, 0.134],
    axis: [0.0606, 0.9982, 0.001],
    grip: 0,
    fingers: [[11, 5, 5, 2], [-5.9, 5, 7, 3], [-5, 18, 20, 12], [-9, 21, 22, 13]],
    thumb: [-20.1, -3.9, 6.1, 10.1, 6],
  },
} // biome-ignore format: a hand a few lines

/** What the last joints of a thumb turn about, in the same terms. */
const THUMB: Three = [0.5127, -0.6837, -0.5193]
/** Which way the lit end of a cigar lies in its dish, round from straight ahead: off to the sitter's right. */
export const LIES = -1.35

/** How an open hand comes to a thing on the rail, and leaves it again. */
interface Coming {
  /** Where it waits before it goes on to the thing: back along its own fingers, off its palm, and to the thumb's side. */
  shy: Three
  /** The fingers' three joints, open, and the thumb's two ways out. */
  open: Three
  thumb: readonly [number, number]
  /** How far up and back it goes round on the way there. */
  round: readonly [up: number, back: number]
  /** Where the fingers point then, to the sitter's left in degrees; for a cigar, how steeply down. */
  heading: number
  elbow: number
}
export const COMES: Record<Drink, Coming> = {
  tumbler: { shy: [0, 0.029, 0.052], open: [-25, 2, 12], thumb: [16, 8], round: [0.083, 0.028], heading: -45, elbow: 0.1 },
  martini: { shy: [0.052, 0.047, -0.013], open: [14, 20, 21], thumb: [2, 6], round: [0.06, 0.073], heading: -40, elbow: 0.1 },
  flute: { shy: [0.032, 0.047, 0.006], open: [-25, 36, 2], thumb: [-20, 16], round: [0.033, 0.098], heading: -48, elbow: 0.1 },
  cup: { shy: [0.042, 0.048, 0.035], open: [-25, 2, 15], thumb: [6, 13], round: [0.05, 0.067], heading: -48, elbow: 0.1 },
  tea: { shy: [0, 0.012, 0.056], open: [-19, 40, 30], thumb: [19, -2], round: [0.07, 0.012], heading: -36, elbow: 0.1 },
  cigar: { shy: [0.054, -0.017, 0.009], open: [17, -20, 7], thumb: [15, -10], round: [0.125, -0.003], heading: 23, elbow: 0.35 },
} // biome-ignore format: a table

/** How the arm brings each thing up: where the fingers point, to the sitter's left in degrees, and how far
 * out the elbow is; held out in front, and at the lips. Whatever is held from the side comes up with the
 * elbow by the ribs. */
interface Raised {
  points: readonly [before: number, lips: number]
  elbow: readonly [before: number, lips: number]
}
export const RAISED: Record<Exclude<Drink, 'cigar'>, Raised> = {
  tumbler: { points: [25, 85], elbow: [0.1, 0.2] },
  martini: { points: [30, 85], elbow: [0.3, 0.42] },
  flute: { points: [30, 85], elbow: [0.3, 0.42] },
  cup: { points: [25, 85], elbow: [0.1, 0.18] },
  tea: { points: [25, 58], elbow: [0.1, 0.2] },
}
/** How far over a thing goes to be drunk from, in degrees. */
export const TILTS: Readonly<Record<Exclude<Drink, 'cigar'>, number>> = {
  tumbler: 24,
  martini: 30,
  flute: 36,
  cup: 22,
  tea: 20,
}
/** Over toward the face already as it arrives there. */
const LEANS = 7
/** The way out from the face that a thing is brought in along: a little to the hand's own side. */
const ASIDE = -12
/** And how far out it goes round between there and where it is held. */
const ROUND = 0.045
/** Held out in front between the rail and the lips, from the middle of the chest. */
const BEFORE: Three = [-0.13, 0.03, 0.27]
/** And a cigar, by the shoulder: where it is, which way it burns, and which way the fingers point. */
const WAITING = {
  at: [-0.2, 0.2, 0.25] as Three,
  burns: [-0.52, -0.07, 0.85] as Three,
  fingers: [0.17, 0.75, 0.63] as Three,
  elbow: 0.23,
}
/** The same at the lips: the fingers up past the cheek and not across the nose. */
const DRAWN = {
  burns: [-0.294, -0.275, 0.915] as Three,
  fingers: [0.517, 0.829, 0.213] as Three,
  elbow: 0.25,
}

/**
 * Where each mouth parts, up the head from its own joint, in metres: measured on every face with the lips
 * as they are to drink.
 */
const PARTS: Readonly<Record<string, number>> = {
  okoro: 0.052, marlowe: 0.048, ines: 0.055, wren: 0.053, sato: 0.05, dolores: 0.052, rafa: 0.052, noor: 0.052,
  amara: 0.05, baptiste: 0.048, ingrid: 0.047, harjit: 0.051, lucia: 0.054, anton: 0.045, mei: 0.056, samira: 0.051,
  avery: 0.051, quinn: 0.053,
} // biome-ignore format: a table
/** How far the lips stand out from that joint, and how far under the parting a rim rests. */
const LIPS = 0.1265
const UNDER = 0.0035
/** How far a cigar goes between them: only just, where a moustache would meet the fingers. */
const BITE = 0.008
const BITES: Readonly<Record<string, number>> = { anton: 0.002 }

const v = (from: Three) => new THREE.Vector3(...from)
const UP = new THREE.Vector3(0, 1, 0)
const RAD = Math.PI / 180

/** Everything about a grasp that does not change from one frame to the next. */
export interface Holding {
  kind: Drink
  grasp: Grasp
  /** From the thing's own axes to the hand's, and the point it is held at in the hand's own frame. */
  turn: THREE.Quaternion
  at: THREE.Vector3
  joints: { shut: THREE.Quaternion[]; open: THREE.Quaternion[] }
  parting: number
  bite: number
  /** How far round a handle is from where the fingers point. */
  ear: number
  /** The point it is held at, in its own frame. */
  from: THREE.Vector3
}

export function holding(rig: Rig, kind: Drink, id: string): Holding {
  const arm = rig.arms.r
  const grasp = GRASPS[kind]
  const inBone = ([t, b, o]: Three) =>
    new THREE.Vector3()
      .addScaledVector(arm.thumbAxis, t)
      .addScaledVector(arm.backAxis, b)
      .addScaledVector(arm.outAxis, o)
  const about = (axis: THREE.Vector3, degrees: number) =>
    new THREE.Quaternion().setFromAxisAngle(axis, degrees * RAD)
  const bend = inBone(THUMB).normalize()
  const comes = COMES[kind]
  const joints = (wide: boolean) => {
    const all: THREE.Quaternion[] = []
    grasp.fingers.forEach(([spread, ...shut], f) => {
      // For a cigar the first two only part a little further; for a glass they all straighten.
      const part = wide && kind === 'cigar' ? (comes.open[f] ?? 0) : 0
      const bends = wide && kind !== 'cigar' ? comes.open.map((angle) => angle + f * 3) : shut
      bends.forEach((angle, i) => {
        const turned = about(arm.curlAxis, angle)
        all.push(i === 0 ? about(arm.backAxis, spread + part).multiply(turned) : turned)
      })
    })
    const [over, out, ...rest] = grasp.thumb
    rest.forEach((angle, i) => {
      const turned = about(bend, angle)
      const root = about(arm.outAxis, over + (wide ? comes.thumb[0] : 0))
      root.multiply(about(arm.backAxis, out + (wide ? comes.thumb[1] : 0)))
      all.push(i === 0 ? root.multiply(turned) : turned)
    })
    return all
  }
  // The thing's own axes in the hand: up it, and where the fingers point, square to that.
  const up = inBone(grasp.axis).normalize()
  const out = arm.outAxis.clone().addScaledVector(up, -arm.outAxis.dot(up)).normalize()
  const across = new THREE.Vector3().crossVectors(up, out)
  const turn = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(across, up, out),
  )
  let ear = 0
  if (grasp.ear !== undefined) {
    const to = inBone(grasp.ear)
    ear = Math.atan2(to.dot(across), to.dot(out))
  }
  return {
    kind,
    grasp,
    turn,
    at: inBone(grasp.at),
    joints: { shut: joints(false), open: joints(true) },
    parting: PARTS[id] ?? 0.051,
    bite: BITES[id] ?? BITE,
    ear,
    from: new THREE.Vector3(
      Math.sin(ear) * (grasp.ear === undefined ? 0 : HANDLE.out),
      grasp.grip,
      Math.cos(ear) * (grasp.ear === undefined ? 0 : HANDLE.out),
    ),
  }
}

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k

const spot = new THREE.Vector3()
const chestTurn = new THREE.Quaternion()
const headTurn = new THREE.Quaternion()
const chestAt = new THREE.Vector3()
const headAt = new THREE.Vector3()
const lips = new THREE.Vector3()
const ahead = new THREE.Vector3()
const before = new THREE.Vector3()
const axis = new THREE.Vector3()
const point = new THREE.Vector3()
const other = new THREE.Vector3()
const side = new THREE.Vector3()
const basis = new THREE.Matrix4()
const turned = new THREE.Quaternion()
const inverse = new THREE.Quaternion()
const handTurn = new THREE.Quaternion()
const carriedTurn = new THREE.Quaternion()
const burns = new THREE.Vector3()
const fingers = new THREE.Vector3()

/** Where a bone is, and how it is turned, in the sitter's own frame. */
function boneAt(rig: Rig, names: readonly string[], at: THREE.Vector3, turn: THREE.Quaternion) {
  at.set(0, 0, 0)
  turn.identity()
  for (const name of names) {
    const bone = rig.bones.get(name) as THREE.Object3D
    at.add(spot.copy(bone.position).applyQuaternion(turn))
    turn.multiply(bone.quaternion)
  }
}

/** A rotation that takes a thing's up to `up` and the way its fingers point as near `along` as it can. */
function facing(up: THREE.Vector3, along: THREE.Vector3, out: THREE.Quaternion) {
  side.crossVectors(up, along).normalize()
  other.crossVectors(side, up)
  return out.setFromRotationMatrix(basis.makeBasis(side, up, other))
}

/** The hand of somebody with a cigar, by which way that burns and how near the fingers may point along `fingers`. */
function smoker(has: Holding, burns: THREE.Vector3, fingers: THREE.Vector3, out: THREE.Quaternion) {
  axis.copy(burns).normalize()
  return facing(axis, fingers, out).multiply(inverse.copy(has.turn).invert())
}

export interface Thing {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
}

const grasped: Grasped = {
  at: new THREE.Vector3(),
  turn: new THREE.Quaternion(),
  w: 0,
  elbow: 0,
  joints: [],
}
for (let i = 0; i < 15; i++) grasped.joints.push(new THREE.Quaternion())

/** The lips of somebody posed as they are now, in their own frame. */
export function lipsOf(rig: Rig, parting: number, into: THREE.Vector3): THREE.Vector3 {
  boneAt(rig, ['pelvis', 'spine', 'chest', 'neck', 'head'], headAt, headTurn)
  return into.set(0, parting, LIPS).applyQuaternion(headTurn).add(headAt)
}

/**
 * Puts the thing where it is at this moment and the hand on it. `place` is where it stands when nobody has
 * it, and `laid` how a cigar lies there; both are in the sitter's own frame, as is what comes back.
 */
export function hold(
  rig: Rig,
  pose: Pose,
  has: Holding,
  place: THREE.Vector3,
  laid: THREE.Quaternion,
  thing: Thing,
): void {
  const arm = rig.arms.r
  const { kind } = has
  const near = Math.min(1, Math.max(0, pose.near))
  const lift = Math.min(1, Math.max(0, pose.lift))
  const carried = 1 - (1 - lift) * (1 - near)
  boneAt(rig, ['pelvis', 'spine', 'chest'], chestAt, chestTurn)
  lipsOf(rig, has.parting, lips)
  ahead
    .set(0, 0, 1)
    .applyQuaternion(headTurn)
    .setY(0)
    .normalize()
    .applyAxisAngle(UP, ASIDE * RAD)

  if (kind === 'cigar') {
    before.copy(v(WAITING.at)).applyQuaternion(chestTurn).add(chestAt)
    // In the dish the hand is square to it, and comes down on it as steeply as there is room for.
    burns.set(0, 0, 1).applyQuaternion(laid)
    const dips = COMES.cigar.heading * RAD
    fingers.set(-burns.z, 0, burns.x).normalize()
    if (fingers.z < 0) fingers.negate()
    fingers.multiplyScalar(Math.cos(dips)).setY(-Math.sin(dips))
    smoker(has, burns, fingers, handTurn)
    // It lies the same way in the fingers from first to last.
    turned.copy(handTurn).invert().multiply(laid)
    smoker(has, burns.copy(v(WAITING.burns)), fingers.copy(v(WAITING.fingers)), carriedTurn)
    handTurn.slerp(carriedTurn, smooth(lift * 1.15))
    smoker(has, burns.copy(v(DRAWN.burns)), fingers.copy(v(DRAWN.fingers)), carriedTurn)
    other.set(0, 0, 1).applyQuaternion(headTurn).setY(0).normalize()
    carriedTurn.premultiply(chestTurn.setFromUnitVectors(FORWARD, other))
    handTurn.slerp(carriedTurn, near)
    thing.quaternion.copy(handTurn).multiply(turned)
    // From the point between the fingers: on the rail, by the shoulder, and with its end in the lips.
    axis.set(0, 0, 1).applyQuaternion(thing.quaternion)
    thing.position.copy(place).lerp(before, lift)
    lips.addScaledVector(axis, CIGAR.mouth - has.bite)
    thing.position.lerp(lips, near).addScaledVector(ahead, ROUND * 4 * near * (1 - near))
    point.copy(thing.position)
  } else {
    const how = HOLD[kind]
    const { points } = RAISED[kind]
    before.copy(v(BEFORE)).applyQuaternion(chestTurn).add(chestAt)
    before.y -= has.grasp.grip
    const heading = mix(mix(COMES[kind].heading, points[0], lift), points[1], near) * RAD
    // Over toward the face, about the line across it.
    const over = (LEANS * near + (TILTS[kind] - LEANS) * Math.max(0, pose.tip)) * RAD
    side.crossVectors(UP, ahead).normalize()
    axis.copy(UP).applyAxisAngle(side, -over)
    point.set(Math.sin(heading), 0, Math.cos(heading)).applyAxisAngle(side, -over)
    facing(axis, point, thing.quaternion)
    // The near edge of the rim on the lower lip.
    side.copy(ahead).addScaledVector(axis, -ahead.dot(axis)).normalize()
    lips.addScaledVector(side, how.lip - 0.002).addScaledVector(axis, -how.rim)
    lips.y -= UNDER
    thing.position.copy(place).lerp(before, lift)
    // Set down edge first: it stands on that edge until it is upright.
    thing.position.y += how.foot * Math.sin(Math.abs(over)) * (1 - carried)
    thing.position.lerp(lips, near)
    point.copy(has.from).applyQuaternion(thing.quaternion).add(thing.position)
    handTurn.copy(thing.quaternion).multiply(inverse.copy(has.turn).invert())
  }

  // The hand: on it, or still open and a little way off.
  // Shut before it has gone three millimetres: nothing is lifted by a hand still on its way.
  const on = Math.max(Math.min(1, Math.max(0, pose.hold)), smooth(carried / 0.009))
  const off = 1 - smooth(on / 0.6)
  const shut = smooth((on - 0.45) / 0.55)
  const { shy, round } = COMES[kind]
  other.copy(has.at).multiplyScalar(-1)
  other
    .addScaledVector(arm.outAxis, -shy[0] * off)
    .addScaledVector(arm.backAxis, shy[1] * off)
    .addScaledVector(arm.thumbAxis, shy[2] * off)
  grasped.at.copy(point).add(other.applyQuaternion(handTurn))
  grasped.turn.copy(handTurn)
  // Off its place it is in the hand, whatever else is said of that arm: it goes nowhere by itself.
  grasped.w = Math.max(Math.min(1, Math.max(0, pose.reach)), smooth(carried / 0.03))
  const elbow = kind === 'cigar' ? [WAITING.elbow, DRAWN.elbow] : RAISED[kind].elbow
  grasped.elbow = mix(mix(COMES[kind].elbow, elbow[0] ?? 0, lift), elbow[1] ?? 0, near)
  // Round behind what it is going to and not across it.
  const wide = off * Math.sin(Math.PI * grasped.w)
  grasped.at.y += round[0] * wide
  grasped.at.z -= round[1] * wide
  has.joints.shut.forEach((joint, i) => {
    grasped.joints[i]?.copy(has.joints.open[i] ?? joint).slerp(joint, shut)
  })
  reachWith(rig, pose, grasped)
}

const FORWARD = new THREE.Vector3(0, 0, 1)
