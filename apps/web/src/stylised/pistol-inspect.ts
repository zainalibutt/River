/**
 * The Argument, taken out of its cup and looked over: a finger through the guard, once round it and into
 * the hand, one side and then the other, broken open, snapped shut, and put back the way it came.
 *
 * Held as it is made to be held its barrels point at the ceiling, and on the way there and back they swing
 * between its owner and the table edge. They are never levelled at anybody.
 */

import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { ARGUMENT } from './keepsakes'

export const INSPECT = 6.6

const RAD = Math.PI / 180
const ease = MathUtils.smoothstep
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

/** Where the finger goes through the guard, and the pin that it opens on, from the foot of its stand. */
const shoulder = ARGUMENT.cup + ARGUMENT.barrel
const GUARD = new Vector3(0.0205, shoulder + 0.0115, 0)
const PIN = new Vector3(-ARGUMENT.apart - 0.0045, shoulder, 0)
/** The way its grip lies in a hand: from the butt up to the frame, and across, the way the fingers point. */
const alongGrip = new Vector3(-0.52, -0.854, 0).normalize()
const across = new Vector3(0.854, -0.52, 0).normalize()
/** From the piece as it is made to a hand whose thumb is x, whose back is y and whose fingers are z. */
const held = new Quaternion()
  .setFromRotationMatrix(new Matrix4().makeBasis(alongGrip, new Vector3(0, 0, -1), across))
  .invert()
/** Round the finger, from upright in the hand to hanging straight down off it. */
const HANGING = Math.atan2(across.y, alongGrip.y)

type Key = readonly [t: number, value: number]
/** From one mark to the next, eased at both. */
function along(keys: readonly Key[], t: number): number {
  let [from, was] = keys[0] ?? [0, 0]
  for (const [to, value] of keys) {
    if (t <= to) return to === from ? value : MathUtils.lerp(was, value, ease(t, from, to))
    ;[from, was] = [to, value]
  }
  return was
}

/** The hand: which way it points, how far up, and how far over it is rolled. A thumb on top is 90. */
const YAW: readonly Key[] = [[0.75, 24], [1.7, 30], [2.5, 38], [3.4, 20], [4.9, 28], [5.9, 24]] // biome-ignore format: a line
const PITCH: readonly Key[] = [[0.75, 8], [1.7, -14], [2.5, -18], [3.4, -8], [4.9, -16], [5.9, 8]] // biome-ignore format: a line
const ROLL: readonly Key[] = [[0.75, 90], [1.6, 90], [2.4, 64], [3.3, 118], [3.8, 96], [4.8, 78], [5.4, 90]] // biome-ignore format: a line
const UP: readonly Key[] = [
  [0.82, 0],
  [1.75, 1],
  [4.95, 1],
  [5.95, 0],
]
const TWIRL: readonly Key[] = [
  [0.86, 0],
  [1.72, 1],
  [4.95, 1],
  [5.85, 0],
]
const OPEN: readonly Key[] = [
  [3.5, 0],
  [3.82, 1],
  [4.35, 1],
  [4.47, 0],
]
/** How far from its cup it is looked at, in its owner's own frame. */
const BEFORE = new Vector3(0.13, 0.27, 0.03)

/** From the end of the finger to where the grip lies when the hand has closed on it. */
const PALM = new Vector3(-0.004, 0.032, -0.034)

export interface Inspecting {
  /** The hand: yaw, pitch and roll in degrees, and where the pad of its first finger is, from the stand. */
  aim: readonly [yaw: number, pitch: number, roll: number]
  finger: Vector3
  /** The piece itself, from the stand; and how far round the stand has been turned to offer its grip. */
  at: Vector3
  turned: Quaternion
  stand: number
  open: number
  /** How far the fingers are closed on it, and how near to it the eye has come. */
  grip: number
  near: number
}

const [hand, piece] = [new Quaternion(), new Quaternion()]

/** `rest` is how the stand is turned when nobody is touching it, in radians. */
export function inspecting(t: number, rest: number): Inspecting {
  const aim = [along(YAW, t), along(PITCH, t), along(ROLL, t)] as const
  // Offered to whichever way the hand comes in, and back again behind it.
  const offered = 90 * RAD + (YAW[0]?.[1] ?? 0) * RAD - rest
  const stand = offered * ease(t, 0.3, 0.72) * (1 - ease(t, 6.05, 6.5))
  const upright = new Quaternion().setFromAxisAngle(Y, rest + stand)
  const up = along(UP, t)
  const round = along(TWIRL, t)
  hand.setFromEuler(new Euler(aim[1] * RAD, aim[0] * RAD, aim[2] * RAD, 'YXZ'))
  // Once all the way round the finger on top of coming upright.
  const turned = piece
    .copy(hand)
    .multiply(new Quaternion().setFromAxisAngle(Y, (1 - round) * (HANGING - Math.PI * 2)))
    .multiply(held)
    .clone()
  const off = ease(t, 0.8, 0.95) * (1 - ease(t, 5.86, 5.98))
  turned.copy(upright.clone().slerp(turned, off))
  const finger = GUARD.clone().applyQuaternion(upright).addScaledVector(BEFORE, up)
  const at = finger.clone().sub(GUARD.clone().applyQuaternion(turned))
  // Off the finger and back into the palm.
  const grip = ease(t, 1.35, 1.7) * (1 - ease(t, 4.95, 5.2))
  at.add(PALM.clone().multiplyScalar(grip).applyQuaternion(hand))
  const open = along(OPEN, t)
  if (open > 0) {
    // The hand has the frame, so it is the barrels that drop.
    const fall = new Quaternion().setFromAxisAngle(Z, -OPENS * open)
    at.add(PIN.clone().sub(PIN.clone().applyQuaternion(fall)).applyQuaternion(turned))
    turned.multiply(fall)
  }
  return {
    aim,
    finger,
    at,
    turned,
    stand,
    open: OPENS * open,
    grip,
    near: ease(t, 0.35, 1.5) * (1 - ease(t, 5.3, 6.4)),
  }
}
const OPENS = 0.95
