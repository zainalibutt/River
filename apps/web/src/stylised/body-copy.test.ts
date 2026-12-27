import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { describe, expect, it } from 'vitest'
import { copyBody } from './body-copy'

const FOLDER = 'apps/web/public/assets/stylised/'

const skinned = (body: THREE.Object3D) => {
  const all: THREE.SkinnedMesh[] = []
  body.traverse((node) => {
    if ((node as THREE.SkinnedMesh).isSkinnedMesh) all.push(node as THREE.SkinnedMesh)
  })
  return all
}

/** Every joint bent by an amount of its own, the same in each copy. */
const bend = (body: THREE.Object3D) => {
  let n = 0
  body.traverse((node) => {
    if ((node as THREE.Bone).isBone)
      node.rotateX(Math.sin(++n) * 0.4).rotateZ(Math.cos(n * 3) * 0.3)
  })
  body.position.set(1.2, 0, -0.7)
  body.rotation.y = 0.9
  body.updateMatrixWorld(true)
}

describe('a copied body', () => {
  it.each(readdirSync(FOLDER).filter((file) => file.endsWith('.glb')))(
    '%s hangs on one set of bones, every point exactly where it was',
    async (file) => {
      const bytes = readFileSync(FOLDER + file)
      const { scene } = await new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
          '',
        )
      const [was, is] = [clone(scene), copyBody(scene)]
      for (const body of [was, is]) bend(body)
      const [before, after] = [skinned(was), skinned(is)]
      expect(new Set(before.map((mesh) => mesh.skeleton)).size).toBe(before.length)
      expect(new Set(after.map((mesh) => mesh.skeleton)).size).toBe(1)
      for (const mesh of [...before, ...after]) mesh.skeleton.update()
      const [a, b] = [new THREE.Vector3(), new THREE.Vector3()]
      for (const [m, mesh] of before.entries()) {
        const other = after[m] as THREE.SkinnedMesh
        expect(other.name).toBe(mesh.name)
        // What the graphics card is sent, to the last number.
        expect(other.skeleton.boneMatrices).toEqual(mesh.skeleton.boneMatrices)
        expect(other.bindMatrix.equals(mesh.bindMatrix)).toBe(true)
        expect(other.bindMatrixInverse.equals(mesh.bindMatrixInverse)).toBe(true)
        const { count } = mesh.geometry.getAttribute('position')
        for (let i = 0; i < count; i += 97) {
          mesh.getVertexPosition(i, a)
          other.getVertexPosition(i, b)
          expect(b.equals(a)).toBe(true)
        }
      }
    },
  )
})
