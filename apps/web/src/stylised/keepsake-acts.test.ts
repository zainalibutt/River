import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { STYLISED_CAST } from './cast'
import { LENGTH, TOUCHES, touchAt } from './keepsake-acts'
import { Press } from './keepsake-button'
import { handFor, homeOf, TOWARD } from './keepsake-carry'
import { KEEPSAKES, live, makeKeepsake, STILL } from './keepsakes'
import { shutsAfter } from './manners-gate'
import { dry, poseAt } from './motion'
import { applyPose, createRig, palmOf } from './rig'
import { HERO } from './stage'
import { LIMITS, wristOf } from './wrist'

describe('playing with a keepsake', () => {
  it('distinguishes a click, a hold and an interrupted look', () => {
    const p = new Press()
    p.begin(0)
    p.end(0.349)
    expect(p.clicked).toBe(true)
    p.begin(1)
    expect(p.amount(1.34)).toBe(0)
    expect(p.amount(1.525)).toBeCloseTo(0.5)
    expect(p.amount(1.7)).toBeCloseTo(1)
    p.end(2)
    expect(p.clicked).toBe(false)
    expect(p.amount(2.125)).toBeCloseTo(0.5)
    expect(p.amount(2.25)).toBe(0)
    p.begin(3)
    p.end(3.2, true)
    expect(p.clicked).toBe(false)
  })

  it('moves the parts at the right moments', () => {
    expect(touchAt('Snap', 0.33)?.moved.lid).toBe(1)
    expect(touchAt('Snap', 0.62)?.moved.lid).toBe(0)
    expect(touchAt('Wind', 1.05)?.moved.crown).toBe(6)
    expect(touchAt('Swirl', 1.2)?.moved.round).toBeCloseTo(3)
    expect(touchAt('To the lamp', 0.6)?.offset.y).toBeCloseTo(0.358)
    expect(touchAt('Tilt', 0.6)?.moved.tilt).toBe(9)
    expect(touchAt('Turn', 1.2)?.moved.spin).toBe(1)
  })

  it('keeps the muzzle down in the cup throughout the turn and every return', () => {
    const made = makeKeepsake('pistol')
    const barrels = made.parts.lift
    if (!barrels) throw new Error('Missing barrels')
    made.whole.rotation.y = TOWARD
    const down = new THREE.Vector3(0, -1, 0)
    const muzzle = new THREE.Vector3()
    const day = new Date()
    let angle = 0
    for (const stop of [Infinity, 0.31, 0.6, 0.82, 1.14]) {
      for (let i = 0; i <= 216; i++) {
        const t = i / 120
        const act = touchAt('Turn', t, stop)
        live(made, act?.moved ?? STILL, t, day)
        made.whole.position.copy(act?.offset ?? new THREE.Vector3())
        made.whole.updateMatrixWorld()
        muzzle.copy(down).transformDirection(barrels.matrixWorld)
        angle = Math.max(angle, muzzle.angleTo(down))
        expect(made.whole.position.length()).toBe(0)
      }
    }
    expect(angle).toBeLessThanOrEqual(THREE.MathUtils.degToRad(20))
  })

  it.each(['avery', 'quinn'] as const)(
    'keeps both hands and wrists within reach for %s',
    async (id) => {
      const member = STYLISED_CAST[id]
      const bytes = readFileSync(new URL(`../../public${member.asset}`, import.meta.url))
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const scene = await loader.parseAsync(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        '',
      )
      const rig = createRig(scene.scene)
      const carry = handFor(rig)
      const manner = dry(member.manner)
      const points = Object.values(rig.arms).flatMap((arm) => [
        arm.hand,
        ...arm.fingers.flatMap((f) => f.slice(-1)),
        ...arm.thumb.slice(-1),
      ])
      const previous = Array.from({ length: points.length + 2 }, () => new THREE.Vector3())
      const at = new THREE.Vector3()
      for (const item of KEEPSAKES) {
        const where = homeOf(HERO, item)
        if (!where) throw new Error('Missing place')
        const home = new THREE.Vector3().copy(where)
        for (const name of TOUCHES[item]) {
          for (const turn of [Infinity, 0.14, 0.31, 0.62, 0.91, 1.32]) {
            if (Number.isFinite(turn) && turn >= LENGTH[name]) continue
            const stop = shutsAfter([{ kind: 'turn', seat: HERO, at: turn }], HERO, 0)
            const end = Number.isFinite(stop) ? stop + 0.3 : LENGTH[name]
            expect(touchAt(name, end, stop)).toBeNull()
            for (let i = -1; i <= Math.ceil(end * 120) + 1; i++) {
              const t = i / 120
              const pose = poseAt(manner, [], [], t)
              applyPose(rig, pose)
              const action = touchAt(name, t, stop)
              if (action) carry(pose, home, action)
              rig.root.updateMatrixWorld(true)
              const check = (j: number) => {
                const last = previous[j]
                if (!last) throw new Error('Missing joint')
                if (i >= 0 && last.distanceTo(at) >= 0.03)
                  expect.fail(
                    `${name} at ${t} stopped ${stop} joint ${j} moved ${last.distanceTo(at)}`,
                  )
                last.copy(at)
              }
              points.forEach((joint, j) => {
                at.setFromMatrixPosition(joint.matrixWorld)
                check(j)
              })
              for (const side of ['l', 'r'] as const) {
                palmOf(rig, side, at)
                check(points.length + Number(side === 'r'))
                const wrist = wristOf(rig, side)
                for (const key of ['bend', 'aside', 'over'] as const) {
                  const { from, to } = LIMITS[key]
                  if (wrist[key] < from || wrist[key] > to)
                    expect.fail(`${name} at ${t} stopped ${stop} ${side} ${key} ${wrist[key]}`)
                }
              }
            }
          }
        }
      }
    },
    30000,
  )
})
