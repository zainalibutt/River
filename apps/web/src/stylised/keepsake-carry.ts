/** Where the things on the rail stand, and how they are turned. */

import * as THREE from 'three'
import { holding } from './held'
import type { TouchPose } from './keepsake-acts'
import { type KeepsakeId, TOWARD, WATCH } from './keepsakes'
import type { Pose } from './motion'
import { applyPose, RAIL, type Rig, reachWith, SHARED } from './rig'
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
  /** Round the grip, with the first finger straighter, inside the guard. */
  const gripped = [34, 30, 14, 58, 66, 34, 64, 70, 38, 66, 70, 38, 20, 24, 18].map(bent)
  const closing = relaxed.map(() => new THREE.Quaternion())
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
      const from = relaxed
      closing.forEach((bend, i) => {
        const [open, shut] = [from[i], gripped[i]]
        if (open && shut) bend.copy(open).slerp(shut, free.grip)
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
      padOf(0)
      contact.add(free.finger)
      elbow = 0.16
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
  }
}
const armX = new THREE.Vector3(1, 0, 0)
const hinge = new THREE.Vector3(0, 0.0098, 0.0328)
