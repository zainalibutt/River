'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { STYLISED_CAST, type StylisedId } from './cast'
import { type Beat, DRINK_AT, type Look, type Pose, poseAt } from './motion'
import { makeDrink, SHARED } from './props'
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
  /** Filled each frame with where the right hand holds things, for the chips to follow. */
  hand?: THREE.Vector3 | undefined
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
  const { body, rig, drink } = useMemo(() => {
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
    const drink = member.drink === undefined ? null : makeDrink(member.drink)
    return { body, rig, drink }
  }, [scene, member.drink])
  useEffect(
    () => () => {
      // The geometry is the cache's; the skeleton, and the texture its bones are sent in, are ours.
      body.traverse((node) => {
        if ((node as THREE.SkinnedMesh).isSkinnedMesh)
          (node as THREE.SkinnedMesh).skeleton.dispose()
      })
      // So is the drink, made here: its geometry, and its materials but the shared glass.
      drink?.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        for (const material of [mesh.material].flat()) if (!SHARED.has(material)) material.dispose()
      })
    },
    [body, drink],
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
    }),
    [],
  )
  useFrame(() => {
    const pose = poseAt(member.manner, beats, looks, clock.current.now)
    applyPose(rig, pose)
    onPose?.(pose)
    if (hand !== undefined) {
      body.updateMatrixWorld(true)
      const arm = rig.arms.r
      arm.hand.getWorldPosition(held.hand)
      arm.hand.getWorldQuaternion(held.turn)
      held.along.copy(arm.outAxis).applyQuaternion(held.turn)
      hand.copy(held.hand).addScaledVector(held.along, 0.045)
    }
    if (drink === null) return
    // Where it stands, and where it would be in the hand: between them by how far it is held.
    const c = Math.cos(facing)
    const d = Math.sin(facing)
    held.rest.set(
      position[0] + DRINK_AT.x * c + DRINK_AT.z * d,
      FELT,
      position[2] - DRINK_AT.x * d + DRINK_AT.z * c,
    )
    const k = THREE.MathUtils.clamp(pose.hold, 0, 1)
    if (k <= 0.001) {
      drink.position.copy(held.rest)
      drink.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, facing)
      return
    }
    body.updateMatrixWorld(true)
    const arm = rig.arms.r
    arm.hand.getWorldPosition(held.hand)
    arm.hand.getWorldQuaternion(held.turn)
    held.along.copy(arm.outAxis).applyQuaternion(held.turn)
    held.back.copy(arm.backAxis).applyQuaternion(held.turn)
    // In the curl of the fingers, a little below the knuckles.
    held.hand.addScaledVector(held.along, 0.05).addScaledVector(held.back, -0.03)
    held.hand.y -= 0.035
    drink.position.lerpVectors(held.rest, held.hand, k)
    held.side.set(c, 0, -d)
    held.tilt.setFromAxisAngle(held.side, -pose.tip * 1.05)
    drink.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, facing).premultiply(held.tilt)
  })
  return (
    <>
      <primitive object={body} position={position} rotation={[0, facing, 0]} />
      {drink === null ? null : <primitive object={drink} />}
    </>
  )
}

/** Everybody, fetched while the table is still empty. */
export function fetchCast(): void {
  for (const member of Object.values(STYLISED_CAST)) useGLTF.preload(member.asset)
}
