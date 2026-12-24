/**
 * Puts a pose on a skeleton.
 *
 * Every joint in these files rests with no rotation, so a bone's quaternion is a rotation in
 * the character's own axes: +X their left, +Y up, +Z over the table. Arms are solved from
 * where the hand has to be, because at a card table the hands are the performance and an
 * elbow angle is only ever a consequence.
 */

import * as THREE from 'three'
import { type Pose, RISE } from './motion'
import { settle } from './wrist'

export const FELT = 0.76
/** The rail's crest, and how far in front of a sitter it runs. */
export const RAIL = { top: 0.812, near: 0.3, far: 0.45 }
const PALM = 0.02

/** How far out from the ribs an elbow hangs, against how far down; and how near the rail a sleeve may come. */
const TUCKED = 0.15
const SLEEVE = -0.03
const SLOPE = 1
/** Of an elbow: how many ways of holding it are weighed, how much of the rail is as bad as swinging all
 * the way out, how freely it mixes them, and what the mixture comes to with nothing in the way. */
const WAYS = 10
const THROUGH = 0.06
const GIVE = 0.2
const IDLE = (() => {
  let [sum, all] = [0, 0]
  for (let i = 0; i <= WAYS; i++) {
    const w = Math.exp(-i / WAYS / GIVE)
    sum += (w * i) / WAYS
    all += w
  }
  return sum / all
})()

/** How far forward of the seat the hips stand, and how far back the feet step to be under them. */
const STOOD = 0.1
const STEP = 0.25

const RAD = Math.PI / 180
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const
/** How much of the wrist's turn the forearm takes. */
export const SHARED = 0.55
/** An open hand's fingers stand a little apart, in degrees toward the thumb; closed, they come together. */
const FAN = [3.4, 0.5, -2.6, -6.2] as const
type Side = 'l' | 'r'

export interface Arm {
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
  /** How far the forearm is turned on itself in the pose it is in. */
  turned: THREE.Quaternion
}

export interface Rig {
  root: THREE.Object3D
  bones: Map<string, THREE.Object3D>
  arms: { l: Arm; r: Arm }
  face: { weights: number[]; names: Record<string, number> } | null
  restLid: number
  /** Where the hips rest: across the seat, above the floor and along it. */
  seat: { x: number; y: number; z: number }
  /** Where the ankles are when seated. */
  feet: Record<'l' | 'r', { y: number; z: number }>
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
      turned: new THREE.Quaternion(),
    }
  }
  const ankle = (side: 'l' | 'r') => {
    const at = { y: 0, z: 0 }
    for (const name of ['pelvis', `thigh_${side}`, `shin_${side}`, `foot_${side}`]) {
      at.y += must(bones, name).position.y
      at.z += must(bones, name).position.z
    }
    return at
  }
  return {
    root,
    bones,
    arms: { l: arm('l'), r: arm('r') },
    face,
    restLid: extras.lidShut ?? 0.3,
    seat: must(bones, 'pelvis').position.clone(),
    feet: { l: ankle('l'), r: ankle('r') },
  }
}

/** The lowest a wrist may go at a given reach, so no pose can push a palm into the table. */
export function tableFloor(z: number): number {
  const over = THREE.MathUtils.smoothstep(z, RAIL.near - 0.08, RAIL.near)
  const past = THREE.MathUtils.smoothstep(z, RAIL.far, RAIL.far + 0.07)
  return (RAIL.top + PALM) * over * (1 - past) + (FELT + PALM + 0.012) * past
}

/**
 * The least height for a sleeve. Before the rail it falls away as a slope and not a drop, so an
 * elbow coming forward is on its way up already when it gets there, and never has to jump.
 */
const sleeveFloor = (z: number): number =>
  z < RAIL.near ? RAIL.top + PALM - (RAIL.near - z) * SLOPE : tableFloor(z)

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
const qTurn = new THREE.Quaternion()

function poseHand(arm: Arm, pitch: number, yaw: number, roll: number) {
  // Angles are in each hand's own sense; a mirrored gesture arrives already mirrored.
  qHand.setFromAxisAngle(arm.backAxis, yaw * RAD)
  qHand.multiply(qStep.setFromAxisAngle(arm.curlAxis, pitch * RAD))
  qHand.multiply(qStep.setFromAxisAngle(arm.outAxis, roll * RAD))
}

/** A hand on something it is holding: where the wrist is and how it is turned, in the sitter's own frame. */
export interface Grasped {
  at: THREE.Vector3
  turn: THREE.Quaternion
  /** How far the arm is given to it: 0 not at all. */
  w: number
  /** How far the elbow is out from the ribs, from 0 to 1, so that the wrist need not break. */
  elbow: number
  /** Every joint of the fingers from the first to the little one, and then the thumb's. */
  joints: THREE.Quaternion[]
}

const faced = new THREE.Quaternion()
const carriedTo = new THREE.Vector3()
const wasAt = new THREE.Vector3()
/** A place by the face of somebody sitting straight, moved to where their head has got to. */
function withHead(rig: Rig, place: THREE.Vector3, w: number) {
  faced.identity()
  carriedTo.set(0, 0, 0)
  wasAt.set(0, 0, 0)
  for (const name of ['pelvis', 'spine', 'chest', 'neck', 'head']) {
    const bone = must(rig.bones, name)
    wasAt.add(name === 'pelvis' ? rig.seat : bone.position)
    carriedTo.add(dirA.copy(bone.position).applyQuaternion(faced))
    faced.multiply(bone.quaternion)
  }
  place.lerp(dirB.copy(place).sub(wasAt).applyQuaternion(faced).add(carriedTo), w)
}

function solveArm(rig: Rig, arm: Arm, pose: Pose, on?: Grasped, raisedBy?: number) {
  const r = arm.side === 'r'
  target.set(r ? pose.rx : pose.lx, r ? pose.ry : pose.ly, r ? pose.rz : pose.lz).add(arm.wrist)
  const atFace = THREE.MathUtils.clamp(r ? pose.rh : pose.lh, 0, 1)
  if (atFace > 0) withHead(rig, target, atFace)
  target.y = Math.max(target.y, tableFloor(target.z))
  if (on !== undefined) target.lerp(on.at, on.w)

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
  const under = 1 - THREE.MathUtils.smoothstep(toward.z, -0.4, 0.45)
  const swing = (k: number) => {
    pole.set((r ? -1 : 1) * (TUCKED + 0.85 * k), hang + (0.35 - hang) * k, -0.15)
    // With the hand straight below the shoulder down is no way to bend: the elbow goes out and back.
    pole.lerp(dirB.set((r ? -1 : 1) * 0.25, 0, -0.6), under)
    pole.addScaledVector(toward, -pole.dot(toward)).normalize()
    elbow.copy(shoulder).addScaledVector(toward, along).addScaledVector(pole, out)
    // How far the sleeve is through it. The cuff goes where the hand goes, whatever the elbow does.
    let through = 0
    for (let i = 0; i < 4; i++) {
      dirA.copy(elbow).lerp(target, i / 6)
      through = Math.max(through, sleeveFloor(dirA.z) + SLEEVE - dirA.y)
    }
    return through
  }
  // Each way of holding it costs what it swings and what it goes through, and the arm takes them
  // all by how little they cost. The single best one changes from one frame to the next, and the
  // elbow with it; this never does.
  let [sum, all] = [0, 0]
  for (let i = 0; i <= WAYS; i++) {
    const k = i / WAYS
    const w = Math.exp(-(k + swing(k) / THROUGH) / GIVE)
    sum += w * k
    all += w
  }
  const kept = Math.max(0, (sum / all - IDLE) / (1 - IDLE))
  swing(on === undefined ? kept : kept + Math.max(0, on.elbow - kept) * on.w)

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
  const raised = raisedBy ?? THREE.MathUtils.smoothstep(target.y, 0.94, 1.06)
  if (raised > 0) qHand.slerp(qTurn.copy(qFore).multiply(arm.inLine).multiply(qHand), raised)
  if (atFace > 0) qHand.premultiply(qTurn.identity().slerp(faced, atFace))
  if (on !== undefined) qHand.slerp(on.turn, on.w)
  // Half of the wrist's turn belongs to the forearm, or the skin wrings at the cuff, and neither of
  // them goes further than it would on anybody.
  qHand.premultiply(qStep.copy(qFore).invert())
  settle(arm, qHand, qStep, SHARED, Math.max(Math.min(1, pose.sure), on?.w ?? 0))
  arm.turned.copy(qStep)
  qFore.multiply(qStep)
  arm.hand.quaternion.copy(qStep).invert().multiply(qHand)
  arm.fore.quaternion.copy(qUpper).invert().multiply(qFore)

  const held = r ? pose.rc : pose.lc
  const grip = r ? pose.rg : pose.lg
  const late = r ? pose.rf : pose.lf
  arm.fingers.forEach((joints, f) => {
    // A pinch is made by the first two fingers; the others only follow.
    const share = f < 2 ? 1 : 0.55
    // Nobody's fingers lie level: each rests a little more closed than the one before it.
    const curl = held + (f - 1) * 0.035 - late * (f / 3)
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
    const open = (1 - THREE.MathUtils.smoothstep(curl, 0.2, 0.75)) * (1 - Math.min(1, grip)) ** 2
    joints[0]?.quaternion.premultiply(
      qStep.setFromAxisAngle(arm.backAxis, (FAN[f] ?? 0) * open * RAD * (r ? 1 : -1)),
    )
  })
  arm.thumb.forEach((joint, i) => {
    // A pinch opens the thumb round to meet the fingers; a fist folds it across them.
    const inward = (grip * ([20, 16, 18][i] ?? 0) - held * ([34, 30, 34][i] ?? 0)) * RAD
    joint.quaternion.setFromAxisAngle(arm.backAxis, inward * (r ? 1 : -1))
    joint.quaternion.multiply(
      qStep.setFromAxisAngle(arm.curlAxis, (grip * 14 + held * 16) * RAD * (i === 0 ? 1 : 0.4)),
    )
  })
  if (on !== undefined)
    for (const [i, joint] of [...arm.fingers.flat(), ...arm.thumb].entries())
      joint.quaternion.slerp(on.joints[i] as THREE.Quaternion, on.w)
}

/** Open the pointing fingers against the curl already in the hand. */
export function pointHand(arm: Arm, point: number, thumb: number, count = 1) {
  if (point > 0) {
    for (const joints of arm.fingers.slice(0, count))
      joints.forEach((joint, i) => {
        // The fingers are slightly bent even in the pose they were made in.
        joint.quaternion.slerp(
          qStep.setFromAxisAngle(arm.curlAxis, (i === 2 ? -21 : -14) * RAD),
          point,
        )
      })
  }
  if (thumb > 0)
    arm.thumb.forEach((joint, i) => {
      const out = (arm.side === 'r' ? 1 : -1) * (i === 0 ? 27 : 12)
      joint.quaternion.slerp(qStep.setFromAxisAngle(arm.backAxis, out * RAD), thumb)
    })
}

const turn = (bone: THREE.Object3D, pitch: number, yaw: number, roll: number) =>
  bone.quaternion.setFromEuler(euler.set(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'))

const hip = new THREE.Vector3()

/** The legs, from where the hips are to feet that stay planted, or step back under somebody rising. */
function standOn(rig: Rig, pose: Pose) {
  const pelvis = must(rig.bones, 'pelvis')
  for (const side of ['l', 'r'] as const) {
    const thigh = must(rig.bones, `thigh_${side}`)
    const shin = must(rig.bones, `shin_${side}`)
    const foot = must(rig.bones, `foot_${side}`)
    hip.copy(thigh.position).applyQuaternion(pelvis.quaternion).add(pelvis.position)
    // One foot, then the other, each off the floor as it goes.
    const step = THREE.MathUtils.smoothstep(
      pose.step,
      side === 'r' ? 0 : 0.38,
      side === 'r' ? 0.6 : 1,
    )
    const { y, z } = rig.feet[side]
    const down = hip.y - (y + Math.sin(step * Math.PI) * 0.018)
    const ahead = z - step * STEP - hip.z
    const a = Math.hypot(shin.position.y, shin.position.z)
    const b = Math.hypot(foot.position.y, foot.position.z)
    const span = Math.min(Math.hypot(down, ahead), (a + b) * 0.9995)
    const knee = Math.acos(
      THREE.MathUtils.clamp((a * a + span * span - b * b) / (2 * a * span), -1, 1),
    )
    // Angles below straight ahead. The knee is always in front of the line from hip to foot.
    const line = Math.atan2(down, ahead)
    const upper = line - knee
    const lower = Math.atan2(
      Math.sin(line) * span - Math.sin(upper) * a,
      Math.cos(line) * span - Math.cos(upper) * a,
    )
    const thighTurn = upper - Math.atan2(-shin.position.y, shin.position.z)
    const shinTurn = lower - Math.atan2(-foot.position.y, foot.position.z)
    turn(thigh, thighTurn / RAD - pose.lean * 0.3, 0, 0)
    turn(shin, (shinTurn - thighTurn) / RAD, 0, 0)
    turn(foot, -shinTurn / RAD, 0, 0)
  }
}

export function applyPose(rig: Rig, pose: Pose, raised?: Partial<Record<Side, number>>): void {
  const bone = (name: string) => must(rig.bones, name)
  turn(bone('pelvis'), pose.lean * 0.3, 0, 0)
  bone('pelvis').position.x = rig.seat.x + pose.shift
  // Somebody reaching a long way comes forward on the seat as well as over the table, and somebody
  // getting up brings the hips over the feet before they go up.
  const over = THREE.MathUtils.smoothstep(pose.plant, 0, 1)
  const scoot = Math.max(0, pose.lean - 3) * 0.0032 * (1 - pose.plant)
  // The hands stay on what they are on: only the body comes in with the chair.
  bone('pelvis').position.z = rig.seat.z + scoot + pose.drawn * (1 - over) + over * STOOD
  bone('pelvis').position.y = rig.seat.y + pose.rise * RISE
  standOn(rig, pose)
  // A breath opens the chest over a back that stays where it is, and the head rides level on it.
  turn(bone('spine'), pose.lean * 0.4 + pose.swell * 0.5, pose.twist * 0.45, pose.tilt * 0.5)
  turn(bone('chest'), pose.lean * 0.3 - pose.swell * 1.3, pose.twist * 0.55, pose.tilt * 0.5)
  // The head stays level while the back moves under it.
  turn(
    bone('neck'),
    pose.hp * 0.35 - pose.lean * 0.45 + pose.swell * 0.8,
    pose.hy * 0.4,
    pose.hr * 0.4 - pose.tilt * 0.5,
  )
  turn(
    bone('head'),
    pose.hp * 0.65 - pose.lean * 0.45,
    pose.hy * 0.6,
    pose.hr * 0.6 - pose.tilt * 0.4,
  )
  solveArm(rig, rig.arms.l, pose, undefined, raised?.l)
  solveArm(rig, rig.arms.r, pose, undefined, raised?.r)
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

/** The right arm again, for a hand that has hold of something: the body has to have been posed already. */
export function reachWith(rig: Rig, pose: Pose, on: Grasped): void {
  solveArm(rig, rig.arms.r, pose, on)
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
 * have to stay up for what is left of the stack. `left` is for somebody whose right hand is full.
 */
export function brace(rig: Rig, pose: Pose, push: Push, under: number, left = false): void {
  const pushing = left ? (['l'] as const) : push.both ? (['r', 'l'] as const) : (['r'] as const)
  for (let pass = 0; pass < 5; pass++) {
    let short = 0
    rig.root.updateWorldMatrix(true, true)
    if (rig.root.parent === null) inSeat.identity()
    else inSeat.copy(rig.root.parent.matrixWorld).invert()
    for (const side of pushing) {
      palmOf(rig, side, palmAt).applyMatrix4(inSeat)
      const aside = pushing.length > 1 ? (side === 'r' ? -SPREAD : SPREAD) : 0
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
