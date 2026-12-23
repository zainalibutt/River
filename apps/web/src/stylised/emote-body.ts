/** Puts what is being done in front of the glass on to a body that has already been posed for the moment. */

import * as THREE from 'three'
import { type Doing, doingAt, type Hold, type Now, through } from './emotes'
import { facet } from './fitting-extras'
import { addGesture, type Manner, type Pose, rest } from './motion'
import { applyPose, createRig, type Rig } from './rig'

const RAD = Math.PI / 180

/** The skeleton of a body already in use, with where its joints were made to be and not where they now are. */
export function rigOf(body: THREE.Object3D, made: THREE.Object3D): Rig {
  const [rig, fresh] = [createRig(body), createRig(made)]
  rig.arms.l.wrist.copy(fresh.arms.l.wrist)
  rig.arms.r.wrist.copy(fresh.arms.r.wrist)
  rig.seat = fresh.seat
  rig.feet = fresh.feet
  return rig
}

/** The whole of a gesture, whoever does it. */
const PLAINLY: Manner = {
  seed: 0,
  tempo: 1,
  size: 1,
  posture: {},
  habits: [],
  habitEvery: 1e6,
  blinkEvery: 1e6,
  breath: 5,
}

const [goal, base, inRoot, offset] = [
  new THREE.Quaternion(),
  new THREE.Quaternion(),
  new THREE.Quaternion(),
  new THREE.Vector3(),
]
const [fingers, back, across] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const [frame, was] = [new THREE.Matrix4(), new THREE.Matrix4()]
const twist = new THREE.Quaternion()
const part = new THREE.Quaternion()

const square = (into: THREE.Matrix4, along: THREE.Vector3, up: THREE.Vector3) => {
  across.crossVectors(along, up).normalize()
  return into.makeBasis(along, up.crossVectors(across, along).normalize(), across)
}

/** How a joint stands in the body's own space. */
function turned(rig: Rig, bone: THREE.Object3D, into: THREE.Quaternion): THREE.Quaternion {
  into.copy(bone.quaternion)
  for (let b = bone.parent; b !== null && b !== rig.root; b = b.parent)
    into.premultiply(b.quaternion)
  return into
}
/** And where it is. */
function placed(rig: Rig, bone: THREE.Object3D, into: THREE.Vector3): THREE.Vector3 {
  into.copy(bone.position)
  for (let b = bone.parent; b !== null && b !== rig.root; b = b.parent)
    into.applyQuaternion(b.quaternion).add(b.position)
  return into
}

/** Turns a hand to face as it is told to, with half of the wrist's turn given to the forearm. */
function face(rig: Rig, side: 'l' | 'r', hold: Hold, from: THREE.Quaternion, w: number) {
  const arm = rig.arms[side]
  fingers.fromArray(hold.fingers).applyQuaternion(from).normalize()
  back.fromArray(hold.back).applyQuaternion(from).normalize()
  goal.setFromRotationMatrix(square(frame, fingers, back))
  fingers.copy(arm.outAxis)
  back.copy(arm.backAxis)
  goal.multiply(base.setFromRotationMatrix(square(was, fingers, back)).invert())
  turned(rig, arm.hand, base).slerp(goal, w)
  turned(rig, arm.fore, inRoot).invert().multiply(base)
  const t = offset.set(inRoot.x, inRoot.y, inRoot.z).dot(arm.foreAxis)
  twist.set(arm.foreAxis.x * t, arm.foreAxis.y * t, arm.foreAxis.z * t, inRoot.w).normalize()
  part.identity().slerp(twist, 0.5 * w)
  arm.fore.quaternion.multiply(part)
  arm.hand.quaternion.copy(part).invert().multiply(inRoot)
}

const hung = new THREE.Vector3()
const [aim, turn] = [new THREE.Vector3(), new THREE.Quaternion()]

/** One eye shut on its own, which nobody at the table ever does. */
function winked(rig: Rig, shut: number) {
  const lid = rig.bones.get('lid_l')
  if (lid === undefined || shut <= 0) return
  lid.quaternion.slerp(part.setFromEuler(new THREE.Euler(64 * (1 - rig.restLid) * RAD, 0, 0)), shut)
}

/** How far each finger dips to take a coin, in degrees at the knuckle, when it is so far off. */
const dips = (off: number) => 13 * Math.exp(-((off / 0.55) ** 2))

/** A gold piece, and where it is on the hand at a moment. */
export function makeCoin(): THREE.BufferGeometry {
  const face = facet(new THREE.CylinderGeometry(0.0155, 0.0155, 0.0026, 20), '#d8ab4e', 0.24, 1)
  return face
}
const [here, there, up, along] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] // biome-ignore format: four of them
const about = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)

/** The place on the back of a finger where a coin lies flat, in the body's own space. */
function knuckle(rig: Rig, n: number, into: THREE.Vector3): THREE.Vector3 {
  const arm = rig.arms.r
  const joints = arm.fingers[Math.max(0, Math.min(3, n))]
  if (joints === undefined) return into
  const [first, second] = joints as [THREE.Object3D, THREE.Object3D]
  placed(rig, first, into)
  placed(rig, second, along)
  into.lerp(along, 0.42)
  turned(rig, first, turn)
  return into.addScaledVector(up.copy(arm.backAxis).applyQuaternion(turn), 0.0125)
}

function walk(rig: Rig, now: Now, coin: THREE.Object3D) {
  const { coin: told } = now.act
  coin.visible = told !== undefined && now.t > told.from && now.t < told.to
  if (told === undefined || !coin.visible) return
  const at = through(told.along, now.t)
  const n = Math.min(2, Math.floor(at))
  const k = at - n
  const arm = rig.arms.r
  // Each finger gives under it as it comes, and lifts it on to the next.
  arm.fingers.forEach((joints, i) => {
    joints[0]?.quaternion.multiply(part.setFromAxisAngle(arm.curlAxis, dips(at - i) * RAD * (k > 0 && k < 1 ? 1 : 0.6))) // biome-ignore format: one thing
  })
  knuckle(rig, n, here)
  knuckle(rig, n + 1, there)
  turned(rig, arm.hand, turn)
  up.copy(arm.backAxis).applyQuaternion(turn)
  along.subVectors(there, here).normalize()
  // Over on its edge between one knuckle and the next, half a turn each time.
  coin.position.lerpVectors(here, there, k).addScaledVector(up, 0.0135 * Math.sin(Math.PI * k))
  about.setFromAxisAngle(across.crossVectors(up, along).normalize(), Math.PI * (n + k))
  coin.quaternion.setFromUnitVectors(UP, up).premultiply(about)
  // Out of the closed hand, and back into it.
  const shown = Math.min(1, (now.t - told.from) / 0.22, (told.to - now.t) / 0.2)
  if (shown < 1) {
    placed(rig, arm.hand, hung)
    hung.addScaledVector(along.copy(arm.outAxis).applyQuaternion(turn), 0.05).addScaledVector(up, -0.02) // biome-ignore format: one thing
    coin.position.lerp(hung, 1 - shown)
  }
}

/** All of it. The pose is the one the body is in; it comes back as the one it is put in. */
export function perform(
  rig: Rig,
  pose: Pose,
  doing: readonly Doing[],
  now: number,
  coin: THREE.Object3D,
): Now[] {
  const all = doingAt(doing, now)
  coin.visible = false
  if (all.length === 0) return all
  for (const { act, t, share } of all) {
    const more = rest()
    addGesture(more, act.body, t, PLAINLY)
    for (const [channel, value] of Object.entries(more))
      if (value !== 0) pose[channel as keyof Pose] += value * share
  }
  applyPose(rig, pose)
  const hands = all.flatMap((one) => one.hands)
  // Hands are told where to be from a chest and a head that are already where they are going.
  const frames = hands.map(({ from, hold }) => {
    const bone = rig.bones.get(from) as THREE.Object3D
    const facing = turned(rig, bone, new THREE.Quaternion())
    placed(rig, bone, aim)
    return { facing, at: new THREE.Vector3().fromArray(hold.at).applyQuaternion(facing).add(aim) }
  })
  hands.forEach(({ side, w, hold }, i) => {
    const place = frames[i]
    if (place === undefined) return
    const wrist = rig.arms[side].wrist
    const to = place.at.sub(wrist)
    const by = (channel: string, value: number) => {
      const key = `${side}${channel}` as keyof Pose
      pose[key] += (value - pose[key]) * w
    }
    by('x', to.x)
    by('y', to.y)
    by('z', to.z)
    by('c', hold.curl)
    by('g', hold.grip)
  })
  applyPose(rig, pose)
  hands.forEach(({ side, hold, w }, i) => {
    const place = frames[i]
    if (place !== undefined) face(rig, side, hold, place.facing, w)
  })
  for (const one of all) {
    if (one.act.wink !== undefined) winked(rig, through(one.act.wink, one.t) * one.share)
    if (one.act.coin !== undefined && one.share === 1) walk(rig, one, coin)
  }
  return all
}
