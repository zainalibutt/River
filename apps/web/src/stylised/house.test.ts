import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { companyOf, houseOf, newcomer } from '@/lib/seat-cast'
import { CAST_IDS, HOUSE_IDS, STYLISED_CAST } from './cast'
import { hold, holding, lipsOf } from './held'
import { HOUSE_LIGHT, rareIn } from './house'
import { FACE_LIGHT } from './light'
import { GESTURES, poseAt } from './motion'
import { HOLD } from './props'
import { applyPose, createRig } from './rig'

describe('the two players of the house', () => {
  it('sit only in the seats of the two bots they are', () => {
    expect(houseOf('bot:nell')).toBe('nyx')
    expect(houseOf('bot:midas')).toBe('midas')
    for (const id of ['Nyx', 'midas', 'bot:mags', '', null]) expect(houseOf(id)).toBeNull()
    for (const room of ['a', 'river', 'k3']) {
      expect(companyOf(room)).toHaveLength(CAST_IDS.length)
      for (const id of HOUSE_IDS) expect(companyOf(room)).not.toContain(id)
    }
  })

  it('has the rare thread in a few rooms, and the same few every time', () => {
    const rooms = Array.from({ length: 900 }, (_, i) => `room-${i}`)
    const rare = rooms.filter(rareIn)
    expect(rare.length).toBeGreaterThan(50)
    expect(rare.length).toBeLessThan(160)
    expect(rooms.filter(rareIn)).toEqual(rare)
  })

  it('finds the places in the lamp on the faces that it changes', () => {
    expect(HOUSE_LIGHT).toContain('vFinish.x - 0.36')
    expect(HOUSE_LIGHT).toContain('float metal')
    expect(HOUSE_LIGHT).not.toBe(FACE_LIGHT)
  })

  it('takes a glass to the lips, weighing about what anybody does', {
    timeout: 60_000,
  }, async () => {
    for (const id of HOUSE_IDS) {
      const { asset, drink, manner } = STYLISED_CAST[id]
      const file = readFileSync(new URL(`../../public${asset}`, import.meta.url))
      const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const { scene } = await loader.parseAsync(buffer as ArrayBuffer, '')
      let [parts, triangles] = [0, 0]
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (!mesh.isMesh) return
        parts++
        triangles += (mesh.geometry.index?.count ?? 0) / 3
      })
      expect(parts).toBe(3)
      expect(triangles).toBeLessThan(27_000)
      if (drink === undefined || drink === 'cigar') throw new Error(id)
      const rig = createRig(scene)
      const has = holding(rig, drink, id)
      const full = GESTURES.sip.find(([, values]) => values.tip === 1)?.[0] ?? 0
      const at = (full + 0.1) / manner.tempo
      const still = { ...manner, habits: [], attitudes: [] }
      const pose = poseAt(still, [{ at: 0, gesture: 'sip' }], [], at)
      const thing = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
      applyPose(rig, pose)
      hold(rig, pose, has, new THREE.Vector3(-0.38, 0.814, 0.4), new THREE.Quaternion(), thing)
      scene.updateMatrixWorld(true)
      const lips = lipsOf(rig, has.parting, new THREE.Vector3()).sub(thing.position)
      lips.applyQuaternion(thing.quaternion.clone().invert())
      const { lip, rim } = HOLD[drink]
      expect(Math.hypot(Math.hypot(lips.x, lips.z) - lip, lips.y - rim), id).toBeLessThan(0.012)
    }
  })
})

describe('whoever takes a chair that has been left', () => {
  it('is somebody else, and nobody who is at the table', () => {
    const here = CAST_IDS.slice(0, 9)
    for (let turn = 0; turn < 40; turn++) {
      const id = newcomer(CAST_IDS, here, here[2], turn)
      expect(id).not.toBeNull()
      expect(here).not.toContain(id)
    }
    expect(newcomer(CAST_IDS, CAST_IDS, 'sato', 3)).toBeNull()
  })
})
