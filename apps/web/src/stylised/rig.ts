/**
 * Puts a pose on a skeleton.
 *
 * Every joint in these files rests with no rotation, so a bone's quaternion is a rotation in
 * the character's own axes: +X their left, +Y up, +Z over the table. Arms are solved from
 * where the hand has to be, because at a card table the hands are the performance and an
 * elbow angle is only ever a consequence.
 */

import * as THREE from 'three'
import type { Pose } from './motion'

export const FELT = 0.76
/** The rail's crest, and how far in front of a sitter it runs. */
export const RAIL = { top: 0.812, near: 0.3, far: 0.45 }
const PALM = 0.02

/** How far out from the ribs an elbow hangs, against how far down; and how near the rail a sleeve may come. */
const TUCKED = 0.15
const SLEEVE = -0.03

const RAD = Math.PI / 180
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const
type Side = 'l' | 'r'

interface Arm {
  side: Side
  clavicle: THREE.Object3D
  upper: THREE.Object3D
  fore: THREE.Object3D
  hand: THREE.Object3D
  fingers: THREE.Object3D[][]
  thumb: THREE.Object3D[]
  /** At rest: the wrist in character space, bone lengths, and the arm's own plane. */
  wrist: THREE.Vector3
  upperLength: number
  foreLength: number
  upperBasis: THREE.Quaternion
  foreBasis: THREE.Quaternion
  foreAxis: THREE.Vector3
  thumbAxis: THREE.Vector3
  outAxis: THREE.Vector3
  backAxis: THREE.Vector3
  curlAxis: THREE.Vector3
  /** Takes the bend out of the resting wrist: hand in line with the forearm. */
  inLine: THREE.Quaternion
}

export interface Rig {
  root: THREE.Object3D
  bones: Map<string, THREE.Object3D>
  arms: { l: Arm; r: Arm }
  face: { weights: number[]; names: Record<string, number> } | null
  restLid: number
  /** Where the hips rest, across the seat and along it. */
  seat: { x: number; z: number }
}

function must(bones: Map<string, THREE.Object3D>, name: string): THREE.Object3D {
  const bone = bones.get(name)
  if (bone === undefined) throw new Error(`the character has no bone called ${name}`)
  return bone
}

const tmpMatrix = new THREE.Matrix4()
const vx = new THREE.Vector3()
const vz = new THREE.Vector3()

/** The rotation that carries the standard axes onto a bone's direction and its bend plane. */
function basis(direction: THREE.Vector3, normal: THREE.Vector3, out: THREE.Quaternion) {
  vx.copy(normal).addScaledVector(direction, -normal.dot(direction)).normalize()
  vz.crossVectors(vx, direction)
  tmpMatrix.makeBasis(vx, direction, vz)
  return out.setFromRotationMatrix(tmpMatrix)
}

export function createRig(scene: THREE.Object3D): Rig {
  const bones = new Map<string, THREE.Object3D>()
  let face: Rig['face'] = null
  scene.traverse((node) => {
    bones.set(node.name, node)
    const mesh = node as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh && mesh.morphTargetInfluences && mesh.morphTargetDictionary)
      face = { weights: mesh.morphTargetInfluences, names: mesh.morphTargetDictionary }
  })
  const root = must(bones, 'root')
  const extras = root.userData as {
    handFrames?: Record<Side, [number[], number[], number[]]>
    lidShut?: number
  }
  const frames = extras.handFrames
  if (frames === undefined) throw new Error('the character carries no hand frames')

  const inCharacter = (bone: THREE.Object3D): THREE.Vector3 => {
    const at = new THREE.Vector3()
    for (let b: THREE.Object3D | null = bone; b !== null && b !== root; b = b.parent)
      at.add(b.position)
    return at
  }
  const arm = (side: Side): Arm => {
    const get = (name: string) => must(bones, `${name}_${side}`)
    const [upper, fore, hand] = [get('upperarm'), get('forearm'), get('hand')]
    const a = fore.position.clone().normalize()
    const b = hand.position.clone().normalize()
    const normal = new THREE.Vector3().crossVectors(a, b).normalize()
    const [thumbAxis, outAxis, backAxis] = frames[side].map((axis) =>
      new THREE.Vector3().fromArray(axis),
    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
    const joints = (name: string) => [1, 2, 3].map((i) => must(bones, `${name}${i}_${side}`))
    return {
      side,
      clavicle: get('clavicle'),
      upper,
      fore,
      hand,
      fingers: FINGERS.map(joints),
      thumb: joints('thumb'),
      wrist: inCharacter(hand),
      upperLength: fore.position.length(),
      foreLength: hand.position.length(),
      upperBasis: basis(a, normal, new THREE.Quaternion()).invert(),
      foreBasis: basis(b, normal, new THREE.Quaternion()).invert(),
      foreAxis: b,
      thumbAxis,
      outAxis,
      backAxis,
      curlAxis: new THREE.Vector3().crossVectors(outAxis, backAxis).negate().normalize(),
      inLine: new THREE.Quaternion().setFromUnitVectors(outAxis, b),
    }
  }
  return {
    root,
    bones,
    arms: { l: arm('l'), r: arm('r') },
    face,
    restLid: extras.lidShut ?? 0.3,
    seat: { x: must(bones, 'pelvis').position.x, z: must(bones, 'pelvis').position.z },
  }
}

/** The lowest a wrist may go at a given reach, so no pose can push a palm into the table. */
export function tableFloor(z: number): number {
  const over = THREE.MathUtils.smoothstep(z, RAIL.near - 0.08, RAIL.near)
  const past = THREE.MathUtils.smoothstep(z, RAIL.far, RAIL.far + 0.07)
  return (RAIL.top + PALM) * over * (1 - past) + (FELT + PALM + 0.012) * past
}

const euler = new THREE.Euler()
const shoulder = new THREE.Vector3()
const target = new THREE.Vector3()
const toward = new THREE.Vector3()
const pole = new THREE.Vector3()
const elbow = new THREE.Vector3()
const normal = new THREE.Vector3()
const dirA = new THREE.Vector3()
const dirB = new THREE.Vector3()
const trunk = new THREE.Quaternion()
const qUpper = new THREE.Quaternion()
const qFore = new THREE.Quaternion()
const qHand = new THREE.Quaternion()
const qStep = new THREE.Quaternion()
const twist = new THREE.Quaternion()
const qTurn = new THREE.Quaternion()

function poseHand(arm: Arm, pitch: number, yaw: number, roll: number) {
  // Angles are in each hand's own sense; a mirrored gesture arrives already mirrored.
  qHand.setFromAxisAngle(arm.backAxis, yaw * RAD)
  qHand.multiply(qStep.setFromAxisAngle(arm.curlAxis, pitch * RAD))
  qHand.multiply(qStep.setFromAxisAngle(arm.outAxis, roll * RAD))
}

function solveArm(rig: Rig, arm: Arm, pose: Pose) {
  const r = arm.side === 'r'
  target.set(r ? pose.rx : pose.lx, r ? pose.ry : pose.ly, r ? pose.rz : pose.lz).add(arm.wrist)
  target.y = Math.max(target.y, tableFloor(target.z))

  // Where the shoulder has got to once the trunk has moved.
  trunk.identity()
  shoulder.set(0, 0, 0)
  for (const name of ['pelvis', 'spine', 'chest']) {
    const bone = must(rig.bones, name)
    shoulder.add(dirA.copy(bone.position).applyQuaternion(trunk))
    trunk.multiply(bone.quaternion)
  }
  shoulder.add(dirA.copy(arm.clavicle.position).applyQuaternion(trunk))
  const lift = pose.shrug * RAD * (r ? -1 : 1)
  // A long reach takes the shoulder with it.
  const reach = Math.max(
    0,
    dirB.copy(target).sub(shoulder).length() / (arm.upperLength + arm.foreLength) - 1,
  )
  arm.clavicle.quaternion.setFromEuler(
    euler.set(0, -Math.min(0.35, reach * 1.6) * (r ? -1 : 1), lift),
  )
  trunk.multiply(arm.clavicle.quaternion)
  shoulder.add(dirA.copy(arm.upper.position).applyQuaternion(trunk))

  toward.copy(target).sub(shoulder)
  const a = arm.upperLength
  const b = arm.foreLength
  const span = Math.min(toward.length(), (a + b) * 0.995)
  toward.normalize()
  target.copy(shoulder).addScaledVector(toward, span)
  const along = (a * a - b * b + span * span) / (2 * span)
  const out = Math.sqrt(Math.max(0, a * a - along * along))
  // Elbows hang by the ribs, or neighbours would sit with their arms through each other's; one that
  // would go through the rail on a long reach swings out and up just as far as it has to.
  const hang = -0.65 - Math.max(0, target.y - 0.9) * 2.2
  const swing = (k: number) => {
    pole.set((r ? -1 : 1) * (TUCKED + 0.85 * k), hang + (0.35 - hang) * k, -0.15)
    pole.addScaledVector(toward, -pole.dot(toward)).normalize()
    elbow.copy(shoulder).addScaledVector(toward, along).addScaledVector(pole, out)
    // The whole sleeve has to clear it, as far as the cuff, which is always just above.
    for (let i = 0; i < 5; i++) {
      dirA.copy(elbow).lerp(target, i / 6)
      if (dirA.y - tableFloor(dirA.z) < SLEEVE) return false
    }
    return true
  }
  if (!swing(0)) {
    let [low, high] = [0, 1]
    for (let i = 0; i < 9; i++) {
      const k = (low + high) / 2
      if (swing(k)) high = k
      else low = k
    }
    swing(high)
  }

  dirA.copy(elbow).sub(shoulder).normalize()
  dirB.copy(target).sub(elbow).normalize()
  normal.crossVectors(dirA, dirB).normalize()
  basis(dirA, normal, qUpper).multiply(arm.upperBasis)
  basis(dirB, normal, qFore).multiply(arm.foreBasis)
  arm.upper.quaternion.copy(trunk).invert().multiply(qUpper)

  if (r) poseHand(arm, pose.rp, pose.rw, pose.rr)
  else poseHand(arm, pose.lp, pose.lw, pose.lr)
  // Over the table a hand is set square to the felt. Off it, it goes where the forearm goes,
  // or the wrist would have to break to keep the palm level.
  const raised = THREE.MathUtils.smoothstep(target.y, 0.94, 1.06)
  if (raised > 0) qHand.slerp(qTurn.copy(qFore).multiply(arm.inLine).multiply(qHand), raised)
  // Half of the wrist's turn belongs to the forearm, or the skin wrings at the cuff.
  qHand.premultiply(qStep.copy(qFore).invert())
  const t = dirA.set(qHand.x, qHand.y, qHand.z).dot(arm.foreAxis)
  twist.set(arm.foreAxis.x * t, arm.foreAxis.y * t, arm.foreAxis.z * t, qHand.w).normalize()
  qStep.identity().slerp(twist, 0.55)
  qFore.multiply(qStep)
  arm.hand.quaternion.copy(qStep).invert().multiply(qHand)
  arm.fore.quaternion.copy(qUpper).invert().multiply(qFore)

  const held = r ? pose.rc : pose.lc
  const grip = r ? pose.rg : pose.lg
  arm.fingers.forEach((joints, f) => {
    // A pinch is made by the first two fingers; the others only follow.
    const share = f < 2 ? 1 : 0.55
    // Nobody's fingers lie level: each rests a little more closed than the one before it.
    const curl = held + (f - 1) * 0.035
    const bend = [
      curl * 62 + grip * 34 * share,
      curl * 72 + grip * 26 * share,
      curl * 42 + grip * 8,
    ]
    // Each finger lifts from the knuckle and falls in its turn, the little finger first.
    if (r && pose.drum > 0) {
      const lift = Math.max(0, Math.sin(pose.roll + f * 0.95)) ** 2 * pose.drum
      bend[0] = (bend[0] ?? 0) - 20 * lift
    }
    joints.forEach((joint, i) => {
      joint.quaternion.setFromAxisAngle(arm.curlAxis, (bend[i] ?? 0) * RAD)
    })
  })
  arm.thumb.forEach((joint, i) => {
    // A pinch opens the thumb round to meet the fingers; a fist folds it across them.
    const inward = (grip * ([20, 16, 18][i] ?? 0) - held * ([34, 30, 34][i] ?? 0)) * RAD
    joint.quaternion.setFromAxisAngle(arm.backAxis, inward * (r ? 1 : -1))
    joint.quaternion.multiply(
      qStep.setFromAxisAngle(arm.curlAxis, (grip * 14 + held * 16) * RAD * (i === 0 ? 1 : 0.4)),
    )
  })
}

const turn = (bone: THREE.Object3D, pitch: number, yaw: number, roll: number) =>
  bone.quaternion.setFromEuler(euler.set(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'))

export function applyPose(rig: Rig, pose: Pose): void {
  const bone = (name: string) => must(rig.bones, name)
  turn(bone('pelvis'), pose.lean * 0.3, 0, 0)
  bone('pelvis').position.x = rig.seat.x + pose.shift
  // Somebody reaching a long way comes forward on the seat as well as over the table.
  bone('pelvis').position.z = rig.seat.z + Math.max(0, pose.lean - 3) * 0.0032
  // The hips tip on the seat; the legs stay where they are.
  for (const side of ['l', 'r']) turn(bone(`thigh_${side}`), -pose.lean * 0.3, 0, 0)
  turn(bone('spine'), pose.lean * 0.4, pose.twist * 0.45, pose.tilt * 0.5)
  turn(bone('chest'), pose.lean * 0.3, pose.twist * 0.55, pose.tilt * 0.5)
  // The head stays level while the back moves under it.
  turn(
    bone('neck'),
    pose.hp * 0.35 - pose.lean * 0.45,
    pose.hy * 0.4,
    pose.hr * 0.4 - pose.tilt * 0.5,
  )
  turn(
    bone('head'),
    pose.hp * 0.65 - pose.lean * 0.45,
    pose.hy * 0.6,
    pose.hr * 0.6 - pose.tilt * 0.4,
  )
  solveArm(rig, rig.arms.l, pose)
  solveArm(rig, rig.arms.r, pose)
  const lid = THREE.MathUtils.clamp(pose.lid, -rig.restLid, 1)
  for (const side of ['l', 'r']) {
    turn(
      bone(`eye_${side}`),
      THREE.MathUtils.clamp(pose.gp, -14, 18),
      THREE.MathUtils.clamp(pose.gy, -26, 26),
      0,
    )
    // From wherever this player's lids rest to shut.
    turn(bone(`lid_${side}`), lid * 64 * (lid > 0 ? 1 - rig.restLid : 1), 0, 0)
  }
  if (rig.face !== null)
    for (const [name, index] of Object.entries(rig.face.names))
      rig.face.weights[index] = THREE.MathUtils.clamp(pose[name as keyof Pose] ?? 0, 0, 1.2)
}

/** Where palms have to be to stand behind chips they are pushing, in the sitter's own frame. */
export interface Push {
  x: number
  z: number
  /** How far the hands have come to it: 0 not at all, 1 against the chips. */
  w: number
  /** Both hands, side by side. */
  both: boolean
}

/** How high the middle of an upright palm stands with its heel on the felt. */
const HEEL = 0.052
/** The furthest anybody leans over the table, and how far they lean for each metre they are short, in degrees. */
const FURTHEST = 30
const BACK = 90
/** Half the distance between two palms pushing together. */
const SPREAD = 0.056

const middle = new THREE.Vector3()
const inHand = new THREE.Quaternion()
const inSeat = new THREE.Matrix4()
const palmAt = new THREE.Vector3()

/** The middle of a palm, in the room, as the bones stand now. */
export function palmOf(rig: Rig, side: Side, into: THREE.Vector3): THREE.Vector3 {
  const arm = rig.arms[side]
  arm.hand.getWorldPosition(into)
  arm.hand.getWorldQuaternion(inHand)
  return into.addScaledVector(middle.copy(arm.outAxis).applyQuaternion(inHand), 0.045)
}

/**
 * Sets palms behind the chips they are pushing.
 *
 * The chips keep to their own line on the felt and the arms are brought to them, measured on this
 * very pose, so the palm is against the chips whoever's palm it is. `under` is how far the hands
 * have to stay up for what is left of the stack.
 */
export function brace(rig: Rig, pose: Pose, push: Push, under: number): void {
  for (let pass = 0; pass < 5; pass++) {
    let short = 0
    rig.root.updateWorldMatrix(true, true)
    if (rig.root.parent === null) inSeat.identity()
    else inSeat.copy(rig.root.parent.matrixWorld).invert()
    for (const side of push.both ? (['r', 'l'] as const) : (['r'] as const)) {
      palmOf(rig, side, palmAt).applyMatrix4(inSeat)
      const aside = push.both ? (side === 'r' ? -SPREAD : SPREAD) : 0
      const dx = (push.x + aside - palmAt.x) * push.w
      const dy = (FELT + HEEL + under - palmAt.y) * push.w
      const dz = (push.z - palmAt.z) * push.w
      short = Math.max(short, dz)
      if (side === 'r') {
        pose.rx += dx
        pose.ry += dy
        pose.rz += dz
      } else {
        pose.lx += dx
        pose.ly += dy
        pose.lz += dz
      }
    }
    // What the arm has not got, the back gives.
    if (pass > 0) pose.lean = Math.max(pose.lean, Math.min(FURTHEST, pose.lean + short * BACK))
    applyPose(rig, pose)
  }
}
