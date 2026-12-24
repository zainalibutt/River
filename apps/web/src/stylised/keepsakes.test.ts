import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { chair } from './director'
import { homeOf } from './keepsake-carry'
import { facingBoth } from './keepsake-mirror'
import { handsAt, KEEPSAKES, live, makeKeepsake, STILL } from './keepsakes'
import { arrange, BOARD, fromSeat, HERO, PLACE, POT, type Spot } from './stage'

describe('the things on the rail', () => {
  it('are small enough for the place they stand in', () => {
    for (const id of KEEPSAKES) {
      const made = makeKeepsake(id)
      live(made, STILL, 1, new Date(2026, 0, 1, 10, 9, 30))
      const box = new THREE.Box3().setFromObject(made.whole)
      if (made.stays !== null) box.expandByObject(made.stays)
      const size = box.getSize(new THREE.Vector3())
      // The revolver lies along the felt: long, and no higher than a glass is.
      expect(Math.max(size.x, size.z), id).toBeLessThan(id === 'pistol' ? 0.28 : 0.125)
      expect(box.max.y, id).toBeLessThan(0.132)
    }
  })

  it('cover nothing the viewer plays with, at any size of table', () => {
    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 60)
    const { at, aim, fov } = chair()
    camera.fov = fov
    camera.position.set(...at)
    camera.lookAt(...aim)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    const boxOf = (spots: readonly Spot[]) =>
      new THREE.Box2().setFromPoints(
        spots.map((spot) => {
          const p = new THREE.Vector3(...spot).project(camera)
          return new THREE.Vector2(p.x, p.y)
        }),
      )
    const round = ([x, y, z]: Spot, r: number, up: number) =>
      [-r, r].flatMap((dx) => [-r, r].flatMap((dz) => [0, up].map((dy): Spot => [x + dx, y + dy, z + dz]))) // biome-ignore format: corners
    for (const others of [5, 8]) {
      arrange(others)
      const mine = [PLACE.stack, PLACE.bet, PLACE.cards].map(({ x, z }) => fromSeat(HERO, x, 0.76, z)) // biome-ignore format: a row
      for (const id of KEEPSAKES) {
        const home = homeOf(HERO, id)
        if (home === null) throw new Error('nowhere to put it')
        const [r, up] = id === 'pistol' ? [0.12, 0.04] : [0.0625, 0.13]
        const own = boxOf(round(fromSeat(HERO, home.x, home.y, home.z), r, up))
        for (const [i, place] of [...mine, POT, ...BOARD].entries())
          expect(own.intersectsBox(boxOf(round(place, 0.05, 0.06))), `${id} ${others}: ${i}`).toBe(
            false,
          )
      }
    }
  })

  it('tell the true time', () => {
    const [hour, minute, second] = handsAt(new Date(2026, 0, 1, 15, 30, 45, 500))
    expect(hour * 12).toBeCloseTo(3.5125, 3)
    expect(minute * 60).toBeCloseTo(30.75, 3)
    expect(second * 60).toBeCloseTo(45, 6)
  })

  it('turn the glass so that the eye sees the face', () => {
    const [glass, face, eye] = [new THREE.Vector3(-0.37, 0.87, 0.41), new THREE.Vector3(0, 1.23, 0.1), new THREE.Vector3(0.34, 2.12, -0.83)] // biome-ignore format: three places
    const { round, back } = facingBoth(glass, face, eye)
    const out = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(-back, round, 0, 'YXZ'))
    const seen = glass.clone().sub(eye).normalize().reflect(out)
    expect(seen.angleTo(face.clone().sub(glass))).toBeLessThan(1e-6)
  })
})
