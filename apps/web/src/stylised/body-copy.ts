import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'

/** Round somebody in their chair or on their feet, whatever their arms are doing. */
const ROUND = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.1), 1.3)

/**
 * A body of somebody's own, from the one everybody of that name is copied from.
 *
 * The parts of a body are hung on one set of bones. Copying gives each part a set of its own on the
 * very same bones, and every set is worked out and sent to the graphics card again for each picture:
 * so they are given one between them again, wherever it is the same to the last number.
 */
export function copyBody(scene: THREE.Object3D): THREE.Object3D {
  const body = clone(scene)
  const sets: THREE.Skeleton[] = []
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    const same = sets.find((set) => alike(set, mesh.skeleton))
    if (same === undefined) sets.push(mesh.skeleton)
    else mesh.skeleton = same
    // Only asked for to decide what is drawn first. Left to be worked out, it is every point of the
    // body through every bone, a tenth of a second for each part of each person who sits down.
    mesh.boundingSphere = ROUND.clone()
  })
  return body
}

function alike(a: THREE.Skeleton, b: THREE.Skeleton): boolean {
  return (
    a.bones.length === b.bones.length &&
    a.bones.every((bone, i) => bone === b.bones[i]) &&
    a.boneInverses.every((inverse, i) => inverse.equals(b.boneInverses[i] as THREE.Matrix4))
  )
}
