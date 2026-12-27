import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { STYLISED_CAST } from './cast'
import { LENGTH, TOUCHES, touchAt } from './keepsake-acts'
import { Press } from './keepsake-button'
import { handFor, homeOf } from './keepsake-carry'
import { KEEPSAKES } from './keepsakes'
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
    expect(touchAt('Inspect', 4.65)?.moved.open).toBe(1)
    expect(touchAt('Inspect', 5)?.moved.open).toBe(0)
    expect(touchAt('Inspect', 3.95)?.moved.spin).toBe(2.5)
  })

  it('is taken up, turned and laid down again without a jump, and never points at anybody', () => {
    for (const stop of [Infinity, 0.6, 1.8, 3.2, 4.6, 5.8]) {
      let was = touchAt('Inspect', 0, stop)?.free
      const end = Number.isFinite(stop) ? stop + 0.3 : LENGTH.Inspect
      for (let i = 1; i < end * 120; i++) {
        const free = touchAt('Inspect', i / 120, stop)?.free
        if (!free || !was) throw new Error('Nothing in the hand')
        expect(free.finger.distanceTo(was.finger)).toBeLessThan(0.03)
        expect(Math.abs(free.round - was.round)).toBeLessThan(0.35)
        expect(Math.abs(free.thrown - was.thrown)).toBeLessThan(0.03)
        for (const k of ['held', 'grip', 'loose', 'near'] as const)
          expect(Math.abs(free[k] - was[k])).toBeLessThan(0.2)
        // Held still to be looked at, it is over everybody's heads that it points.
        const t = i / 120
        if (stop === Infinity && ((t > 1.2 && t < 1.32) || (t > 2.3 && t < 5.2))) {
          expect(free.aim[1]).toBeLessThan(-9)
          expect(Math.abs(Math.sin(free.round / 2))).toBeLessThan(0.02)
        }
        was = free
      }
      expect(was?.held).toBeLessThan(0.1)
      expect(was?.thrown).toBeLessThan(0.02)
    }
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
