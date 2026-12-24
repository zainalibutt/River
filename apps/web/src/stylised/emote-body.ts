/** Puts what is being done in front of the glass on to a body that has already been posed for the moment. */

import * as THREE from 'three'
import { ACTS, type Doing, doingAt, type Hold, type Now, through } from './emotes'
import { facet } from './fitting-extras'
import { addGesture, type Manner, type Pose, rest } from './motion'
import { type Arm, applyPose, createRig, pointHand, type Rig, SHARED } from './rig'
import { held, LIMITS, settle } from './wrist'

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

const [goal, base, inRoot] = [
  new THREE.Quaternion(),
  new THREE.Quaternion(),
  new THREE.Quaternion(),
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

const straight = new THREE.Quaternion()
const normal = new THREE.Vector3()
const line = new THREE.Vector3()
const sideward = new THREE.Vector3()

/** Check the actual angles after blending. Two comfortable poses can be joined by an awkward one. */
function limit(arm: Arm, hand: THREE.Quaternion) {
  const { foreAxis, outAxis, thumbAxis, backAxis } = arm
  const clamp = (radians: number, range: (typeof LIMITS)[keyof typeof LIMITS]) =>
    THREE.MathUtils.clamp(radians, (range.from + 0.01) * RAD, (range.to - 0.01) * RAD)
  line.copy(foreAxis).applyQuaternion(straight.copy(hand).invert())
  const bend = Math.atan2(line.dot(backAxis), line.dot(outAxis))
  const aside = -Math.asin(THREE.MathUtils.clamp(line.dot(thumbAxis), -1, 1))
  const b = clamp(bend, LIMITS.bend)
  const a = clamp(aside, LIMITS.aside)
  straight.copy(hand).multiply(twist.setFromUnitVectors(outAxis, line))
  normal.copy(arm.fore.position).negate().projectOnPlane(foreAxis).normalize()
  sideward.crossVectors(foreAxis, normal)
  line.copy(thumbAxis).applyQuaternion(straight)
  const sign = arm.side === 'r' ? -1 : 1
  const over = sign * Math.atan2(line.dot(sideward), line.dot(normal))
  const kept = clamp(over, LIMITS.over)
  if (kept === over && a === aside && b === bend) return
  straight.premultiply(twist.setFromAxisAngle(foreAxis, sign * (kept - over)))
  line
    .copy(outAxis)
    .multiplyScalar(Math.cos(a) * Math.cos(b))
    .addScaledVector(backAxis, Math.cos(a) * Math.sin(b))
    .addScaledVector(thumbAxis, -Math.sin(a))
    .normalize()
  hand.copy(straight).multiply(twist.setFromUnitVectors(line, outAxis))
}

/** Turns a hand to face as it is told to, as far as its wrist and its forearm can take it there. */
function face(rig: Rig, side: 'l' | 'r', hold: Hold, from: THREE.Quaternion, w: number) {
  const arm = rig.arms[side]
  // How the hand stands on a forearm with no turn in it, as it is and as it is asked for.
  base.copy(arm.turned).multiply(arm.hand.quaternion)
  turned(rig, arm.fore, inRoot).multiply(part.copy(arm.turned).invert())
  if (hold.wrist !== undefined) {
    const [bend, aside, over] = hold.wrist
    held(arm, { bend, aside, over }, goal)
  } else {
    fingers.fromArray(hold.fingers).applyQuaternion(from).normalize()
    back.fromArray(hold.back).applyQuaternion(from).normalize()
    goal.setFromRotationMatrix(square(frame, fingers, back))
    fingers.copy(arm.outAxis)
    back.copy(arm.backAxis)
    goal.multiply(twist.setFromRotationMatrix(square(was, fingers, back)).invert())
    goal.premultiply(inRoot.invert())
  }
  settle(arm, goal, part, SHARED)
  base.slerp(goal, w)
  limit(arm, base)
  // The forearm's share is measured on the way there, and not between the two ends.
  arm.fore.quaternion.multiply(twist.copy(arm.turned).invert())
  arm.turned.slerp(part, w)
  arm.fore.quaternion.multiply(arm.turned)
  arm.hand.quaternion.copy(arm.turned).invert().multiply(base)
}

const [onto, tip, thumb] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
/** From a finger and thumb to the end of the other sleeve, on the upper side of it, toward whoever is looking. */
function short(rig: Rig, side: 'l' | 'r', drawn: number): THREE.Vector3 {
  const [mine, other] = [rig.arms[side], rig.arms[side === 'l' ? 'r' : 'l']]
  const end = (joint: THREE.Object3D | undefined, into: THREE.Vector3) => {
    if (joint === undefined) return into
    placed(rig, joint, into)
    turned(rig, joint, turn)
    return into.addScaledVector(along.copy(mine.outAxis).applyQuaternion(turn), 0.016)
  }
  end(mine.fingers[0]?.[2], tip)
  end(mine.thumb[2], thumb)
  tip.lerp(thumb, 0.4)
  placed(rig, other.hand, onto)
  turned(rig, other.fore, turn)
  along.copy(other.foreAxis).applyQuaternion(turn)
  onto.addScaledVector(along, drawn - CUFF)
  up.set(side === 'l' ? 0.25 : -0.25, 0.85, 0.45)
  up.addScaledVector(along, -up.dot(along)).normalize()
  return onto.addScaledVector(up, SLEEVE).sub(tip)
}
/** How far back from the wrist a cuff ends, and how thick a wrist is in it. */
const CUFF = 0.04
const SLEEVE = 0.034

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

/** The hat is made in body space, then hung from the head. Turn it about the band. */
const hats = new WeakMap<THREE.Object3D, THREE.Vector3>()
function tipHat(hat: THREE.Object3D, angle: number) {
  let rest = hats.get(hat)
  if (!rest) {
    rest = hat.position.clone()
    hats.set(hat, rest)
  }
  hat.rotation.x = angle * RAD
  const pivot = aim.set(0, 1.334, 0.024)
  hat.position.copy(pivot).negate().applyQuaternion(hat.quaternion).add(pivot).add(rest)
}

/** The ones that are meant for the others at the table, and not for a cuff or a coin. */
const TO_THEM: ReadonlySet<string> = new Set([
  'wave',
  'fingerGuns',
  'shrug',
  'hatTip',
  'applause',
  'wink',
])
/** All of it. The pose is the one the body is in; it comes back as the one it is put in. */
export function perform(
  rig: Rig,
  pose: Pose,
  doing: readonly Doing[],
  now: number,
  coin: THREE.Object3D,
  hat?: THREE.Object3D,
): Now[] {
  const all = doingAt(doing, now)
  coin.visible = false
  const tipping = all.find((one) => one.name === 'hatTip')
  if (hat)
    tipHat(
      hat,
      tipping
        ? through(
            [
              [0.36, 0],
              [0.64, 8],
              [0.92, 0],
            ],
            tipping.t,
          ) * tipping.share
        : 0,
    )
  if (tipping && !hat) {
    const hold = tipping.hands[0]?.hold
    if (hold) {
      const out = through(
        [
          [0.36, 0],
          [0.64, 1],
        ],
        tipping.t,
      )
      hold.at = [-0.142, 0.118, 0.142 + out * 0.1]
      hold.point = 1
      hold.grip = 0
      hold.curl = 0.6
      hold.fingers = [0.8, 0.48, 0.1]
    }
  }
  if (all.length === 0) return all
  for (const { act, name, seated, t, share } of all) {
    const more = rest()
    addGesture(more, act.body, t, PLAINLY)
    if (act === ACTS.bow && pose.rise < 0.5) more.lean *= 0.36
    if (seated && TO_THEM.has(name)) {
      // Said to somebody, so the eyes come up off the cards and stay up until it has been said.
      const up = Math.max(0, Math.min(1, t / 0.3, (act.length - t) / 0.45))
      more.hp -= 7 * up
      more.gp -= 9 * up
    }
    for (const [channel, value] of Object.entries(more))
      if (value !== 0) pose[channel as keyof Pose] += value * share
  }
  applyPose(rig, pose)
  const hands = all.flatMap((one) => one.hands.map((hand) => ({ ...hand, one })))
  // Hands are told where to be from a chest and a head that are already where they are going.
  const frames = hands.map(({ from, hold }) => {
    const bone = rig.bones.get(from) as THREE.Object3D
    const facing = turned(rig, bone, new THREE.Quaternion())
    placed(rig, bone, aim)
    return { facing, at: new THREE.Vector3().fromArray(hold.at).applyQuaternion(facing).add(aim) }
  })
  hands.forEach(({ side, w, hold, one }, i) => {
    const place = frames[i]
    if (place === undefined) return
    const wrist = rig.arms[side].wrist
    if (one.seated) {
      // The chest joint sits at the foot of the breastbone. Keep both hands over the rail.
      const lift =
        one.name === 'cuffs'
          ? 0.19
          : one.name === 'fingerGuns'
            ? 0.16
            : one.name === 'applause' || one.name === 'shrug'
              ? 0.14
              : one.name === 'bow'
                ? 0.05
                : 0
      place.at.y += lift
      place.at.y = Math.max(0.91, place.at.y)
      if (one.name === 'bow') place.at.z += 0.065
      if (one.name === 'brush') {
        // The place on the shoulder is where the fingertips go, with the wrist clear of the sleeve.
        place.at.x -= 0.119
        place.at.y += 0.045
        place.at.z += 0.085
      }
      place.at.z += 0.045 * (1 - w)
      place.at.y += (one.name === 'brush' || one.name === 'bow' ? 0.17 : 0.065) * (1 - w)
    }
    const to = place.at.sub(wrist)
    const by = (channel: string, value: number) => {
      const key = `${side}${channel}` as keyof Pose
      pose[key] += (value - pose[key]) * w
    }
    by('x', to.x)
    by('y', to.y)
    by('z', to.z)
    by('h', 0)
    by('c', hold.curl)
    by('g', hold.grip)
    // The little finger is always the most closed of an idle hand.
    by('f', -0.1)
  })
  const raised: Partial<Record<'l' | 'r', number>> = {}
  for (const { one, side, w } of hands) if (one.seated) raised[side] = w
  const stand = () => {
    applyPose(rig, pose, raised)
    hands.forEach(({ side, hold, w, one }, i) => {
      const place = frames[i]
      if (place !== undefined) face(rig, side, hold, place.facing, w)
      const wave = one.name === 'wave'
      pointHand(
        rig.arms[side],
        (wave ? 0.77 : hold.point) * w,
        hold.thumb * w,
        wave ? 4 : one.name === 'hatTip' ? 2 : 1,
      )
    })
  }
  stand()
  // Arms are of all lengths and sleeves of all widths, so a hand on a cuff is brought to that very cuff.
  for (let pass = 0; pass < 4; pass++) {
    const busy = hands.filter(({ hold }) => hold.touch > 0)
    if (busy.length === 0) break
    for (const { side, hold, w, one } of busy) {
      const by = short(rig, side, hold.drawn).multiplyScalar(hold.touch * (one.seated ? w ** 3 : w))
      pose[`${side}x`] += by.x
      pose[`${side}y`] += by.y
      pose[`${side}z`] += by.z
    }
    stand()
  }
  for (const one of all) {
    if (one.act.wink !== undefined) winked(rig, through(one.act.wink, one.t) * one.share)
    if (one.act.coin !== undefined && one.share === 1) walk(rig, one, coin)
  }
  return all
}
