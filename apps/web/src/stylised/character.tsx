'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { STYLISED_CAST, type StylisedId } from './cast'
import { type Beat, type Look, type Pose, poseAt } from './motion'
import { applyPose, createRig } from './rig'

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
}

export function Character({ id, position, facing, clock, beats, looks, onPose }: CharacterProps) {
  const member = STYLISED_CAST[id]
  const { scene } = useGLTF(member.asset)
  const { body, rig } = useMemo(() => {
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
    return { body, rig }
  }, [scene])
  useEffect(
    () => () => {
      // The geometry is the cache's; the skeleton, and the texture its bones are sent in, are ours.
      body.traverse((node) => {
        if ((node as THREE.SkinnedMesh).isSkinnedMesh)
          (node as THREE.SkinnedMesh).skeleton.dispose()
      })
    },
    [body],
  )

  useFrame(() => {
    const pose = poseAt(member.manner, beats, looks, clock.current.now)
    applyPose(rig, pose)
    onPose?.(pose)
  })
  return <primitive object={body} position={position} rotation={[0, facing, 0]} />
}

/** Everybody, fetched while the table is still empty. */
export function fetchCast(): void {
  for (const member of Object.values(STYLISED_CAST)) useGLTF.preload(member.asset)
}
