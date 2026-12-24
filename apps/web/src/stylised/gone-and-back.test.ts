import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { STYLISED_CAST } from './cast'
import { walksOf } from './coming'
import { leavesAt, standsOf } from './coming-table'
import { overLap } from './lap'
import { LiveTable } from './live'
import { createRig } from './rig'
import { type Act, arrange, HERO } from './stage'
import { anybody } from './wardrobe'

// The weave is drawn on a canvas, and there is none here; the cut does not depend on it.
vi.mock('./fitting-cloth', () => ({ clothOf: () => ({}) }))

arrange(6)
afterAll(() => arrange(6))

describe('leaving the table', () => {
  const turn: Act = { at: 3, kind: 'turn', seat: 2 }
  it('waits until the pot has been pushed, and does not wait for one that has not', () => {
    const win: Act = { at: 20, kind: 'win', seat: 2, big: false, amount: 900 }
    expect(leavesAt([turn], 12)).toBe(12)
    expect(leavesAt([turn, win], 12)).toBeGreaterThan(win.at + 1)
    expect(leavesAt([turn, win], 60)).toBe(60)
  })

  it('stands somebody up to go, and sits them down again if they come back', () => {
    const own = (comings: Parameters<typeof walksOf>[0]) =>
      standsOf(walksOf(comings).filter(({ place }) => place === 2))
    const [gone] = own([{ place: 2, at: 10, kind: 'out' }])
    expect(gone?.down).toBe(Number.POSITIVE_INFINITY)
    const both = own([
      { place: 2, at: 10, kind: 'out' },
      { place: 2, at: 60, kind: 'in' },
    ])
    expect(both).toHaveLength(2)
    for (const { down } of both) {
      expect(down).toBeGreaterThan(60)
      expect(down).toBeLessThan(100)
    }
  })
})

describe('a bet by somebody who has only just sat down', () => {
  for (const known of [true, false])
    it(`is ${known ? '' : 'not '}all in when what they have is ${known ? '' : 'not '}known`, () => {
      const table = new LiveTable()
      table.begin(
        10,
        [0, 1, 2, HERO],
        Array.from({ length: 9 }, () => 300),
      )
      table.turn(10.3, 1)
      table.commit(10.4, 1, 300, false, known)
      expect(table.state.hand.some((act) => act.kind === 'allin')).toBe(known)
    })
})

describe('a gown on somebody sitting down', () => {
  it('covers the lap, reaches the floor and hangs on their own bones', async () => {
    const file = readFileSync(`apps/web/public${STYLISED_CAST.quinn.asset}`)
    const { scene } = await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(new Uint8Array(file).buffer as ArrayBuffer, '')
    const body = scene as unknown as THREE.Object3D
    const rig = createRig(body)
    const worn = { ...anybody(() => 0.5), outfit: 'gown' as const }
    const skirt = overLap(body, rig.seat, worn, new THREE.MeshStandardMaterial())
    if (skirt === null) throw new Error('No skirt was cut')
    skirt.geometry.computeBoundingBox()
    const box = skirt.geometry.boundingBox ?? new THREE.Box3()
    expect(box.min.y).toBeGreaterThanOrEqual(0)
    expect(box.min.y).toBeLessThan(0.08)
    // From the waist, over the knees.
    expect(box.max.y).toBeGreaterThan(rig.seat.y)
    expect(box.max.z).toBeGreaterThan(0.5)
    const weight = skirt.geometry.getAttribute('skinWeight')
    for (let i = 0; i < weight.count; i++)
      expect(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i)).toBeCloseTo(1, 4)
  })
})
