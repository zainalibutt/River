import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { catCues, catPose } from './cat'
import { porter } from './cat-shown'
import { STREET } from './dealing'
import { score } from './sound'
import type { Act } from './stage'

describe('Porter', () => {
  it('keeps the same hours when the hand is replayed, with no interest in a peek', () => {
    const peek = catCues([
      { kind: 'look', at: 5, seat: 8, until: 11 },
      { kind: 'mood', at: 6, seat: 2, gesture: 'peek' },
    ])
    const later = catCues([
      { kind: 'allin', at: 12, seat: 1, amount: 800 },
      { kind: 'mood', at: 15, seat: 1, gesture: 'bust' },
    ])
    const p = catPose(200)
    for (const t of [11.5, 0, 2, 7, 10]) {
      expect(catPose(t, peek, null, undefined, p)).toEqual(catPose(t))
      expect(catPose(t, later)).toEqual(catPose(t))
    }
    expect(catPose(1, catCues([], 5))).not.toEqual(catPose(1, catCues([], 6)))
  })

  it('sits, washes, tucks his feet under, stands and sleeps', () => {
    expect(catPose(1).sit).toBe(1)
    expect(catPose(12).wash).toBe(1)
    expect(catPose(66).loaf).toBe(1)
    expect(catPose(33).stand).toBe(1)
    expect(catPose(56).sleep).toBe(1)
    expect(catPose(600).back).toBe(1)
    expect(catPose(600, catCues([{ kind: 'deal', at: 500 }])).back).toBe(0)
    expect(catPose(3.1).breath).toBeCloseTo(catPose(0).breath, 12)
    let last = 0
    for (let t = 0; t < 300; t += 8) {
      let first = t
      while (first < t + 8 && !catPose(first).flick) first += 0.01
      expect(first).toBeLessThan(t + 8)
      if (t) {
        expect(first - last).toBeGreaterThanOrEqual(5)
        expect(first - last).toBeLessThanOrEqual(11)
      }
      last = first
    }
  })

  it('hears the first chip before turning his head', () => {
    const acts: Act[] = [{ kind: 'bet', at: 3, seat: 8, amount: 50 }]
    const cues = catCues(acts)
    const at = score(acts).find((h) => h.effect === 'made:click')?.at ?? 0
    expect(catPose(at, cues).ear).toBe(0)
    expect(catPose(at + 0.17, cues).ear).toBe(1)
    expect(catPose(at + 0.17, cues).yaw).toBe(catPose(at + 0.17).yaw)
    expect(catPose(at + 0.6, cues).yaw).not.toBe(catPose(at + 0.6).yaw)
  })

  it('leaves his paw in the air until the last card turns, even when the wash would be over', () => {
    const all: Act = { kind: 'allin', seat: 1, at: 12.3, amount: 300 }
    const cues = catCues([
      all,
      { kind: 'board', at: 19, from: 3, count: 1 },
      { kind: 'board', at: 35, from: 4, count: 1 },
    ])
    const until = 35 + STREET.river.turned
    for (let t = all.at; t < until; t += 0.1) {
      const p = catPose(t, cues)
      expect(p.held).toBe(1)
      expect(p.lick).toBe(0)
      expect(p.wash).toBe(1)
    }
    expect(catPose(until + 0.6, cues).held).toBe(0)
    expect(catPose(24, catCues([all, { kind: 'win', at: 21, big: false, seat: 1 }])).held).toBe(0)
    expect(catPose(12, catCues([{ ...all, at: 2 }])).held).toBe(0)
  })

  it('looks away only when somebody has gone broke, and gives the viewer a second and a half', () => {
    const lost: Act = { kind: 'mood', at: 3, seat: 3, gesture: 'lose' }
    expect(catPose(4, catCues([lost])).yaw).toBe(catPose(4).yaw)
    expect(catPose(4, catCues([{ ...lost, gesture: 'bust' }])).yaw).toBeLessThan(0)
    expect(catPose(4, undefined, null, 3).viewer).toBe(1)
    expect(catPose(4.49, undefined, null, 3).viewer).toBeGreaterThan(0)
    expect(catPose(4.5, undefined, null, 3).viewer).toBe(0)
  })

  it('picks up the train four seconds before the passing, even out of a sleep', () => {
    for (const at of [14, 17, 57, 161, 210, 271]) {
      const see = (t: number) => catPose(t, undefined, at)
      expect(see(at - 4.001).window).toBe(0)
      expect(see(at - 3.999).window).toBeGreaterThan(0)
      expect(see(at - 3).visible).toBe(true)
      expect(see(at - 3).stand).toBe(1)
      expect(see(at - 3).lid).toBe(0)
      expect(see(at).yaw).toBeLessThan(see(at - 3).yaw)
      expect(see(at + 13).window).toBe(0)
    }
  })

  it('jumps clear, spends a few seconds out of sight, then jumps up at the other end', () => {
    let was = catPose(0)
    let left = 0
    let crossings = 0
    for (let t = 0; t < 300; t += 0.05) {
      const p = catPose(t)
      if (was.visible && !p.visible) {
        left = t
        expect(was.drop).toBeLessThan(-0.95)
      }
      if (p.bar !== was.bar) {
        crossings++
        expect(p.visible || was.visible).toBe(false)
      }
      if (!was.visible && p.visible) {
        expect(t - left).toBeGreaterThanOrEqual(6)
        expect(t - left).toBeLessThanOrEqual(16)
        expect(p.drop).toBeLessThan(-0.95)
      }
      was = p
    }
    expect(crossings).toBe(2)
  })

  it('comes down to the table, plays with his cork and goes back, and never by way of anybody', () => {
    const at = (t: number) => catPose(t)
    expect(at(12).table).toBe(1)
    expect(at(40).table).toBe(0)
    expect(at(120).table).toBe(1)
    expect(
      Math.max(...Array.from({ length: 80 }, (_, i) => at(21 + i / 10).cork.up)),
    ).toBeGreaterThan(0.98)
    expect(at(29.4).cork).toMatchObject({ x: 0 })
    expect(at(28).viewer).toBe(1)
    let was = at(0)
    for (let t = 0; t < 700; t += 1 / 60) {
      const p = at(t)
      // Only from the end of the sill that his place is at.
      if (p.table > 0 && p.table < 1) expect(p.along).toBeCloseTo(-0.27, 6)
      if (p.table > 0) expect([p.bar, p.loaf, p.sleep, p.turned]).toEqual([false, 0, 0, 0])
      for (const k of ['table', 'hop', 'heading', 'rear'] as const)
        expect(Math.abs(p[k] - was[k])).toBeLessThan(0.25)
      was = p
    }
  })

  it('stays at the table with a paw up for as long as the all-in lasts', () => {
    const cues = catCues([
      { kind: 'allin', at: 12, seat: 1, amount: 300 },
      { kind: 'win', at: 50, big: false, seat: 1 },
    ])
    for (let t = 13; t < 50; t += 0.5) expect(catPose(t, cues)).toMatchObject({ table: 1, held: 1 })
    expect(catPose(56, cues).table).toBe(0)
  })

  it('bats at the snow, stretches, and pushes a glass off the sill in three taps', () => {
    expect(catPose(47).turned).toBe(1)
    expect(Math.max(...Array.from({ length: 80 }, (_, i) => catPose(44 + i / 10).bat[0]))).toBe(1)
    expect(catPose(70).stretch).toBe(1)
    let was = 0
    for (let t = 90; t < 99; t += 0.05) {
      const { pushed } = catPose(t)
      expect(pushed).toBeGreaterThanOrEqual(was)
      was = pushed
    }
    expect(was).toBe(1)
    expect(catPose(97.5).viewer).toBe(1)
    expect(catPose(98.9).fell).toBeGreaterThan(0)
    expect(catPose(191).fell).toBeLessThan(0)
    // An all-in at the second tap leaves the glass where it is.
    const cues = catCues([
      { kind: 'allin', at: 95, seat: 1, amount: 300 },
      { kind: 'win', at: 110, big: false, seat: 1 },
    ])
    expect(catPose(120, cues).fell).toBeLessThan(0)
    expect(catPose(96, cues).poke).toBe(0)
  })

  it('never jumps from one thing to another, whatever comes along', () => {
    for (const at of [44.3, 48, 69, 93.5, 97.9]) {
      const cues = catCues([
        { kind: 'allin', at, seat: 1, amount: 300 },
        { kind: 'win', at: at + 9, big: false, seat: 1 },
      ])
      let was = catPose(40, cues)
      for (let t = 40; t < 110; t += 1 / 60) {
        const p = catPose(t, cues)
        for (const k of ['stand', 'turned', 'rear', 'stretch', 'poke', 'pushed', 'viewer'] as const)
          expect(Math.abs(p[k] - was[k])).toBeLessThan(0.25)
        was = p
      }
    }
  })

  it('shares the coat and leaves room for the walnut shelf', () => {
    const { mesh } = porter()
    expect(mesh.geometry).toBe(porter().mesh.geometry)
    expect(mesh.geometry.getAttribute('position').count / 3 + 12).toBeLessThanOrEqual(2500)
    expect(mesh.geometry.groups).toHaveLength(0)
    expect(Array.isArray(mesh.material)).toBe(false)
  })

  it('keeps each paw on its mark for two thirds of a step, from the first beat to the last', () => {
    const { mesh, draw, paws } = porter()
    const step = 0.17 / 0.3
    const point = new THREE.Vector3()
    const marks = paws.map(() => new THREE.Vector3())
    const down = [0, 0, 0, 0]
    const planted = [false, false, false, false]
    const beats: number[] = []
    for (let n = -24; n <= 4 * 240 + 24; n++) {
      const p = catPose(3 + (n * step) / 240)
      draw(p)
      mesh.updateMatrixWorld(true)
      if (n >= 0 && n <= 960) expect(mesh.position.x).toBeCloseTo(0.41 - (0.17 * n) / 240, 10)
      for (const [i, paw] of paws.entries()) {
        point.setFromMatrixPosition(paw.matrixWorld)
        const foot = p.feet[i]
        const mark = marks[i]
        if (!foot || !mark) throw new Error('missing paw')
        if (foot.up < 1e-9) {
          if (n >= 240 && n < 480) down[i] = (down[i] ?? 0) + 1
          if (planted[i]) expect(point.distanceTo(mark)).toBeLessThan(1e-8)
          mark.copy(point)
          planted[i] = true
        } else if (planted[i]) {
          beats.push(i)
          planted[i] = false
        }
      }
    }
    expect(beats).toEqual(Array.from({ length: 16 }, (_, i) => i % 4))
    for (const duration of down) expect(Math.abs(duration - 160)).toBeLessThanOrEqual(1)
  })
})
