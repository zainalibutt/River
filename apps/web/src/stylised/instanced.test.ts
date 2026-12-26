import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { coloured } from './instanced'

describe('the colours of what is drawn many times over', () => {
  it('are there from the start, one each, and white', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), undefined, 5)
    // Fewer may be drawn at first than there is room for.
    mesh.count = 2
    coloured(mesh)
    expect(mesh.instanceColor?.count).toBe(5)
    expect([...(mesh.instanceColor?.array ?? [])]).toEqual(new Array(15).fill(1))
  })

  it('are left alone once there are any', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), undefined, 2)
    mesh.setColorAt(1, new THREE.Color(0, 0.5, 0))
    const was = mesh.instanceColor
    coloured(mesh)
    expect(mesh.instanceColor).toBe(was)
    expect(was?.getY(1)).toBe(0.5)
  })
})
