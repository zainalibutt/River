/**
 * What the viewer's own player wears.
 *
 * Two builds, each with everything it can put on in the one file. Every vertex of them carries two
 * numbers: what it is made of, so that a colour can be changed from the one it was painted in with its
 * shading kept, and which piece it belongs to, so that only the pieces worn are drawn. Kept in this
 * browser alone; nobody else at the table is told.
 */

import * as THREE from 'three'

export const BUILDS = ['avery', 'quinn'] as const
export type Build = (typeof BUILDS)[number]

export const CUTS = [
  'side',
  'slick',
  'crop',
  'curls',
  'bob',
  'waves',
  'bun',
  'afro',
  'turban',
  'scarf',
  'none',
] as const
export const OUTFITS = ['dinner', 'silk', 'roll', 'waistcoat', 'mandarin', 'gown'] as const
export const SPECTACLES = ['none', 'round', 'square', 'monocle'] as const
export const BEARDS = ['none', 'moustache', 'goatee', 'full'] as const
export const PINS = ['none', 'flower', 'square'] as const
export const EARRINGS = ['none', 'drops'] as const
/** The outfits with a lapel to put something in. */
export const LAPELLED: readonly string[] = ['dinner', 'silk', 'roll']

interface Cloth {
  name: string
  jacket: string
  lapel: string
}
export const JACKETS: readonly Cloth[] = [
  { name: 'Black barathea', jacket: '#16171d', lapel: '#08080b' },
  { name: 'Midnight', jacket: '#121b33', lapel: '#090b14' },
  { name: 'Burgundy velvet', jacket: '#3f0f1a', lapel: '#0a080b' },
  { name: 'Bottle green', jacket: '#10271f', lapel: '#080c0b' },
  { name: 'Plum', jacket: '#2b1431', lapel: '#0c0710' },
  { name: 'Ivory', jacket: '#cfc3ac', lapel: '#c4b79e' },
  { name: 'Crimson', jacket: '#7a1020', lapel: '#4a0a14' },
  { name: 'Champagne', jacket: '#a5895f', lapel: '#8a7049' },
]
export const ACCENTS = [
  { name: 'Claret', colour: '#8a1f2e' },
  { name: 'Old gold', colour: '#c0913f' },
  { name: 'Emerald', colour: '#12604a' },
  { name: 'Royal blue', colour: '#1f3a7a' },
  { name: 'Ivory', colour: '#f0ebe2' },
  { name: 'Black', colour: '#17171c' },
] as const
export const HAIRS = ['#16110f', '#3a2a20', '#6b4526', '#a4753d', '#7a2f1c', '#c9c2b8'] as const
export const SKINS = ['#efc3a2', '#dba47f', '#c89070', '#a86d48', '#7d4c32', '#5a3626'] as const

/** The parts of a look that are one of a list of things, and the lists. */
const KINDS = {
  build: BUILDS,
  cut: CUTS,
  outfit: OUTFITS,
  eyes: SPECTACLES,
  beard: BEARDS,
  pin: PINS,
  ears: EARRINGS,
} as const
/** The parts that are a colour, and how many there are of each. */
const COLOURS = {
  jacket: JACKETS.length,
  accent: ACCENTS.length,
  hair: HAIRS.length,
  skin: SKINS.length,
} as const
type Kinds = { -readonly [K in keyof typeof KINDS]: (typeof KINDS)[K][number] }
export type Wardrobe = Kinds & Record<keyof typeof COLOURS, number>

/** What each build comes in. */
export const OWN: Record<Build, Wardrobe> = {
  avery: {
    build: 'avery',
    cut: 'side',
    outfit: 'dinner',
    eyes: 'none',
    beard: 'none',
    pin: 'square',
    ears: 'none',
    jacket: 1,
    accent: 4,
    hair: 1,
    skin: 2,
  },
  quinn: {
    build: 'quinn',
    cut: 'bob',
    outfit: 'silk',
    eyes: 'none',
    beard: 'none',
    pin: 'none',
    ears: 'drops',
    jacket: 0,
    accent: 0,
    hair: 1,
    skin: 2,
  },
}
export const PLAIN: Wardrobe = OWN.avery

/** The colours both builds are made in: jacket, lapel, hair, skin, accent, in the order they are numbered. */
const MADE = ['#16171d', '#08080b', '#3a2a20', '#c89070', '#8a1f2e'] as const

const at = <T>(list: readonly T[], i: number): T => list[i] ?? (list[0] as T)

/** What each numbered part is multiplied by, red, green and blue. */
function tints(worn: Wardrobe): readonly (readonly [number, number, number])[] {
  const cloth = at(JACKETS, worn.jacket)
  const chosen = [
    cloth.jacket,
    cloth.lapel,
    at(HAIRS, worn.hair),
    at(SKINS, worn.skin),
    at(ACCENTS, worn.accent).colour,
  ]
  return MADE.map((was, i) => {
    const [from, to] = [new THREE.Color(was), new THREE.Color(chosen[i])]
    return [to.r / from.r, to.g / from.g, to.b / from.b]
  })
}

/** The pieces that are on, by the names the file gives them. On their feet, nobody's legs show in a gown. */
export function pieces(worn: Wardrobe, upright = false): Set<string> {
  const on = new Set([`cut:${worn.cut}`, `outfit:${worn.outfit}`, `eyes:${worn.eyes}`])
  on.add(`beard:${worn.beard}`)
  // A gown has its own arms, bare to the fingertips; everything else has hands in its sleeves.
  if (worn.outfit !== 'gown') on.add('hands')
  if (worn.outfit !== 'gown' || !upright) on.add('legs')
  if (LAPELLED.includes(worn.outfit)) on.add(`pin:${worn.pin}`)
  if (worn.cut !== 'scarf') on.add(`ears:${worn.ears}`)
  return on
}

/**
 * Colours a body that has been numbered, and draws what it has on. What it came with is kept, to change
 * from again. `above` leaves out as much of the clothes as is below that height: see drape.ts.
 */
export function dress(
  body: THREE.Object3D,
  worn: Wardrobe,
  above = Number.NEGATIVE_INFINITY,
): void {
  const by = tints(worn)
  const on = pieces(worn, above > 0)
  let named: Record<string, number> = {}
  body.traverse((node) => {
    if (node.userData.pieces !== undefined) named = node.userData.pieces
  })
  const clothes = named[`outfit:${worn.outfit}`] ?? -1
  const off = new Set(Object.keys(named).flatMap((tag) => (on.has(tag) ? [] : [named[tag] ?? 0])))
  body.traverse((node) => {
    const mesh = node as THREE.Mesh
    const part = mesh.isMesh ? mesh.geometry.getAttribute('uv1') : undefined
    if (part === undefined) return
    const { userData } = mesh
    userData.made ??= mesh.geometry.getAttribute('color')
    userData.all ??= mesh.geometry.index
    const was = userData.made as THREE.BufferAttribute
    const now = new Float32Array(was.count * 3)
    for (let i = 0; i < was.count; i++) {
      const [r, g, b] = by[part.getX(i) - 1] ?? [1, 1, 1]
      now[i * 3] = Math.min(1, was.getX(i) * r)
      now[i * 3 + 1] = Math.min(1, was.getY(i) * g)
      now[i * 3 + 2] = Math.min(1, was.getZ(i) * b)
    }
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(now, 3))
    const all = userData.all as THREE.BufferAttribute | null
    if (all === null) return
    const kept: number[] = []
    const high = mesh.geometry.getAttribute('position')
    for (let i = 0; i < all.count; i += 3) {
      const [a, b, c] = [all.getX(i), all.getX(i + 1), all.getX(i + 2)]
      const piece = part.getY(a)
      if (off.has(piece)) continue
      if (piece === clothes && Math.max(high.getY(a), high.getY(b), high.getY(c)) < above) continue
      kept.push(a, b, c)
    }
    mesh.geometry.setIndex(kept)
  })
}

const KEY = 'river-wardrobe'
let worn: Wardrobe | null = null
const listeners = new Set<() => void>()

/** A look read back from wherever it was kept, with anything it does not say, or says wrong, as it came. */
export function readLook(kept: unknown): Wardrobe {
  if (kept === null || typeof kept !== 'object') return PLAIN
  const said = kept as Record<string, unknown>
  const own = said.build === 'quinn' ? OWN.quinn : OWN.avery
  const kinds = Object.entries(KINDS).map(([kind, list]) => {
    const value = said[kind]
    return [
      kind,
      (list as readonly unknown[]).includes(value) ? value : own[kind as keyof Wardrobe],
    ]
  })
  const colours = Object.entries(COLOURS).map(([kind, below]) => {
    const value = said[kind]
    const good = typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < below
    return [kind, good ? value : own[kind as keyof Wardrobe]]
  })
  return Object.fromEntries([...kinds, ...colours]) as Wardrobe
}

/** What was chosen last time, or the plain one if that cannot be read. */
export function wardrobe(): Wardrobe {
  if (worn !== null) return worn
  worn = PLAIN
  try {
    worn = readLook(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'))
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

/** Somebody else altogether, drawn from the same rail. */
export function anybody(luck: () => number = Math.random): Wardrobe {
  const one = <T>(list: readonly T[]): T => list[Math.floor(luck() * list.length)] as T
  const kinds = Object.entries(KINDS).map(([kind, list]) => [kind, one<unknown>(list)])
  const colours = Object.entries(COLOURS).map(([kind, below]) => [kind, Math.floor(luck() * below)])
  const drawn = Object.fromEntries([...kinds, ...colours]) as Wardrobe
  // Most people wear neither, and a beard is not drawn for Quinn unless it is asked for.
  if (luck() < 0.6) drawn.eyes = 'none'
  if (drawn.build === 'quinn' || luck() < 0.4) drawn.beard = 'none'
  if (drawn.cut === 'none' && luck() < 0.6) drawn.cut = 'crop'
  return drawn
}
