/** Where the things on the rail stand, and how they are turned. */

import * as THREE from 'three'
import { holding } from './held'
import type { TouchPose } from './keepsake-acts'
import { type KeepsakeId, REVOLVER, TOWARD, WATCH } from './keepsakes'
import type { Pose } from './motion'
import { AT_REST, IN_HAND } from './pistol-inspect'
import { applyPose, FELT, RAIL, type Rig, reachWith, SHARED } from './rig'
import { ashAt, HERO, HERO_AT, SEATS, TABLE } from './stage'
import { settle } from './wrist'

/** Where somebody's own thing stands, in their own frame, or null where there is no room for one. */
export function homeOf(seat: number, id?: KeepsakeId): { x: number; y: number; z: number } | null {
  if (seat !== HERO) {
    const drink = SEATS[seat]?.drink ?? null
    return drink === null ? null : { x: drink.x, y: RAIL.top + 0.002, z: drink.z }
  }
  const at = ashAt()[0]?.at
  if (at === undefined) return null
  // On the leather by the elbow, grip to the hand: in plain view past the head, and clear of the next hand along.
  if (id === 'pistol') return { x: -0.55, y: RAIL.top + REVOLVER.round + 0.001, z: 0.42 }
  if (id === 'mirror') {
    // Follow the crest round the shoulder, clear of the hair nearest the camera.
    const angle = (291 * Math.PI) / 180
    const [x, z] = [Math.cos(angle) * TABLE.rx, -Math.sin(angle) * TABLE.rz]
    const [nx, nz] = [x / TABLE.rx ** 2, z / TABLE.rz ** 2]
    const out = (0.42 - (RAIL.near + RAIL.far) / 2) / Math.hypot(nx, nz)
    return { x: -x - nx * out, y: RAIL.top + 0.002, z: HERO_AT.z - z - nz * out }
  }
  const [c, d] = [Math.cos(HERO_AT.facing), Math.sin(HERO_AT.facing)]
  const [dx, dz] = [at[0] - HERO_AT.x, at[2] - HERO_AT.z]
  return { x: dx * c - dz * d, y: RAIL.top + 0.002, z: dx * d + dz * c }
}

const up = new THREE.Vector3(0, 1, 0)
const rad = Math.PI / 180
const { smoothstep } = THREE.MathUtils

/** The hand's pads measured from the wrist, with the fingers already bent. */
export function handFor(rig: Rig) {
  const arm = rig.arms.r
  const glass = holding(rig, 'tumbler', '')
  const square = new THREE.Quaternion()
    .setFromRotationMatrix(new THREE.Matrix4().makeBasis(arm.thumbAxis, arm.backAxis, arm.outAxis))
    .invert()
  const bent = (degrees: number) =>
    new THREE.Quaternion().setFromAxisAngle(arm.curlAxis, degrees * rad)
  const relaxed = [10, 12, 8, 15, 19, 12, 31, 42, 20, 41, 48, 22, 8, 5, 4].map(bent)
  const about = (axis: THREE.Vector3, degrees: number) =>
    new THREE.Quaternion().setFromAxisAngle(axis, degrees * rad)
  /** A thumb: over the hand, away from it, and then its three joints. */
  const thumbs = (over: number, out: number, bends: readonly number[]) =>
    bends.map((degrees, i) =>
      i === 0
        ? about(arm.outAxis, over).multiply(about(arm.backAxis, out)).multiply(bent(degrees))
        : bent(degrees),
    )
  /** Round the grip with the first finger in the guard; open, with the piece hung on that finger; and let go of. */
  const gripped = [...GUN.shut.map(bent), ...thumbs(...GUN.thumb)]
  const opened = [...GUN.open.map(bent), ...thumbs(...GUN.clear)]
  const loosed = [...GUN.loose.map(bent), ...thumbs(...GUN.clear)]
  const flicking = thumbs(...GUN.flick)
  const closing = relaxed.map(() => new THREE.Quaternion())
  const guard = new THREE.Vector3()
  const gun = { at: new THREE.Vector3(), turned: new THREE.Quaternion() }
  /** Where the first finger goes through the guard, from the wrist, with the fingers as they are. */
  const guardOf = (into: THREE.Vector3) => {
    into.set(0, 0, 0)
    q.identity()
    arm.fingers[0]?.forEach((bone, i) => {
      into.add(
        point
          .copy(bone.position)
          .applyQuaternion(q)
          .multiplyScalar(i === 2 ? GUN.along : 1),
      )
      const bend = closing[i]
      if (bend) q.multiply(bend)
    })
    return into
  }
  const pinch = holding(rig, 'tea', '').joints.shut
  let joints = relaxed
  const pad = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const at = new THREE.Vector3()
  const contact = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const step = new THREE.Quaternion()
  const follow = new THREE.Quaternion()
  const point = new THREE.Vector3()
  const padOf = (finger: number) => {
    const bones = finger === 4 ? arm.thumb : arm.fingers[finger]
    if (!bones) throw new Error('Missing finger')
    pad.set(0, 0, 0)
    q.identity()
    bones.forEach((bone, i) => {
      pad.add(point.copy(bone.position).applyQuaternion(q))
      const bend = joints[3 * finger + i]
      if (bend) q.multiply(bend)
    })
    const tip = bones[2]?.position ?? arm.outAxis
    pad.addScaledVector(point.copy(tip).normalize().applyQuaternion(q), 0.017)
  }
  const aim = (yaw: number, pitch: number, roll: number) => {
    turn.setFromEuler(new THREE.Euler(pitch * rad, yaw * rad, roll * rad, 'YXZ')).multiply(square)
  }

  return (pose: Pose, home: THREE.Vector3, action: TouchPose) => {
    const { name, t, w, offset, moved } = action
    let { lift } = action
    if (w <= 0) return
    joints = name === 'Wind' ? pinch : relaxed
    const { free } = action
    if (free) {
      // From a loose hand to one that has it, by way of one that it can turn in.
      const taken = Math.max(free.held, free.grip)
      closing.forEach((bend, i) => {
        const [easy, wide, shut, off] = [relaxed[i], opened[i], gripped[i], loosed[i]]
        if (!easy || !wide || !shut || !off) return
        bend.copy(wide).slerp(off, free.loose).slerp(shut, free.grip)
        const flick = flicking[i - 12]
        if (flick) bend.slerp(flick, free.thumb)
        q.copy(easy).slerp(bend, taken)
        bend.copy(q)
      })
      joints = closing
    }
    const hair = name === 'Hair'
    const glassHeld = name === 'Swirl' || name === 'To the lamp'
    pose.lean += (hair ? 6 : 3) * w
    if (free) lift = free.near
    const yaw = hair ? -24 : -19 + (glassHeld ? -12 : 19) * lift
    pose.hy += (yaw - pose.hy) * w
    pose.hp += (20 - lift * 16 - pose.hp) * w
    pose.gy += (-10 + (glassHeld ? 4 : 10) * lift - pose.gy) * w
    pose.gp += (13 - 13 * lift - pose.gp) * w
    if (hair) pose.hr += 5 * w
    applyPose(rig, pose)
    contact.copy(home)
    let elbow = 0.18
    if (glassHeld) {
      turn.setFromAxisAngle(up, (-40 + 50 * lift) * rad).multiply(q.copy(glass.turn).invert())
      pad.copy(glass.at)
      contact.add(glass.from)
      elbow = 0.1
    } else if (hair) {
      const stroke = smoothstep(t, 0.65, 1.14)
      const head = rig.bones.get('head')
      if (!head) return
      head.localToWorld(contact.set(-0.095, 0.108 + 0.028 * stroke, 0.074 - 0.06 * stroke))
      rig.root.worldToLocal(contact)
      aim(132, -50, -85)
      padOf(0)
      elbow = 0.32
    } else if (name === 'Wind') {
      const wind = Math.sin(moved.crown * Math.PI * 2)
      aim(-28 + lift * 57, 8 - 17 * lift, 42 + wind * 6)
      padOf(0)
      contact.add(point.set(-0.037, 0.028 + wind * 0.003, 0).applyAxisAngle(up, TOWARD))
    } else if (name === 'Snap') {
      aim(-35, -12 + 8 * moved.lid, -22)
      padOf(4)
      point.set(-0.022, 0, -0.046).applyAxisAngle(armX, WATCH.open * (1 - moved.lid) * rad)
      point.add(hinge).applyAxisAngle(armX, -WATCH.rest * rad)
      contact.add(point.applyAxisAngle(up, TOWARD))
      contact.y += 0.021
    } else if (name === 'Tilt') {
      aim(-32, 4, 36)
      padOf(0)
      contact.add(point.set(0.042, 0.079 + 0.0003 * moved.tilt, 0.03 + 0.0004 * moved.tilt))
    } else if (free) {
      aim(...free.aim)
      guardOf(pad)
      // The hand comes to the grip from over it, and the piece hangs a little way down the finger.
      pad.addScaledVector(
        arm.backAxis,
        -THREE.MathUtils.lerp(GUN.hangs[1], GUN.hangs[0], free.grip),
      )
      contact.add(free.finger)
      contact.y += 0.05 * (1 - free.held)
      // Tucked in by the ribs: shown to the table, never held up beside a head.
      elbow = 0
    }
    // The lift is already eased, including on the way back if play resumes.
    contact.addScaledVector(offset, 1 / Math.max(w, 0.001))
    contact.y += (hair ? -0.012 : 0.04) * (1 - w)
    at.copy(contact).sub(point.copy(pad).applyQuaternion(turn))
    const on = { at, turn, w, elbow, joints: glassHeld ? glass.joints.shut : joints }
    for (let pass = 0; pass < 3; pass++) {
      reachWith(rig, pose, on)
      // A held object normally has a free wrist. Here even a reach to the temple keeps its limits.
      q.copy(arm.turned).multiply(arm.hand.quaternion)
      arm.fore.quaternion.multiply(step.copy(arm.turned).invert())
      settle(arm, q, arm.turned, SHARED)
      arm.fore.quaternion.multiply(arm.turned)
      arm.hand.quaternion.copy(arm.turned).invert().multiply(q)
      if (pass === 2 || w < 0.8) break
      arm.hand.getWorldQuaternion(follow)
      rig.root.getWorldQuaternion(step).invert()
      follow.premultiply(step)
      point.copy(pad).applyQuaternion(follow).negate().add(contact)
      at.lerp(point, smoothstep(w, 0.8, 1))
    }
    if (free) {
      // It is wherever the hand has really got to, so nothing the arm could not do can part them.
      rig.root.updateWorldMatrix(true, true)
      arm.hand.getWorldPosition(gun.at)
      rig.root.worldToLocal(gun.at)
      arm.hand.getWorldQuaternion(follow)
      rig.root.getWorldQuaternion(step).invert()
      follow.premultiply(step)
      gun.at.add(guard.copy(pad).applyQuaternion(follow)).sub(home)
      gun.turned
        .copy(follow)
        .multiply(q.copy(square).invert())
        .multiply(q.setFromAxisAngle(tilted, GUN.rake * rad))
        .multiply(IN_HAND)
        .multiply(q.setFromAxisAngle(sideways, free.round))
      gun.at.y += free.thrown
      free.at.set(0, 0, 0).lerp(gun.at, free.held)
      free.turned.copy(AT_REST).slerp(gun.turned, free.held)
    }
  }
}
const armX = new THREE.Vector3(1, 0, 0)
/** Across the hand, and across the piece: what it is turned up in the hand by, and what it goes round by. */
const tilted = new THREE.Vector3(0, 1, 0)
const sideways = new THREE.Vector3(0, 0, 1)
type Thumb = readonly [over: number, out: number, bends: readonly number[]]
/** A hand and the revolver, in degrees, a finger at a time from the first. */
const GUN = {
  shut: [-6, -14, 4, -4, 50, 49, 0, 50, 50, -8, 48, 50],
  open: [-6, -10, 34, -24, -26, -16, -26, -24, -16, -28, -20, -14],
  loose: [-22, -30, -20, -24, -26, -16, -26, -24, -16, -28, -20, -14],
  thumb: [-34, -4, [8, 16, 22]] as Thumb,
  clear: [8, -8, [-6, -6, -4]] as Thumb,
  flick: [-30, 16, [0, 6, 10]] as Thumb,
  /** How far along the second bone of the first finger the guard is; and how far down off it, held and turning. */
  along: 1,
  hangs: [0.002, 0.018] as const,
  /** How far the barrel is turned up from the way the fingers point. */
  rake: -10,
}
const hinge = new THREE.Vector3(0, 0.0098, 0.0328)
