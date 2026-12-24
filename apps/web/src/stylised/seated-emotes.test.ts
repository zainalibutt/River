import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { STYLISED_CAST } from './cast'
import { perform } from './emote-body'
import { ACTS, TABLE_EMOTES } from './emotes'
import { poseAt } from './motion'
import { applyPose, createRig, FELT, RAIL } from './rig'
import { PLACE } from './stage'
import { LIMITS, wristOf } from './wrist'

const position = (bone: THREE.Object3D) => bone.getWorldPosition(new THREE.Vector3())
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

it.each(['avery', 'quinn', 'okoro', 'ines'] as const)(
  'checks both hands of %s at 120 frames a second',
  async (id) => {
    const coin = new THREE.Object3D()
    const hat = id === 'avery' ? new THREE.Object3D() : undefined
    const member = STYLISED_CAST[id]
    const file = readFileSync(new URL(`../../public${member.asset}`, import.meta.url))
    const rig = createRig(
      (
        await loader.parseAsync(
          file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
          '',
        )
      ).scene,
    )
    const manner = { ...member.manner, habits: [], attitudes: [] }
    const chest = rig.bones.get('chest')
    if (!chest) throw new Error('Missing chest')
    for (const name of TABLE_EMOTES) {
      const length = ACTS[name].length
      for (const until of [length, length * 0.4, 0.29, 0.38, 0.84, 1.12, Math.min(2.61, length)]) {
        const doing = [{ name, at: 0, seated: true, until }]
        const prev = new Map<THREE.Object3D, THREE.Vector3>()
        const first = until === length ? 0 : Math.floor(until * 120) - 1
        const last = Math.ceil(Math.min(length + 0.02, until + 0.31) * 120)
        for (let i = first; i <= last; i++) {
          const t = i / 120
          const pose = poseAt(manner, [], [], t)
          applyPose(rig, pose)
          perform(rig, pose, doing, t, coin, hat)
          rig.root.updateMatrixWorld(true)
          const centre = position(chest)
          const sleeve = new THREE.Line3(position(rig.arms.l.upper), position(rig.arms.l.fore))
          for (const side of ['l', 'r'] as const) {
            const arm = rig.arms[side]
            const w = wristOf(rig, side)
            for (const k of ['bend', 'aside', 'over'] as const) {
              if (!(w[k] >= LIMITS[k].from && w[k] <= LIMITS[k].to))
                expect.fail(`${id} ${name} ${side} ${k} ${w[k]} at ${t}`)
            }
            for (const bone of [arm.hand, ...arm.fingers.flat(), ...arm.thumb]) {
              const at = position(bone)
              const was = prev.get(bone)
              const fail = (reason: string) =>
                expect.fail(`${id} ${name} ${bone.name} at ${t} stopped at ${until} ${reason}`)
              if (was && !(was.distanceTo(at) < 0.03)) fail('moved too far')
              prev.set(bone, at)
              if (at.z >= RAIL.near && at.z <= RAIL.far && at.y < RAIL.top + 0.009)
                fail('hit the rail')
              if (
                Math.abs(at.x - PLACE.cards.x) < 0.135 &&
                Math.abs(at.z - PLACE.cards.z) < 0.095 &&
                at.y < FELT + 0.012
              )
                fail('hit the cards')
              if (
                at.y < centre.y + 0.16 &&
                Math.hypot((at.x - centre.x) / 0.145, (at.z - centre.z) / 0.107) < 1
              )
                fail('entered the chest')
              if (
                side === 'r' &&
                name === 'brush' &&
                at.distanceTo(sleeve.closestPointToPoint(at, true, new THREE.Vector3())) < 0.06
              )
                fail('entered the sleeve')
            }
          }
        }
      }
    }
  },
  30000,
)
