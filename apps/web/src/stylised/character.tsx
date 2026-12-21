'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { STYLISED_CAST, type StylisedId } from './cast'
import { type Beat, DRINK_AT, type Look, type Pose, poseAt } from './motion'
import { HOLD, makeDrink, SAUCER, SHARED, TIP } from './props'
import { applyPose, createRig, FELT } from './rig'

export interface Clock {
  /** Seconds into the performance. */
  now: number
}

/**
 * One material for everybody. Colour is on the vertices, and the second pair of vertex
 * numbers is roughness and metalness, so skin, cloth, hair, gold and a wet eye are one draw.
 */
function castMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 1,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 finish;\nvarying vec2 vFinish;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFinish;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
  }
  material.customProgramCacheKey = () => 'river-cast'
  return material
}

/** Eyes take no shadow from the lids and brow round them, and give back a little light of their own: a set-in eye is otherwise a dark one. */
function eyeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0,
  })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.30;',
    )
  }
  material.customProgramCacheKey = () => 'river-eyes'
  return material
}

let eyes: THREE.MeshStandardMaterial | null = null
let shared: THREE.MeshStandardMaterial | null = null
const castSurface = () => {
  shared ??= castMaterial()
  return shared
}

const glass = new THREE.MeshPhysicalMaterial({
  color: '#dfeef0',
  transparent: true,
  opacity: 0.1,
  roughness: 0.05,
  metalness: 0,
  depthWrite: false,
})

export interface CharacterProps {
  id: StylisedId
  position: readonly [number, number, number]
  facing: number
  clock: RefObject<Clock>
  beats: readonly Beat[]
  looks: readonly Look[]
  onPose?: (pose: Pose) => void
  /** Where the right hand holds things, filled each frame for the chips to follow. */
  hand?: Grip | undefined
}

/**
 * A player's right hand as the chips see it: where the palm is, and how tall a pile it has to
 * keep clear beneath it. The chips write the height; the arm lifts to clear it.
 */
export interface Grip {
  at: THREE.Vector3
  under: number
}

export function Character({
  id,
  position,
  facing,
  clock,
  beats,
  looks,
  onPose,
  hand,
}: CharacterProps) {
  const member = STYLISED_CAST[id]
  const { scene } = useGLTF(member.asset)
  const { body, rig, drink, saucer, head, mouth } = useMemo(() => {
    const body = clone(scene)
    body.traverse((node) => {
      const mesh = node as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      const clear = (mesh.material as THREE.Material).name === 'glass'
      if (mesh.name.endsWith('_eyes')) {
        eyes ??= eyeMaterial()
        mesh.material = eyes
        mesh.frustumCulled = false
        return
      }
      if (!clear && mesh.geometry.getAttribute('finish') === undefined)
        mesh.geometry.setAttribute('finish', mesh.geometry.getAttribute('uv'))
      mesh.material = clear ? glass : castSurface()
      mesh.castShadow = !clear
      mesh.receiveShadow = !clear
      // Skinned bounds are those of the rest pose; a seated player never leaves the frame alone.
      mesh.frustumCulled = false
    })
    const rig = createRig(body)
    const head = rig.bones.get('head') ?? null
    const mouth = MOUTH
    const drink = member.drink === undefined ? null : makeDrink(member.drink)
    // A saucer stays where it stands; only the cup goes to the mouth.
    const saucer = drink?.getObjectByName(SAUCER) ?? null
    if (saucer !== null) drink?.remove(saucer)
    return { body, rig, drink, saucer, head, mouth }
  }, [scene, member.drink])
  useEffect(
    () => () => {
      // The geometry is the cache's; the skeleton, and the texture its bones are sent in, are ours.
      body.traverse((node) => {
        if ((node as THREE.SkinnedMesh).isSkinnedMesh)
          (node as THREE.SkinnedMesh).skeleton.dispose()
      })
      // So is the drink, made here: its geometry, and its materials but the shared glass.
      for (const made of [drink, saucer])
        made?.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.geometry.dispose()
          for (const material of [mesh.material].flat())
            if (!SHARED.has(material)) material.dispose()
        })
    },
    [body, drink, saucer],
  )

  const held = useMemo(
    () => ({
      hand: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      along: new THREE.Vector3(),
      back: new THREE.Vector3(),
      rest: new THREE.Vector3(),
      tilt: new THREE.Quaternion(),
      side: new THREE.Vector3(),
      foot: new THREE.Vector3(),
      lips: new THREE.Vector3(),
      toward: new THREE.Vector3(),
      rim: new THREE.Vector3(),
    }),
    [],
  )
  /** The drink in the hand as the arm now is: its foot in `held.hand`, its turn in its quaternion. */
  const grasp = (pose: Pose) => {
    if (drink === null) return
    const c = Math.cos(facing)
    const d = Math.sin(facing)
    body.updateMatrixWorld(true)
    const arm = rig.arms.r
    arm.hand.getWorldPosition(held.hand)
    arm.hand.getWorldQuaternion(held.turn)
    held.along.copy(arm.outAxis).applyQuaternion(held.turn)
    held.back.copy(arm.backAxis).applyQuaternion(held.turn)
    // Its axis in the curl of the fingers, a palm's thickness and its own radius off the hand,
    // and turned about the place the fingers close, not about its foot.
    const how = HOLD[member.drink ?? 'tumbler']
    held.hand.addScaledVector(held.along, 0.045).addScaledVector(held.back, -(how.radius + 0.013))
    // It tips toward the mouth wherever the hand has brought it.
    held.side.set(c, 0, -d)
    if (head !== null && pose.tip > 0) {
      held.lips.copy(mouth)
      head.localToWorld(held.lips)
      held.toward.subVectors(held.lips, held.hand).setY(0)
      if (held.toward.lengthSq() > 1e-6) held.side.crossVectors(held.toward.normalize(), UP)
    }
    held.tilt.setFromAxisAngle(held.side, -pose.tip * TIP * how.tip)
    drink.quaternion.setFromAxisAngle(UP, facing).premultiply(held.tilt)
    held.foot.set(0, -how.grip, 0).applyQuaternion(drink.quaternion)
    held.hand.add(held.foot)
  }

  /** The middle of the right palm, where a held pile's top sits. */
  const palm = (into: THREE.Vector3) => {
    body.updateMatrixWorld(true)
    const arm = rig.arms.r
    arm.hand.getWorldPosition(into)
    arm.hand.getWorldQuaternion(held.turn)
    held.along.copy(arm.outAxis).applyQuaternion(held.turn)
    into.addScaledVector(held.along, 0.045)
  }

  useFrame(() => {
    const pose = poseAt(member.manner, beats, looks, clock.current.now)
    applyPose(rig, pose)
    if (drink !== null && pose.hold > 0 && pose.tip < 0.3) {
      // While it is on the felt the hand goes to the glass where it stands, wherever the chair has
      // put it; the gesture's own reach only brings the arm near.
      const c = Math.cos(facing)
      const d = Math.sin(facing)
      held.rest.set(
        position[0] + DRINK_AT.x * c + DRINK_AT.z * d,
        FELT,
        position[2] - DRINK_AT.x * d + DRINK_AT.z * c,
      )
      grasp(pose)
      held.rim
        .subVectors(held.rest, held.hand)
        .multiplyScalar(Math.min(1, pose.hold) * (1 - pose.tip / 0.3))
      body.getWorldQuaternion(held.turn).invert()
      held.rim.applyQuaternion(held.turn)
      pose.rx += held.rim.x
      pose.ry += held.rim.y
      pose.rz += held.rim.z
      applyPose(rig, pose)
    }
    if (drink !== null && head !== null && pose.tip > 0 && pose.hold > 0.5) {
      // The gesture brings the hand up; the rim is then taken the rest of the way to the lips by
      // moving the arm, measured on this pose, so every drink meets the mouth whatever its size.
      grasp(pose)
      const how = HOLD[member.drink ?? 'tumbler']
      held.rim.set(0, how.rim, 0).applyQuaternion(drink.quaternion).add(held.hand)
      held.lips.copy(mouth)
      head.localToWorld(held.lips)
      // The near edge of the rim to the lip: its middle stands that far out from the face.
      held.toward.subVectors(held.rim, held.lips).setY(0)
      if (held.toward.lengthSq() > 1e-6)
        held.lips.addScaledVector(held.toward.normalize(), how.lip * 0.8)
      const w = Math.min(1, pose.tip / 0.3)
      held.lips.sub(held.rim).multiplyScalar(w)
      body.getWorldQuaternion(held.turn).invert()
      held.lips.applyQuaternion(held.turn)
      pose.rx += held.lips.x
      pose.ry += held.lips.y
      pose.rz += held.lips.z
      applyPose(rig, pose)
      // A small cup brings the fingers to the mouth with it: the hand keeps a fist's width off the
      // face, and the cup stops that much short of the lip rather than the knuckles going in.
      body.updateMatrixWorld(true)
      rig.arms.r.hand.getWorldPosition(held.rim)
      held.lips.copy(mouth)
      head.localToWorld(held.lips)
      held.toward.subVectors(held.rim, held.lips)
      const gap = held.toward.length()
      if (gap < CLEAR && gap > 1e-6) {
        held.toward.multiplyScalar(((CLEAR - gap) / gap) * w).applyQuaternion(held.turn)
        pose.rx += held.toward.x
        pose.ry += held.toward.y
        pose.rz += held.toward.z
        applyPose(rig, pose)
      }
    }
    if (hand !== undefined) {
      palm(hand.at)
      // Chips taken off a stack hang under the fingers: the palm rises over all of them, a column
      // as tall as the table allows included, instead of closing round the top few.
      const short = FELT + hand.under + PALM - hand.at.y
      if (hand.under > 0 && short > 0) {
        pose.ry += Math.min(LIFT, short)
        applyPose(rig, pose)
        palm(hand.at)
      }
    }
    onPose?.(pose)
    if (drink === null) return
    // Where it stands, and where it would be in the hand: between them by how far it is held.
    const c = Math.cos(facing)
    const d = Math.sin(facing)
    held.rest.set(
      position[0] + DRINK_AT.x * c + DRINK_AT.z * d,
      FELT,
      position[2] - DRINK_AT.x * d + DRINK_AT.z * c,
    )
    if (saucer !== null) {
      saucer.position.copy(held.rest)
      saucer.rotation.set(0, facing, 0)
    }
    const k = THREE.MathUtils.clamp(pose.hold, 0, 1)
    if (k <= 0.001) {
      drink.position.copy(held.rest)
      drink.quaternion.setFromAxisAngle(UP, facing)
      return
    }
    grasp(pose)
    drink.position.lerpVectors(held.rest, held.hand, k)
  })

  return (
    <>
      <primitive object={body} position={position} rotation={[0, facing, 0]} />
      {drink === null ? null : <primitive object={drink} />}
      {saucer === null ? null : <primitive object={saucer} />}
    </>
  )
}

const UP = THREE.Object3D.DEFAULT_UP
/** From the middle of the palm down to the top of what it holds: the fingers' thickness. */
export const PALM = 0.014
/** The most the arm will rise for a pile: past this the chips are pushed, not carried high. */
const LIFT = 0.16
/** How near the lips the hand's own pivot may come. */
const CLEAR = 0.085
/** The lower lip in the head bone's own frame, in metres. Measured on every member's pucker shape: within 7 mm of each other. */
const MOUTH: Readonly<THREE.Vector3> = new THREE.Vector3(0, 0.046, 0.116)

/** Everybody, fetched while the table is still empty. */
export function fetchCast(): void {
  for (const member of Object.values(STYLISED_CAST)) useGLTF.preload(member.asset)
}
