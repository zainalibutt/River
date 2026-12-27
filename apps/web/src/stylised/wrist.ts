/**
 * How far a wrist and the forearm behind it are turned, as the person whose they are would feel it.
 *
 * A pose says where a hand is and which way it faces, and the arm is worked out to suit. Whether an
 * arm can do that is another matter: this says what it comes to, in degrees, from a hand held straight
 * out in line with its forearm with the thumb uppermost.
 */

import * as THREE from 'three'
import type { Arm, Rig } from './rig'

export interface Wrist {
  /** Bent toward the palm; under nothing, toward the back of the hand. */
  bend: number
  /** Toward the thumb; under nothing, toward the little finger. */
  aside: number
  /** The forearm turned palm down; under nothing, palm up. */
  over: number
}

const DEG = 180 / Math.PI
const [upper, fore, hand] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]
const [a, b, up, side, thumb] = [0, 0, 0, 0, 0].map(() => new THREE.Vector3()) as [
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
  THREE.Vector3,
]
const unbent = new THREE.Quaternion()

export function wristOf(rig: Rig, which: 'l' | 'r'): Wrist {
  const arm = rig.arms[which]
  arm.upper.getWorldQuaternion(upper)
  arm.fore.getWorldQuaternion(fore)
  arm.hand.getWorldQuaternion(hand)
  a.copy(arm.fore.position).normalize().applyQuaternion(upper)
  b.copy(arm.hand.position).normalize().applyQuaternion(fore)
  // The fingers' own line, seen from the forearm.
  up.copy(arm.outAxis).applyQuaternion(hand)
  thumb.copy(arm.thumbAxis).applyQuaternion(hand)
  side.copy(arm.backAxis).applyQuaternion(hand)
  const bend = Math.atan2(b.dot(side), b.dot(up)) * DEG
  const aside = -Math.asin(Math.min(1, Math.max(-1, b.dot(thumb)))) * DEG
  // The thumb with the bend taken out of the wrist, against the side the elbow closes to.
  unbent.setFromUnitVectors(up, b)
  thumb.applyQuaternion(unbent)
  up.copy(a).negate().addScaledVector(b, a.dot(b)).normalize()
  side.crossVectors(b, up)
  const turned = Math.atan2(thumb.dot(side), thumb.dot(up)) * DEG
  return { bend, aside, over: which === 'r' ? -turned : turned }
}

/** As far as each goes without being forced, and where it begins to resist. */
export const LIMITS = {
  bend: { from: -70, to: 62, soft: 12 },
  aside: { from: -42, to: 28, soft: 10 },
  over: { from: -84, to: 88, soft: 14 },
} as const
/** How a forearm is turned when a hand hangs in it as it was made. */
const MADE = 38

/** Goes as asked in the middle of its range, and gives less and less toward the ends of it. */
function kept(asked: number, { from, to, soft }: { from: number; to: number; soft: number }) {
  if (asked > to - soft) return to - soft * Math.exp((to - soft - asked) / soft)
  if (asked < from + soft) return from + soft * Math.exp((asked - from - soft) / soft)
  return asked
}

const [points, sits, turned] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const [back, side0] = [new THREE.Vector3(), new THREE.Vector3()]
const [twist, swung, put] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]

/** Which way fingers lie on a forearm whose wrist is bent so far each way. */
function lying({ foreAxis, backAxis, thumbAxis, inLine }: Arm, bend: number, aside: number) {
  const [b, a] = [bend / DEG, aside / DEG]
  return sits
    .copy(foreAxis)
    .multiplyScalar(Math.cos(a) * Math.cos(b))
    .addScaledVector(back.copy(backAxis).applyQuaternion(inLine), -Math.cos(a) * Math.sin(b))
    .addScaledVector(side0.copy(thumbAxis).applyQuaternion(inLine), Math.sin(a))
}
const sense = (arm: Arm) => (arm.side === 'r' ? -1 : 1)

/** How a hand stands on its forearm when its wrist is held just so. */
export function held(arm: Arm, { bend, aside, over }: Wrist, into: THREE.Quaternion) {
  points.copy(arm.outAxis)
  into.setFromAxisAngle(arm.foreAxis, (sense(arm) * (over - MADE)) / DEG)
  return into.multiply(put.setFromUnitVectors(points, lying(arm, bend, aside)))
}

/**
 * A hand asked to face some way, brought back to what the wrist and the forearm can do between them.
 *
 * `hand` is how it is asked to stand on the forearm and comes back as how it does; `turn` is the
 * forearm's own share of it, still to be taken off the hand. The forearm is always turned through the
 * side it can pass, never the short way behind, or a hand shown palm up would go right round. A hand
 * that has hold of something goes `free` of all this as far as it has hold.
 */
export function settle(
  arm: Arm,
  hand: THREE.Quaternion,
  turn: THREE.Quaternion,
  share: number,
  free = 0,
) {
  const { foreAxis, outAxis, backAxis, thumbAxis, inLine } = arm
  const sign = sense(arm)
  const along = turned.set(hand.x, hand.y, hand.z).dot(foreAxis)
  let over = MADE + sign * 2 * Math.atan2(along, hand.w) * DEG
  while (over > 180) over -= 360
  while (over <= -180) over += 360
  twist.setFromAxisAngle(foreAxis, (sign * (over - MADE)) / DEG)
  swung.copy(twist).invert().multiply(hand)

  points.copy(outAxis).applyQuaternion(swung)
  back.copy(backAxis).applyQuaternion(inLine)
  side0.copy(thumbAxis).applyQuaternion(inLine)
  const bend = Math.atan2(-points.dot(back), points.dot(foreAxis)) * DEG
  const aside = Math.asin(Math.min(1, Math.max(-1, points.dot(side0)))) * DEG
  const mind = (asked: number, limit: (typeof LIMITS)[keyof Wrist]) => {
    const may = kept(asked, limit)
    return may + (asked - may) * free
  }
  lying(arm, mind(bend, LIMITS.bend), mind(aside, LIMITS.aside))
  swung.premultiply(put.setFromUnitVectors(points, sits))

  const angle = (sign * (mind(over, LIMITS.over) - MADE)) / DEG
  hand.setFromAxisAngle(foreAxis, angle).multiply(swung)
  return turn.setFromAxisAngle(foreAxis, angle * share)
}
