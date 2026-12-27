import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { BufferGeometry, Mesh } from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { TRAIN_FILES } from '@/lib/night-train'
import { HEAD, SILL } from './carriage'

const onDisk = (file: string) => fileURLToPath(new URL(`../../public${file}`, import.meta.url))
const parts = new Map<string, BufferGeometry>()

describe('the train from outside', () => {
  beforeAll(async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    for (const file of Object.values(TRAIN_FILES)) {
      const { buffer, byteOffset, byteLength } = readFileSync(onDisk(file))
      const { scene } = await loader.parseAsync(
        buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer,
        '',
      )
      scene.traverse((node) => {
        if ((node as Mesh).isMesh) parts.set(node.name, (node as Mesh).geometry)
      })
    }
  })

  it('has every part, with its colour, shade and finish', () => {
    for (const name of ['engine', 'wheel', 'rod', 'coach', 'ours']) {
      const part = parts.get(name)
      expect(part, name).toBeDefined()
      for (const attribute of ['position', 'normal', 'color', 'uv'])
        expect(part?.getAttribute(attribute)?.count, `${name} ${attribute}`).toBeGreaterThan(1000)
      expect(part?.getAttribute('color').itemSize, name).toBe(4)
    }
  })

  it('is small enough to be sent ahead', () => {
    const size = Object.values(TRAIN_FILES).reduce((sum, f) => sum + statSync(onDisk(f)).size, 0)
    expect(size).toBeLessThan(14e6)
    const drawn = (name: string) => (parts.get(name)?.index?.count ?? 0) / 3
    expect(drawn('engine')).toBeLessThan(900_000)
    expect(drawn('coach')).toBeLessThan(240_000)
  })

  it('leaves the windows of our own coach open, to see and to come in by', () => {
    const at = parts.get('ours')?.getAttribute('position')
    if (at === undefined) throw new Error('no coach')
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
      const near = Math.abs(((x + 1.025 + 20.5) % 2.05) - 1.025)
      if (Math.abs(x) > 2.8 || near > 0.76 || z < 1.5) continue
      expect(y > SILL + 0.06 && y < HEAD - 0.06, `${x} ${y} ${z}`).toBe(false)
    }
  })

  it('stands on the rails, wheels and all', () => {
    for (const name of ['engine', 'coach', 'ours']) {
      const part = parts.get(name)
      part?.computeBoundingBox()
      expect(part?.boundingBox?.min.y, name).toBeCloseTo(-1.4, 1)
    }
  })
})
