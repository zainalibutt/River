/**
 * A body on its feet, going somewhere.
 *
 * The feet come first. Each footfall has its place on the carpet and stays there from the heel coming down
 * to the toe leaving it; the hips are carried over them, and everything above balances what the hips do.
 * So no foot can slide, whatever the pace. Sitting down is the same that ends an all-in: this hands over
 * to it with both feet already where that wants them.
 */

import * as THREE from 'three'
import {
  absent,
  besides,
  chairAt,
  DOWN_BY,
  ease,
  HIPS,
  hitched,
  pulling,
  RISES,
  round,
  SETTLED,
  SHY,
  type Walk,
  walkOf,
} from './coming'
import { chance, type Pose, RISE, rest } from './motion'
import type { Rig } from './rig'
import { SEATS } from './stage'

const RAD = Math.PI / 180
/** Of a step's time, counted from the foot being level with the other: when a foot comes down and when it leaves. */
const [LANDS, LEAVES] = [-0.5, 0.7]
/** The heel and the ball of a shoe, from the ankle, and how high an ankle is over the floor. */
const HEEL = { y: -0.1, z: -0.06 }
const TOE = { y: -0.1, z: 0.165 }
const ANKLE = 0.105
/** Length of a leg from hip to ankle with a little left in the knee. */
const LEG = 0.8595 * 0.997
const HIP = { x: 0.085, y: -0.015, z: 0.02 }

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
const bump = (x: number, from: number, to: number, soft = 0.35) =>
  ease((x - from) / soft) * (1 - ease((x - to) / soft))

/** An ankle in the room, and how far the foot is tipped: toes down is positive. In radians. */
export interface Foot {
  x: number
  y: number
  z: number
  facing: number
  pitch: number
  /** On the floor, or on its way. */
  down: boolean
}

/** Where the ankle is over a foot that stands at a place, tipped about whichever end is on the floor. */
function tipped(place: { x: number; z: number; facing: number }, pitch: number): Foot {
  const about = pitch > 0 ? TOE : HEEL
  const [c, d] = [Math.cos(pitch), Math.sin(pitch)]
  // From the point on the floor back up to the ankle, turned with the shoe.
  const [y, z] = [-about.y * c + about.z * d, about.z - (about.z * c + about.y * d)]
  return {
    x: place.x + Math.sin(place.facing) * z,
    y: ANKLE + about.y + y,
    z: place.z + Math.cos(place.facing) * z,
    facing: place.facing,
    pitch,
    down: true,
  }
}

/** Both feet at a moment of a walk. */
export function feetAt(walk: Walk, time: number): { l: Foot; r: Foot } {
  const { way } = walk
  const { steps } = way.at(time)
  const one = (left: boolean): Foot => {
    // The last footfall of this foot that has begun to come down.
    let n = Math.floor(steps - LANDS)
    if (way.foot(n).left !== left) n--
    const since = steps - n
    const here = way.foot(n)
    const next = way.foot(n + 2)
    const near = Math.hypot(next.x - here.x, next.z - here.z)
    const long = clamp(near / 1.25, 0, 1)
    const came = clamp(way.length(n) / 0.62, 0, 1)
    const landed = -17 * RAD * came
    const pushed = 36 * RAD * long
    if (since <= LEAVES || near < 0.004) {
      const flat = ease((since - LANDS) / 0.2)
      const rising = near < 0.004 ? 0 : ease((since - 0.12) / (LEAVES - 0.12)) ** 1.3
      return tipped(here, landed * (1 - flat) + pushed * rising)
    }
    const u = (since - LEAVES) / (2 + LANDS - LEAVES)
    const k = u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)
    const to = -17 * RAD * clamp(way.length(n + 2) / 0.62, 0, 1)
    const [from, there] = [tipped(here, pushed), tipped(next, to)]
    const pitch = mix(pushed * (1 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 2.4))), to, ease(u * 1.35)) // biome-ignore format: one angle
    return {
      x: mix(from.x, there.x, k),
      y: mix(from.y, there.y, ease(u)) + Math.sin(Math.PI * u) * (0.022 + 0.035 * long),
      z: mix(from.z, there.z, k),
      facing: here.facing + round(here.facing, next.facing) * ease(u),
      pitch,
      down: false,
    }
  }
  return { l: one(true), r: one(false) }
}

/** How high the hips can be carried over both feet. */
function carried(walk: Walk, time: number): number {
  const { x, z, facing } = walk.way.at(time)
  const feet = feetAt(walk, time)
  let high = 0.56 + RISE
  for (const [foot, side] of [
    [feet.l, 1],
    [feet.r, -1],
  ] as const) {
    const hx = x + side * HIP.x * Math.cos(facing) + HIP.z * Math.sin(facing)
    const hz = z - side * HIP.x * Math.sin(facing) + HIP.z * Math.cos(facing)
    const off = Math.hypot(foot.x - hx, foot.z - hz)
    high = Math.min(high, foot.y + Math.sqrt(Math.max(0.2, LEG * LEG - off * off)) - HIP.y)
  }
  return high
}

/** Everything about somebody on their way at a moment. */
export interface Moving {
  /** The frame the body is posed in, on the floor. */
  x: number
  z: number
  facing: number
  hidden: boolean
  time: number
  /** Seconds since they began to sit, on the clock. */
  since: number
  walk: Walk
  /** How far the legs are walking, and the arms hanging, 0 to 1. */
  legs: number
  left: number
  right: number
  feet: { l: Foot; r: Foot }
  hips: { aside: number; up: number; turn: number; roll: number }
  swing: number
}

const spot = new THREE.Vector3()
/** The feet of somebody sitting, in the frame of the seat. */
const SAT = 0.37
/** Legs as they are for anybody who is not walking. */
export function planted(rig: Rig): void {
  rig.feet.l.z = rig.feet.r.z = SAT
}

/** How far out from their place at the table somebody is: they sit down short of it, and get up the same way. */
const shortOf = (walk: Walk, t: number): number =>
  walk.way.kind === 'in'
    ? SHY * (1 - hitched(t - walk.done))
    : SHY * ease((t - walk.sets + RISES - 0.05) / 0.5)

/** Where they are, or null when they are sitting at the table like anybody else. */
export function movingAt(walks: readonly Walk[], place: number, t: number): Moving | null {
  const walk = walkOf(walks, place, t)
  const seat = SEATS[place]
  if (walk === undefined || seat === undefined) return null
  const { way } = walk
  const [time, since] = [walk.into(t), t - walk.done]
  const coming = way.kind === 'in'
  if (coming ? since >= SETTLED : t < walk.sets - RISES) return null
  const { x, z, facing, steps } = way.at(time)
  // Set down short of the rail, and drawn in with the chair.
  const shift = SHY - shortOf(walk, t)
  const at = {
    x: x - HIPS * Math.sin(facing) + shift * Math.sin(seat.facing),
    z: z - HIPS * Math.cos(facing) + shift * Math.cos(seat.facing),
  }
  // The foot the weight is on: 1 is the left.
  const left = way.foot(0).left ? 0 : 1
  const beat = Math.PI * (steps - left)
  const { gait } = way
  const lively = ease((way.at(time).speed - 0.1) / 0.75)
  const legs = coming ? 1 - ease(since / 0.34) : ease((time + 0.3) / 0.3)
  let up = 0
  if (legs > 0) {
    let all = 0
    for (let i = -3; i <= 3; i++) {
      const w = 4 - Math.abs(i)
      up += w * carried(walk, time + i * 0.035)
      all += w
    }
    up /= all
  }
  const hang = coming ? 1 - ease((since + 0.5) / 0.6) : ease((time + 0.45) / 0.7)
  return {
    ...at,
    facing,
    hidden: absent(walk, t),
    time,
    since,
    walk,
    legs,
    left: hang,
    right: hang,
    feet: feetAt(walk, time),
    hips: {
      aside: 0.024 * Math.cos(beat - 0.1 * Math.PI) * ease((way.at(time).speed - 0.05) / 0.3),
      up,
      // The hip of the leg in front is in front.
      turn: -gait.turn * Math.cos(beat + 0.4 * Math.PI) * lively,
      roll: gait.sway * Math.cos(beat - 0.02 * Math.PI) * lively,
    },
    swing: Math.cos(beat + 0.42 * Math.PI) * lively,
  }
}

/** A face, or a thing, from where somebody's own head is: to their left and down, in degrees. */
function toward(moving: Moving, x: number, y: number, z: number): { yaw: number; pitch: number } {
  const [dx, dz] = [x - moving.x, z - moving.z]
  const yaw = round(moving.facing, Math.atan2(dx, dz)) / RAD
  return { yaw: clamp(yaw, -78, 78), pitch: Math.atan2(1.62 - y, Math.hypot(dx, dz)) / RAD }
}

/** What the hands do at the table first, and what a face does, are the table's; the rest is the walk's. */
const OWN = new Set<string>(['lid', 'smileL', 'smileR', 'frown', 'tight', 'browUpL', 'browUpR', 'furrow', 'open', 'part', 'pucker', 'squint', 'swell', 'roll']) // biome-ignore format: a list

/** Which way a chair is, in the room, with somebody getting into it: the top of its back at the side they come round. */
function gripAt(moving: Moving, t: number, into: THREE.Vector3): THREE.Vector3 {
  const { way } = moving.walk
  const seat = SEATS[way.place]
  if (seat === undefined) return into
  const chair = chairAt(moving.walk, t) ?? { back: 0, side: 0, turn: 0 }
  const a = way.side * 0.62
  // On the roll along the top, in the chair's own frame.
  const [x, z] = [Math.sin(a) * 0.325, -Math.cos(a) * 0.3 + 0.03]
  const [c, d] = [Math.cos(chair.turn), Math.sin(chair.turn)]
  const [sx, sz] = [x * c + z * d + chair.side, -x * d + z * c - chair.back]
  const [e, f] = [Math.cos(seat.facing), Math.sin(seat.facing)]
  return into.set(seat.x + sx * e + sz * f, 0.955, seat.z - sx * f + sz * e)
}

/**
 * Turns the pose the table would have them in into the one they are in. `pose` is of somebody standing at
 * their place who sits down when the walking is done, which is where this ends.
 */
export function walkPose(rig: Rig, pose: Pose, moving: Moving, t: number, drinks: boolean): void {
  const { walk, time, since, hips } = moving
  const { way } = walk
  const { gait } = way
  const coming = way.kind === 'in'
  const seat = SEATS[way.place]
  if (seat === undefined) return
  const k = coming ? ease((since + 0.45) / 0.85) : 1 - ease((time + 0.35) / 0.7)

  const own = rest()
  for (const channel of ['reach', 'hold', 'lift', 'near', 'tip'] as const)
    own[channel] = pose[channel]
  own.rise = own.plant = own.step = 1
  const chest = -hips.turn * 1.75
  own.twist = chest
  own.tilt = -hips.roll * 1.25
  own.lean = gait.lean + 1.2 * Math.cos(2 * Math.PI * way.at(time).steps)
  own.rc = own.lc = 0.2

  // Where they look: where they are going, over to the table, at the chair, and at whoever is beside it.
  const ahead = way.at(Math.min(way.lasts, Math.max(0, time) + 0.9))
  let gaze = { yaw: 0, pitch: 3 }
  if (Math.hypot(ahead.x - moving.x, ahead.z - moving.z) > 0.3)
    gaze = { yaw: toward(moving, ahead.x, 1.5, ahead.z).yaw, pitch: 3 }
  const over = (point: { yaw: number; pitch: number }, w: number) => {
    gaze = { yaw: mix(gaze.yaw, point.yaw, w), pitch: mix(gaze.pitch, point.pitch, w) }
  }
  const late = 0.5 * chance(way.place * 2.7, 4)
  const table = toward(moving, 0, 1.0, 0)
  let nod = 0
  if (coming) {
    over(table, 0.85 * bump(time, way.through + 0.35 + late, way.holds - 1.25))
    over(toward(moving, seat.x, 0.9, seat.z), 0.8 * bump(time, way.holds - 0.65, way.holds + 0.3))
    const side = besides(way.place)
    const near = SEATS[side.length < 2 || way.side < 0 ? (side[0] ?? 0) : (side[1] ?? 0)]
    if (near !== undefined && way.lasts - way.holds > 0.9)
      over(
        toward(moving, near.x, 1.22, near.z),
        0.9 * bump(time, way.holds + 0.62, way.lasts - 0.3, 0.3),
      )
    const at = way.lasts - 0.62
    nod = Math.sin(Math.PI * clamp((time - at) / 0.42, 0, 1)) ** 2 * 9
  } else {
    // A last look at whoever they have been sitting with.
    over(table, 0.8 * bump(time, -0.6, 0.15))
    nod = Math.sin(Math.PI * clamp((time + 0.45) / 0.45, 0, 1)) ** 2 * 9
  }
  const turned = gaze.yaw - hips.turn - chest
  own.hy = clamp(turned * 0.8, -62, 62)
  own.gy = clamp(turned * 0.2, -14, 14)
  own.hp = gaze.pitch * 0.75 - gait.chin * (1 - 0.5 * ease(gaze.pitch / 20)) + nod
  own.gp = gaze.pitch * 0.25
  own.hr = -hips.roll * 0.8
  // The left hand, on the back of the chair.
  const holding = coming
    ? bump(time, way.holds - 0.62, way.holds + 0.42, 0.58)
    : bump(time, way.holds - 0.85, way.holds - 0.05, 0.56)
  const rested: Partial<Pose> = { lx: pose.lx, ly: pose.ly, lz: pose.lz, lp: pose.lp, lw: pose.lw, lr: pose.lr } // biome-ignore format: a hand
  Object.assign(own, rested)
  if (holding > 0) {
    gripAt(moving, t, spot)
    spot.x -= moving.x
    spot.z -= moving.z
    const [c, d] = [Math.cos(moving.facing), Math.sin(moving.facing)]
    const [x, z] = [spot.x * c - spot.z * d, spot.x * d + spot.z * c]
    // The wrist is this side of what the palm is on.
    const far = Math.max(0.05, Math.hypot(x - 0.18, z))
    const { wrist } = rig.arms.l
    own.lx = mix(own.lx, x - ((x - 0.18) / far) * 0.075 - wrist.x, holding)
    own.ly = mix(own.ly, spot.y + 0.035 - wrist.y, holding)
    own.lz = mix(own.lz, z - (z / far) * 0.075 - wrist.z, holding)
    for (const channel of ['lp', 'lw', 'lr'] as const) own[channel] *= 1 - holding
    own.lc = mix(own.lc, 0.42, holding)
    // Reached for with the shoulder as well.
    own.twist += clamp(x - 0.15, -0.3, 0.3) * 30 * holding
    own.lean += clamp(z - 0.3, 0, 0.3) * 40 * holding
    moving.left *= 1 - holding
  }

  // The hands stay on the rail while the chair is drawn in under them.
  const short = shortOf(walk, t)
  for (const channel of Object.keys(own) as (keyof Pose)[]) {
    if (OWN.has(channel)) continue
    pose[channel] = mix(own[channel], pose[channel], k)
  }
  pose.rz += short * k
  pose.drawn *= 1 - short / SHY
  // Unless that one is on a hip.
  pose.lz += short * k * ease((pose.lz + 0.28) / 0.18)
  if (coming) {
    // Still out from the table they lean to it, with their hands on the near side of the rail.
    const out = (short / SHY) * ease((since - 0.75) / 0.6)
    pose.lean += 8 * out
    pose.rz -= 0.05 * out
    pose.lz -= 0.05 * out * ease((pose.lz + 0.28) / 0.18)
    const pull = pulling(since)
    pose.lean += 5 * pull
    pose.shrug += 1.6 * pull
    pose.rise += 0.03 * pull
    // The weight arrives, and the back gives to it.
    const landed = since - DOWN_BY
    if (landed > 0 && landed < 0.7) pose.lean += 2.2 * Math.sin((Math.PI * landed) / 0.7) ** 2
  }
  rig.feet.l.z = rig.feet.r.z = SAT + short * (1 - pose.step)

  if (drinks) {
    // What they came in with goes down in its holder before they do, and is taken up again to go.
    const lift = coming ? 1 - ease((since + 0.4) / 0.85) : ease((t - walk.sets + 0.75) / 0.8)
    const hold = coming ? 1 - ease((since - 0.47) / 0.2) : ease((t - walk.sets + 0.95) / 0.2)
    const reach = coming ? 1 - ease((since - 0.62) / 0.5) : ease((t - walk.sets + 1.45) / 0.5)
    // Somebody called away with it at their lips brings it down from there.
    pose.reach = Math.max(own.reach, reach)
    pose.hold = Math.max(own.hold, hold)
    pose.lift = Math.max(own.lift, lift)
    pose.near = own.near
    pose.tip = own.tip
    pose.drum *= 1 - reach
    moving.right = 0
  }
}

const [vx, vz] = [new THREE.Vector3(), new THREE.Vector3()]
const matrix = new THREE.Matrix4()
function basis(along: THREE.Vector3, normal: THREE.Vector3, out: THREE.Quaternion) {
  vx.copy(normal).addScaledVector(along, -normal.dot(along)).normalize()
  vz.crossVectors(vx, along)
  return out.setFromRotationMatrix(matrix.makeBasis(vx, along, vz))
}
const euler = new THREE.Euler()
const turn = new THREE.Quaternion()
const trunk = new THREE.Quaternion()
const [upper, lower] = [new THREE.Quaternion(), new THREE.Quaternion()]
const [dirA, dirB, normal] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const [joint, ankle, pole] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const footTurn = new THREE.Quaternion()

interface Limb {
  thigh: THREE.Object3D
  shin: THREE.Object3D
  foot: THREE.Object3D
  a: number
  b: number
  thighBack: THREE.Quaternion
  shinBack: THREE.Quaternion
}
const LIMBS = new WeakMap<Rig, { l: Limb; r: Limb }>()
/** The legs as they were made, bent at the knee as they are in a chair. */
function limbsOf(rig: Rig) {
  const had = LIMBS.get(rig)
  if (had !== undefined) return had
  const limb = (side: 'l' | 'r'): Limb => {
    const [thigh, shin, foot] = [`thigh_${side}`, `shin_${side}`, `foot_${side}`].map(
      (name) => rig.bones.get(name) as THREE.Object3D,
    ) as [THREE.Object3D, THREE.Object3D, THREE.Object3D]
    const [a, b] = [shin.position.clone(), foot.position.clone()]
    const [da, db] = [a.clone().normalize(), b.clone().normalize()]
    const plane = new THREE.Vector3().crossVectors(da, db).normalize()
    return {
      thigh,
      shin,
      foot,
      a: a.length(),
      b: b.length(),
      thighBack: basis(da, plane, new THREE.Quaternion()).invert(),
      shinBack: basis(db, plane, new THREE.Quaternion()).invert(),
    }
  }
  const made = { l: limb('l'), r: limb('r') }
  LIMBS.set(rig, made)
  return made
}

/** The legs, hips and hanging arms of a walk, over the pose that has just been put on. */
export function walkBody(rig: Rig, pose: Pose, moving: Moving): void {
  const { legs, hips } = moving
  const bone = (name: string) => rig.bones.get(name) as THREE.Object3D
  const pelvis = bone('pelvis')
  if (legs > 0) {
    turn.setFromEuler(euler.set(pose.lean * 0.3 * RAD, hips.turn * RAD, hips.roll * RAD, 'YXZ'))
    pelvis.quaternion.slerp(turn, legs)
    pelvis.position.x = mix(pelvis.position.x, rig.seat.x + hips.aside, legs)
    // Getting up or letting themselves down is not the walk's to undo.
    pelvis.position.y += (hips.up - 0.56 - RISE) * legs
    pelvis.position.z = mix(pelvis.position.z, HIPS, legs)
    const limbs = limbsOf(rig)
    const [c, d] = [Math.cos(moving.facing), Math.sin(moving.facing)]
    for (const side of ['l', 'r'] as const) {
      const { thigh, shin, foot, a, b, thighBack, shinBack } = limbs[side]
      const to = moving.feet[side]
      const [dx, dz] = [to.x - moving.x, to.z - moving.z]
      ankle.set(dx * c - dz * d, to.y, dx * d + dz * c)
      joint.copy(thigh.position).applyQuaternion(pelvis.quaternion).add(pelvis.position)
      const facing = round(moving.facing, to.facing)
      dirB.copy(ankle).sub(joint)
      const span = Math.min(dirB.length(), (a + b) * 0.9995)
      dirB.normalize()
      // Knees go the way the toes do, and a little out.
      pole.set(Math.sin(facing * 0.7) + (side === 'l' ? 0.06 : -0.06), 0.1, Math.cos(facing * 0.7))
      pole.addScaledVector(dirB, -pole.dot(dirB)).normalize()
      const along = (a * a - b * b + span * span) / (2 * span)
      const out = Math.sqrt(Math.max(0, a * a - along * along))
      dirA.copy(dirB).multiplyScalar(along).addScaledVector(pole, out)
      ankle.copy(dirB).multiplyScalar(span)
      dirB.copy(ankle).sub(dirA).normalize()
      dirA.normalize()
      normal.crossVectors(pole, ankle).normalize()
      basis(dirA, normal, upper).multiply(thighBack)
      basis(dirB, normal, lower).multiply(shinBack)
      footTurn.setFromEuler(euler.set(to.pitch, facing, 0, 'YXZ'))
      thigh.quaternion.slerp(turn.copy(pelvis.quaternion).invert().multiply(upper), legs)
      shin.quaternion.slerp(turn.copy(upper).invert().multiply(lower), legs)
      foot.quaternion.slerp(turn.copy(lower).invert().multiply(footTurn), legs)
    }
  }
  for (const side of ['l', 'r'] as const) {
    const w = side === 'l' ? moving.left : moving.right
    if (w <= 0) continue
    const arm = rig.arms[side]
    trunk.copy(pelvis.quaternion)
    trunk.multiply(bone('spine').quaternion).multiply(bone('chest').quaternion)
    trunk.multiply(arm.clavicle.quaternion)
    // Against the leg on its own side, further forward than back, the elbow giving more in front.
    const swing = (side === 'l' ? -1 : 1) * moving.swing
    const { arms, wide } = moving.walk.way.gait
    const reach = (swing * arms + 0.12 * arms - 1) * RAD
    const bend = (13 + arms * 0.55 * (1 + swing)) * RAD
    const out = (side === 'l' ? 1 : -1) * (0.17 + wide * 0.4)
    dirA.set(out, -Math.cos(reach), Math.sin(reach)).normalize()
    dirB.set(out * 0.25, -Math.cos(reach + bend), Math.sin(reach + bend)).normalize()
    // Hung from shoulders that turn, but not tipped with them.
    turn.setFromEuler(euler.set(0, (hips.turn + pose.twist) * 0.6 * RAD, 0))
    dirA.applyQuaternion(turn)
    dirB.applyQuaternion(turn)
    normal.crossVectors(dirA, dirB).normalize()
    basis(dirA, normal, upper).multiply(arm.upperBasis)
    basis(dirB, normal, lower).multiply(arm.foreBasis)
    arm.upper.quaternion.slerp(turn.copy(trunk).invert().multiply(upper), w)
    arm.fore.quaternion.slerp(turn.copy(upper).invert().multiply(lower), w)
    arm.hand.quaternion.slerp(arm.inLine, w)
  }
}
