import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { CAST_IDS, STYLISED_CAST } from './cast'
import { perform } from './emote-body'
import { ACTS, type ActName, NOTICES } from './emotes'
import { GESTURES, type GestureName, type Manner, poseAt } from './motion'
import { applyPose, createRig, type Rig } from './rig'
import { wristOf } from './wrist'

/** As far as anybody's goes, in degrees. */
const NATURAL = { bend: [-72, 64], aside: [-50, 45], over: [-90, 100] } as const
/** The conductor's alone, where the flat of a hand follows what it is pushing. */
const HIS = new Set<string>(['sweep', 'pushL', 'pushR'])

function natural(rig: Rig, what: string) {
  rig.root.updateMatrixWorld(true)
  for (const side of ['l', 'r'] as const) {
    const wrist = wristOf(rig, side)
    for (const name of ['bend', 'aside', 'over'] as const) {
      const [from, to] = NATURAL[name]
      if (wrist[name] < from || wrist[name] > to)
        expect.fail(`${what}, ${side} ${name}: ${wrist[name].toFixed(0)}`)
    }
  }
}

describe('a wrist', () => {
  it('goes no further than a wrist goes, in anything anybody does', async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const coin = new THREE.Object3D()
    for (const id of CAST_IDS) {
      const file = readFileSync(new URL(`../../public${STYLISED_CAST[id].asset}`, import.meta.url))
      const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
      const rig = createRig((await loader.parseAsync(bytes as ArrayBuffer, '')).scene)
      const manner: Manner = { ...STYLISED_CAST[id].manner, habits: [] }
      for (const [name, keys] of Object.entries(GESTURES)) {
        if (HIS.has(name)) continue
        for (let t = 0; t < (keys.at(-1)?.[0] ?? 0); t += 0.05) {
          applyPose(rig, poseAt(manner, [{ at: 0, gesture: name as GestureName }], [], t))
          natural(rig, `${id} ${name} at ${t.toFixed(2)}`)
        }
      }
      const stood: Manner = { ...manner, stance: 'easy' }
      for (const [name, act] of Object.entries({ ...ACTS, ...NOTICES }))
        for (let t = 0; t < act.length; t += 0.05) {
          const pose = poseAt(stood, [], [], t, [{ up: -1e6, down: Number.POSITIVE_INFINITY }])
          applyPose(rig, pose)
          perform(rig, pose, [{ name: name as ActName, at: 0 }], t, coin)
          natural(rig, `${id} ${name} at ${t.toFixed(2)}`)
        }
    }
  }, 120_000)
})
