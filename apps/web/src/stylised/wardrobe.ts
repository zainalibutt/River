/**
 * What the viewer's own player wears.
 *
 * Two builds, coloured here rather than in the file: every vertex that may change carries a number
 * saying what it is part of, and is multiplied from the colour it was made in to the one chosen, so
 * painted shading survives. Kept in this browser alone; nobody else at the table is told.
 */

import * as THREE from 'three'

export const BUILDS = ['avery', 'quinn'] as const
export type Build = (typeof BUILDS)[number]

interface Cloth {
  name: string
  jacket: string
  lapel: string
}
export const JACKETS: readonly Cloth[] = [
  { name: 'Black', jacket: '#16171d', lapel: '#08080b' },
  { name: 'Midnight', jacket: '#121b33', lapel: '#090b14' },
  { name: 'Burgundy', jacket: '#3f0f1a', lapel: '#0a080b' },
  { name: 'Bottle', jacket: '#10271f', lapel: '#080c0b' },
  { name: 'Plum', jacket: '#2b1431', lapel: '#0c0710' },
  { name: 'Ivory', jacket: '#cfc3ac', lapel: '#c4b79e' },
]
export const HAIRS = ['#16110f', '#3a2a20', '#6b4526', '#a4753d', '#7a2f1c', '#c9c2b8'] as const
export const SKINS = ['#efc3a2', '#dba47f', '#c89070', '#a86d48', '#7d4c32', '#5a3626'] as const

export interface Wardrobe {
  build: Build
  jacket: number
  hair: number
  skin: number
}
export const PLAIN: Wardrobe = { build: 'avery', jacket: 1, hair: 1, skin: 2 }

/** The colours both builds are made in: jacket, lapel, hair, skin, in the order they are numbered. */
const MADE = ['#16171d', '#08080b', '#3a2a20', '#c89070'] as const

const at = <T>(list: readonly T[], i: number): T => list[i] ?? (list[0] as T)

/** What each numbered part is multiplied by, red, green and blue. */
function tints(worn: Wardrobe): readonly (readonly [number, number, number])[] {
  const cloth = at(JACKETS, worn.jacket)
  const chosen = [cloth.jacket, cloth.lapel, at(HAIRS, worn.hair), at(SKINS, worn.skin)]
  return MADE.map((was, i) => {
    const [from, to] = [new THREE.Color(was), new THREE.Color(chosen[i])]
    return [to.r / from.r, to.g / from.g, to.b / from.b]
  })
}

/** Colours a body that has been numbered. The colours it came with are kept, to change from again. */
export function dress(body: THREE.Object3D, worn: Wardrobe): void {
  const by = tints(worn)
  body.traverse((node) => {
    const mesh = node as THREE.Mesh
    const part = mesh.isMesh ? mesh.geometry.getAttribute('uv1') : undefined
    if (part === undefined) return
    const { userData } = mesh
    userData.made ??= mesh.geometry.getAttribute('color')
    const was = userData.made as THREE.BufferAttribute
    const now = new Float32Array(was.count * 3)
    for (let i = 0; i < was.count; i++) {
      const [r, g, b] = by[part.getX(i) - 1] ?? [1, 1, 1]
      now[i * 3] = Math.min(1, was.getX(i) * r)
      now[i * 3 + 1] = Math.min(1, was.getY(i) * g)
      now[i * 3 + 2] = Math.min(1, was.getZ(i) * b)
    }
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(now, 3))
  })
}

const KEY = 'river-wardrobe'
let worn: Wardrobe | null = null
const listeners = new Set<() => void>()

const whole = (value: unknown, below: number, otherwise: number): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < below
    ? value
    : otherwise

/** What was chosen last time, or the plain one if that cannot be read. */
export function wardrobe(): Wardrobe {
  if (worn !== null) return worn
  worn = PLAIN
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Wardrobe> | null
    if (kept !== null && typeof kept === 'object')
      worn = {
        build: BUILDS.includes(kept.build as Build) ? (kept.build as Build) : PLAIN.build,
        jacket: whole(kept.jacket, JACKETS.length, PLAIN.jacket),
        hair: whole(kept.hair, HAIRS.length, PLAIN.hair),
        skin: whole(kept.skin, SKINS.length, PLAIN.skin),
      }
  } catch {
    // No storage, or something else's in it: the plain one does.
  }
  return worn
}

export function wear(next: Wardrobe): void {
  worn = next
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Worn for this visit only.
  }
  for (const listener of listeners) listener()
}
export const onWear = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
