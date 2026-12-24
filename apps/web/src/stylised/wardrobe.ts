/**
 * What the viewer's own player wears.
 *
 * Two builds, each with everything it can put on in the one file. Every vertex of them carries two
 * numbers: what it is made of, so that a colour can be changed from the one it was painted in with its
 * shading kept, and which piece it belongs to, so that only the pieces worn are drawn. Kept in this
 * browser alone; nobody else at the table is told.
 */

import * as THREE from 'three'
import { bolt, cuff, silk, takeOff } from './fitting-cloth'
import { hatHides, trim } from './fitting-extras'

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
/** The cuts everybody has. */
export const FREE_OUTFITS = ['dinner', 'silk', 'roll', 'waistcoat', 'mandarin', 'gown'] as const
/** The cuts that are bought, cheapest first, and the evening dress. See art/stylised/tailor.py. */
export const BOUGHT_OUTFITS = [
  'luggage',
  'commuter',
  'dining',
  'chairman',
  'lastword',
  'nocturne',
] as const
export const OUTFITS = [...FREE_OUTFITS, ...BOUGHT_OUTFITS] as const
export const SPECTACLES = ['none', 'round', 'square', 'monocle'] as const
export const BEARDS = ['none', 'moustache', 'goatee', 'full'] as const
export const PINS = ['none', 'flower', 'square'] as const
export const EARRINGS = ['none', 'drops'] as const
/** What is made here and not in the file: see fitting-extras.ts and fitting-cloth.ts. */
export const HATS = ['none', 'homburg', 'topper', 'bowler', 'pillbox'] as const
export const GLASSES = [...SPECTACLES, 'halfmoon', 'tinted'] as const
export const LAPELS = ['none', 'flower', 'star', 'feather', 'pearl'] as const
export const POCKETS = ['none', 'square', 'points', 'puff'] as const
export const EARS = [...EARRINGS, 'studs', 'hoops', 'pearls', 'strands'] as const
export const GLOVES = ['none', 'white', 'black', 'silk'] as const
export const WEAVES = [
  'plain',
  'pinstripe',
  'windowpane',
  'houndstooth',
  'velvet',
  'brocade',
] as const
/** On the left wrist, on the right little finger, and round the neck: see wristwear.ts. */
export const WRISTS = ['plain', 'stationmaster', 'moonphase'] as const
export const RINGS = ['none', 'signet'] as const
export const NECKS = ['none', 'silk'] as const
/** How a headscarf is worn, and what is printed on the silk of it or of a turban. */
export const WRAPS = ['close', 'cowl', 'tail'] as const
export const PRINTS = ['plain', 'edged', 'spots', 'leaves'] as const
/** What is wound round a head and leaves no room for a hat. */
export const WOUND: readonly string[] = ['turban', 'scarf']
/** The outfits with a lapel to put something in. */
export const LAPELLED: readonly string[] = [
  'dinner',
  'silk',
  'roll',
  'luggage',
  'commuter',
  'dining',
  'chairman',
  'lastword',
]
/** Those that leave the arms bare to the fingertips, and hang to the floor. */
export const GOWNS: readonly string[] = ['gown', 'nocturne']
/** What each bought cut is worn as until its own layer is in the file. */
const INSTEAD: Partial<Record<Wardrobe['outfit'], Wardrobe['outfit']>> = {
  luggage: 'dinner',
  commuter: 'dinner',
  dining: 'silk',
  chairman: 'dinner',
  lastword: 'dinner',
  nocturne: 'gown',
}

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
  { name: 'Slate', jacket: '#343a45', lapel: '#15171c' },
  { name: 'Petrol', jacket: '#0e333b', lapel: '#07161a' },
  { name: 'Tobacco', jacket: '#4d3019', lapel: '#24150b' },
  { name: 'Dove', jacket: '#8b8783', lapel: '#6c6865' },
  // The house cloths of the cuts that are bought: see HOUSE_CLOTH.
  { name: 'Tired brown', jacket: '#574734', lapel: '#4a3c2c' },
  { name: 'Second-class slate', jacket: '#3b4454', lapel: '#2a313d' },
  { name: 'Oxblood', jacket: '#4a0f1c', lapel: '#0c0b0e' },
  { name: 'Company navy', jacket: '#17233f', lapel: '#0b0d16' },
  { name: 'Candle ivory', jacket: '#d8ccb4', lapel: '#0c0b0e' },
  { name: 'Dark water', jacket: '#0e2a2c', lapel: '#071416' },
]
/** How many of them are in everybody's trunk. */
export const FREE_JACKETS = 12
export const ACCENTS = [
  { name: 'Claret', colour: '#8a1f2e' },
  { name: 'Old gold', colour: '#c0913f' },
  { name: 'Emerald', colour: '#12604a' },
  { name: 'Royal blue', colour: '#1f3a7a' },
  { name: 'Ivory', colour: '#f0ebe2' },
  { name: 'Black', colour: '#17171c' },
  { name: 'Rose', colour: '#c27683' },
  { name: 'Saffron', colour: '#cf7f1c' },
  { name: 'Teal', colour: '#1c6770' },
  { name: 'Lilac', colour: '#8673a8' },
  { name: 'Pearl grey', colour: '#a5a3a2' },
  { name: 'Sand', colour: '#c9a680' },
] as const
// New ones go on the end of each list: a look is kept by its place in it.
export const HAIRS = ['#16110f', '#3a2a20', '#6b4526', '#a4753d', '#7a2f1c', '#c9c2b8', '#c99b58', '#a34526', '#77706a', '#e9e4da'] as const // biome-ignore format: one row
export const SKINS = ['#efc3a2', '#dba47f', '#c89070', '#a86d48', '#7d4c32', '#5a3626', '#f5d2b8', '#e5b490', '#92593a', '#432a1e'] as const // biome-ignore format: one row

/** The parts of a look that are one of a list of things, and the lists. */
const KINDS = {
  build: BUILDS,
  cut: CUTS,
  outfit: OUTFITS,
  eyes: GLASSES,
  beard: BEARDS,
  pin: LAPELS,
  pocket: POCKETS,
  ears: EARS,
  hat: HATS,
  gloves: GLOVES,
  weave: WEAVES,
  wrap: WRAPS,
  print: PRINTS,
  wrist: WRISTS,
  ring: RINGS,
  neck: NECKS,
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

/** The cloth a bought cut comes in. It can be worn in any other. */
export const HOUSE_CLOTH: Readonly<
  Record<(typeof BOUGHT_OUTFITS)[number], Pick<Wardrobe, 'jacket' | 'weave'>>
> = {
  luggage: { jacket: 12, weave: 'plain' },
  commuter: { jacket: 13, weave: 'plain' },
  dining: { jacket: 14, weave: 'velvet' },
  chairman: { jacket: 15, weave: 'pinstripe' },
  lastword: { jacket: 16, weave: 'plain' },
  nocturne: { jacket: 17, weave: 'plain' },
}

/** What each build comes in. */
export const OWN: Record<Build, Wardrobe> = {
  avery: {
    build: 'avery',
    cut: 'side',
    outfit: 'dinner',
    eyes: 'none',
    beard: 'none',
    pin: 'none',
    pocket: 'square',
    ears: 'none',
    hat: 'none',
    gloves: 'none',
    weave: 'plain',
    wrap: 'close',
    print: 'plain',
    wrist: 'plain',
    ring: 'none',
    neck: 'none',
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
    pocket: 'none',
    ears: 'drops',
    hat: 'none',
    gloves: 'none',
    weave: 'plain',
    wrap: 'close',
    print: 'plain',
    wrist: 'plain',
    ring: 'none',
    neck: 'none',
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

/** What is actually on, where one thing leaves no room for another: nobody wears a hat on a turban. */
export const shown = (worn: Wardrobe) => ({
  hat: WOUND.includes(worn.cut) ? ('none' as const) : worn.hat,
  ears: worn.cut === 'scarf' ? ('none' as const) : worn.ears,
  // A scarf has its pin whatever is under it, and covers a lapel.
  pin: LAPELLED.includes(worn.outfit) || worn.cut === 'scarf' ? worn.pin : ('none' as const),
  pocket: LAPELLED.includes(worn.outfit) ? worn.pocket : ('none' as const),
})

/** The cuts with trousers of their own. */
const CUT_LEGS: readonly string[] = ['luggage', 'commuter', 'dining', 'chairman', 'lastword']

/** The pieces that are on, by the names the file gives them. On their feet, nobody's legs show in a gown. */
export function pieces(worn: Wardrobe, upright = false): Set<string> {
  const { ears, pin, pocket } = shown(worn)
  const on = new Set([`cut:${worn.cut}`, `outfit:${worn.outfit}`])
  // Dark glasses are the round frames with something in them.
  on.add(`eyes:${worn.eyes === 'tinted' ? 'round' : worn.eyes}`)
  on.add(`beard:${worn.beard}`)
  // A gown has its own arms, bare to the fingertips; everything else has hands in its sleeves.
  const gown = GOWNS.includes(worn.outfit)
  if (!gown) on.add('hands')
  if (!gown || !upright) on.add(CUT_LEGS.includes(worn.outfit) ? `legs:${worn.outfit}` : 'legs')
  if (worn.wrist === 'plain') on.add('wrist:plain')
  if (pocket !== 'none') on.add(`pin:${pocket}`)
  if (worn.cut !== 'scarf') on.add(`pin:${pin}`)
  on.add(`ears:${ears}`)
  return on
}

const GLOVED: Record<Exclude<Wardrobe['gloves'], 'none'>, (worn: Wardrobe) => string> = {
  white: () => '#e9e4da',
  black: () => '#1a181b',
  silk: (worn) => at(ACCENTS, worn.accent).colour,
}
/** Kid leather, on the scale the cast's own finish is on. */
const KID = 0.46
/** The upper arm in the pose a body is made in, either side of the middle, and how much of it a glove leaves bare
 * with a gown, which has no sleeve for one to go under. */
const [SHOULDER, ELBOW, BARE] = [[0.17, 1.005, -0.012], [0.258, 0.844, 0.193], 0.755] as const // biome-ignore format: one arm
/** How far down the upper arm a place is, 0 to 1 and on past the elbow. */
function downArm(x: number, y: number, z: number): number {
  const [a, b, c] = [ELBOW[0] - SHOULDER[0], ELBOW[1] - SHOULDER[1], ELBOW[2] - SHOULDER[2]]
  const along = (Math.abs(x) - SHOULDER[0]) * a + (y - SHOULDER[1]) * b + (z - SHOULDER[2]) * c
  return along / (a * a + b * b + c * c)
}

/** The look with a cut this body really has: one that is not in the file yet is worn as a free one. */
export function inFile(body: THREE.Object3D, worn: Wardrobe): Wardrobe {
  let there = true
  body.traverse((node) => {
    const { pieces: named } = node.userData
    if (named !== undefined) there = named[`outfit:${worn.outfit}`] !== undefined
  })
  const instead = INSTEAD[worn.outfit]
  return there || instead === undefined ? worn : { ...worn, outfit: instead }
}

/**
 * Colours a body that has been numbered, and draws what it has on. What it came with is kept, to change
 * from again. `above` leaves out as much of the clothes as is below that height: see drape.ts. A cloth
 * with a pattern, and a silk that is wound round a head, are cut out and drawn as things of their own.
 */
export function dress(
  body: THREE.Object3D,
  asked: Wardrobe,
  above = Number.NEGATIVE_INFINITY,
): void {
  takeOff(body)
  const worn = inFile(body, asked)
  const by = tints(worn)
  const on = pieces(worn, above > 0)
  let named: Record<string, number> = {}
  const numbered: THREE.SkinnedMesh[] = []
  body.traverse((node) => {
    if (node.userData.pieces !== undefined) named = node.userData.pieces
    const mesh = node as THREE.SkinnedMesh
    if (mesh.isMesh && mesh.geometry.getAttribute('uv1') !== undefined) numbered.push(mesh)
  })
  const number = (tag: string) => named[tag] ?? -1
  const clothes = number(`outfit:${worn.outfit}`)
  const hair = number(`cut:${worn.cut}`)
  const bare = GOWNS.includes(worn.outfit)
  const hands = bare ? clothes : number('hands')
  const off = new Set(Object.keys(named).flatMap((tag) => (on.has(tag) ? [] : [named[tag] ?? 0])))
  const glove = worn.gloves === 'none' ? null : new THREE.Color(GLOVED[worn.gloves](worn))
  const hidden = hatHides(shown(worn).hat)
  const woven = worn.weave !== 'plain'
  const wound = WOUND.includes(worn.cut)
  // A suiting is cut for the trousers as well; velvet and brocade are worn with black ones.
  const suit = woven && worn.weave !== 'velvet' && worn.weave !== 'brocade'
  const cutLegs = CUT_LEGS.includes(worn.outfit) ? number(`legs:${worn.outfit}`) : -1
  const legs = suit && !bare && cutLegs < 0 ? number('legs') : -1
  for (const mesh of numbered) {
    const part = mesh.geometry.getAttribute('uv1')
    const high = mesh.geometry.getAttribute('position')
    const { userData } = mesh
    userData.made ??= mesh.geometry.getAttribute('color')
    userData.all ??= mesh.geometry.index
    userData.finish ??= mesh.geometry.getAttribute('finish')
    const was = userData.made as THREE.BufferAttribute
    const now = new Float32Array(was.count * 3)
    for (let i = 0; i < was.count; i++) {
      const [r, g, b] = by[part.getX(i) - 1] ?? [1, 1, 1]
      now[i * 3] = Math.min(1, was.getX(i) * r)
      now[i * 3 + 1] = Math.min(1, was.getY(i) * g)
      now[i * 3 + 2] = Math.min(1, was.getZ(i) * b)
    }
    const finish = userData.finish as THREE.BufferAttribute | undefined
    const gloved = new Uint8Array(was.count)
    if (finish !== undefined) {
      const kid = glove === null ? null : new Float32Array(was.count * 2)
      for (let i = 0; kid !== null && glove !== null && i < was.count; i++) {
        kid.set([finish.getX(i), finish.getY(i)], i * 2)
        if (part.getX(i) !== 4 || part.getY(i) !== hands) continue
        const [x, y, z] = [high.getX(i), high.getY(i), high.getZ(i)]
        // The chest is not an arm, however far down it goes.
        if (Math.abs(x) < 0.155 && z < 0.2) continue
        if (downArm(x, y, z) < BARE) continue
        gloved[i] = 1
        now.set([glove.r, glove.g, glove.b], i * 3)
        kid[i * 2] = KID
      }
      mesh.geometry.setAttribute(
        'finish',
        kid === null ? finish : new THREE.BufferAttribute(kid, 2),
      )
    }
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(now, 3))
    const all = userData.all as THREE.BufferAttribute | null
    if (all === null) continue
    const kept: number[] = []
    const cloth: number[] = []
    const winding: number[] = []
    const ends: number[] = []
    const under = (i: number) => hidden?.(high.getX(i), high.getY(i), high.getZ(i)) === true
    for (let i = 0; i < all.count; i += 3) {
      const [a, b, c] = [all.getX(i), all.getX(i + 1), all.getX(i + 2)]
      const piece = part.getY(a)
      if (off.has(piece)) continue
      if (piece === clothes && Math.max(high.getY(a), high.getY(b), high.getY(c)) < above) continue
      if (piece === hair && hidden !== null && (under(a) || under(b) || under(c))) continue
      // A suit that was cut as one says of its own trousers which of them are of its cloth.
      const own = part.getX(a) === 1 && (piece === clothes || (suit && piece === cutLegs))
      if (woven && (own || piece === legs)) cloth.push(a, b, c)
      else if (wound && piece === hair) winding.push(a, b, c)
      else if (gloved[a] !== gloved[b] || gloved[b] !== gloved[c]) ends.push(a, b, c)
      else kept.push(a, b, c)
    }
    mesh.geometry.setIndex(kept)
    // For whoever has to know how big round they are, with everything on.
    userData.worn = [...kept, ...cloth, ...winding, ...ends]
    if (cloth.length > 0) bolt(mesh, cloth, worn.weave, at(JACKETS, worn.jacket).jacket)
    if (ends.length > 0 && glove !== null) cuff(mesh, ends, glove, KID)
    if (winding.length > 0)
      silk(mesh, winding, worn.print, at(ACCENTS, worn.accent).colour, worn.cut === 'scarf')
  }
  trim(body, worn, {
    ...shown(worn),
    cloth: at(JACKETS, worn.jacket).jacket,
    silk: at(ACCENTS, worn.accent).colour,
    named,
  })
}

const KEY = 'river-wardrobe'
let worn: Wardrobe | null = null
const listeners = new Set<() => void>()

/** A look read back from wherever it was kept, with anything it does not say, or says wrong, as it came. */
export function readLook(kept: unknown): Wardrobe {
  if (kept === null || typeof kept !== 'object') return PLAIN
  const said = { ...(kept as Record<string, unknown>) }
  // A square used to be one of the things a lapel could have, and now has a pocket of its own.
  if (typeof said.pin === 'string' && said.pocket === undefined) {
    said.pocket = said.pin === 'square' ? 'square' : 'none'
    if (said.pin === 'square') said.pin = 'none'
  }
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
  // Nobody is given for nothing what has to be bought.
  drawn.outfit = one(FREE_OUTFITS)
  drawn.jacket = Math.floor(luck() * FREE_JACKETS)
  drawn.wrist = 'plain'
  drawn.ring = 'none'
  drawn.neck = 'none'
  // Most people wear neither, and a beard is not drawn for Quinn unless it is asked for.
  if (luck() < 0.6) drawn.eyes = 'none'
  if (drawn.build === 'quinn' || luck() < 0.4) drawn.beard = 'none'
  if (drawn.cut === 'none' && luck() < 0.6) drawn.cut = 'crop'
  if (luck() < 0.7) drawn.hat = 'none'
  if (luck() < 0.7) drawn.gloves = 'none'
  if (luck() < 0.45) drawn.weave = 'plain'
  return drawn
}
