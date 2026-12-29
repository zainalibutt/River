'use client'

/**
 * The far corner of the carriage: a small table with a green lamp on it, somebody at patience and
 * somebody with a book. Once in each game the patience is cheated at, and she who is reading raps the
 * table without looking up. Like the two at the bar, they have nothing to do with the hand being played.
 */

import { useFrame } from '@react-three/fiber'
import {
  type RefObject,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import * as THREE from 'three'
import { Character, type Clock, type Grip } from './character'
import { coloured } from './instanced'
import { type Beat, type Channel, chance, type Keys, type Look, type Manner } from './motion'
import { inTheirLight, painter } from './painted'
import { OWN } from './wardrobe'

/** The middle of their table, and how high it is. */
export const CORNER = { x: -2.31, z: -1.2, top: 0.795, r: 0.215 }
const AWAY = 0.42
export const PLAYS = { x: CORNER.x, z: CORNER.z - AWAY, facing: 0 }
/** Beside it and turned from it, toward the room. */
export const READS = { x: -2.82, z: -1.32, facing: 0.22 }

/** One game, in seconds: a card at a time, the cheat, and the cards gathered in. */
export const GAME = 46
const EVERY = 4.3
const LAID = 6
/** When he looks round, has the card up, is caught, and puts it back; and when it is all gathered in. */
export const CHEAT = { looks: 26.6, takes: 29.4, raps: 31.8, back: 37, gathers: 42.4 } as const
/** Seconds into laying a card: when it leaves the pack, and when it is down. */
const [TAKEN, DOWN] = [0.62, 1.5]

const COLUMNS = 6
const PACK = { x: -0.115, z: -0.05 }
const spotOf = (column: number, row: number) => ({ x: -0.062 + column * 0.037, z: -0.075 + row * 0.021 }) // biome-ignore format: a place
/** Which column each card of a game goes on. */
const columnOf = (game: number, n: number) => Math.floor(chance(400 + game, n) * COLUMNS)
const CHEATED = { from: 2, to: 4 }

const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x))
  return k * k * (3 - 2 * k)
}

/** Laying the next one, out to its column. */
const lay = (column: number): Keys => {
  const x = 0.07 + column * 0.033
  return [
    [0, {}],
    [0.4, { rx: 0.03, ry: 0.012, rz: 0.03, rg: 0.35, hp: 6 }],
    [TAKEN, { rx: 0.03, ry: -0.004, rz: 0.03, rg: 0.9, hp: 7 }],
    [0.95, { rx: x * 0.7, ry: 0.05, rz: 0.03, rg: 0.9, rp: -8, hp: 9 }],
    [DOWN, { rx: x, ry: 0, rz: 0.05, rg: 0.8, hp: 10 }],
    [1.8, { rx: x, ry: 0.03, rz: 0.04, rg: 0.1, hp: 8 }],
    [2.5, {}],
  ]
}
const [taking, giving] = [0.07 + CHEATED.from * 0.033, 0.07 + CHEATED.to * 0.033]
const caught = CHEAT.raps - CHEAT.takes
const put = CHEAT.back - CHEAT.takes
/** Up with one that should have stayed where it was; and at the rap both hands go up, the card in one of them. */
const cheat: Keys = [
  [0, {}],
  [0.5, { rx: taking, ry: 0.01, rz: 0.04, rg: 0.4, lean: 5 }],
  [0.9, { rx: taking, ry: -0.004, rz: 0.04, rg: 0.9, lean: 7, tight: 0.4 }],
  [1.7, { rx: giving, ry: 0.06, rz: 0.04, rg: 0.9, lean: 7, tight: 0.5 }],
  [caught + 0.12, { rx: giving, ry: 0.05, rz: 0.04, rg: 0.9, lean: 7, tight: 0.5 }],
  [caught + 0.4, { rx: 0.17, ry: 0.23, rz: 0.03, rp: -46, rg: 0.9, lx: 0.15, ly: 0.25, lz: 0.06, lp: -46, lc: 0.05, lean: -5, shrug: 9, browUpL: 1, browUpR: 1, open: 0.25 }],
  [put - 2, { rx: 0.16, ry: 0.21, rz: 0.03, rp: -46, rg: 0.9, lx: 0.14, ly: 0.23, lz: 0.06, lp: -46, lc: 0.05, lean: -5, shrug: 7, browUpL: 0.8, browUpR: 0.8, hr: 6 }],
  [put - 1.1, { rx: 0.03, ry: 0.13, rz: 0.05, rg: 0.9, lean: 0, shrug: -3, frown: 0.5 }],
  [put, { rx: taking, ry: 0, rz: 0.04, rg: 0.8, lean: 4, shrug: -4, frown: 0.6, hp: 8 }],
  [put + 0.4, { rx: taking, ry: 0.03, rz: 0.03, rg: 0.1, shrug: -4, frown: 0.5 }],
  [put + 1.5, {}],
] // biome-ignore format: one key a line reads as a timeline
const gather: Keys = [
  [0, {}],
  [0.6, { rx: 0.16, ry: 0.01, rz: 0.1, rw: 30, rc: 0.1, lean: 5, hp: 8 }],
  [1.7, { rx: 0.02, ry: 0.005, rz: 0.04, rw: 20, rc: 0.2, lean: 2, hp: 5 }],
  [2.6, {}],
]
/** Two raps with the hand nearer to him, and a finger shaken at him. The book does not move, and nor do her eyes. */
const rap: Keys = [
  [0, {}],
  [0.3, { lx: 0.2, ly: 0.03, lz: 0, lc: 0.8, lg: 0 }],
  [0.42, { lx: 0.23, ly: -0.075, lz: 0.01, lc: 0.85, lg: 0 }],
  [0.58, { lx: 0.23, ly: 0, lz: 0.01, lc: 0.85, lg: 0 }],
  [0.7, { lx: 0.23, ly: -0.075, lz: 0.01, lc: 0.85, lg: 0 }],
  [1.2, { lx: 0.08, ly: 0.2, lz: 0.05, lc: 0.85, lp: -60, lg: 0 }],
  ...[0, 1, 2, 3, 4].map((n): [number, Partial<Record<Channel, number>>] => [
    1.5 + n * 0.26,
    { lx: n % 2 ? 0.04 : 0.12, ly: 0.2, lz: 0.05, lc: 0.85, lp: -60, lw: n % 2 ? 18 : -18 },
  ]),
  [3.4, {}],
]
const turnPage: Keys = [
  [0, {}],
  [0.45, { rx: 0.03, ry: 0.05, rz: 0.03, rg: 0.8 }],
  [0.95, { rx: 0.13, ry: 0.075, rz: 0.02, rg: 0.8, hy: 4 }],
  [1.3, { rx: 0.14, ry: 0.05, rz: 0.03, rg: 0.2, hy: 5 }],
  [2, {}],
]

/**
 * Every other time the cards stay in their pack. The book goes down, he tells her about the one that got
 * away, and they drink to it.
 */
export const EVENING = { lowers: 1.6, tells: 2.8, laughs: 15.2, toast: 23, lifts: 41 } as const
/** Into the toast: when each glass is taken, when they meet, and when each is let go of. */
export const TOAST = { taken: 1.05, meets: 3.2, drinks: 5.2, down: 8 } as const
/** She takes hers before he does and puts it back after, so that they never reach across each other. */
export const HERS_IS = { taken: -0.4, down: 9.7 } as const
const isEvening = (game: number) => Math.abs(game % 2) === 1

const SMILES = { smileL: 0.6, smileR: 0.6 }
/** Both hands held apart, a little further each time he remembers it, and the last time past belief. */
const tells: Keys = [
  [0, {}],
  [0.8, { rx: 0.19, ry: 0.17, rz: 0.03, rp: -30, rr: 60, lx: 0.02, ly: 0.17, lz: 0.03, lp: -30, lr: -60, lean: 3, part: 0.3 }],
  [2.2, { rx: 0.18, ry: 0.18, rz: 0.03, rp: -30, rr: 60, lx: 0.03, ly: 0.18, lz: 0.03, lp: -30, lr: -60, lean: 3, open: 0.2, part: 0.4 }],
  [3, { rx: 0.13, ry: 0.21, rz: 0.03, rp: -34, rr: 60, lx: 0.1, ly: 0.21, lz: 0.03, lp: -34, lr: -60, lean: 0, browUpL: 0.5, browUpR: 0.5 }],
  [4.6, { rx: 0.13, ry: 0.22, rz: 0.03, rp: -34, rr: 60, lx: 0.1, ly: 0.22, lz: 0.03, lp: -34, lr: -60, open: 0.25, part: 0.5, browUpL: 0.5, browUpR: 0.5 }],
  [5.5, { rx: 0.06, ry: 0.25, rz: 0.02, rp: -40, rr: 60, lx: 0.19, ly: 0.25, lz: 0.02, lp: -40, lr: -60, lean: -5, shrug: 5, browUpL: 1, browUpR: 1, open: 0.35 }],
  [7.6, { rx: 0.06, ry: 0.25, rz: 0.02, rp: -40, rr: 60, lx: 0.19, ly: 0.25, lz: 0.02, lp: -40, lr: -60, lean: -5, shrug: 6, browUpL: 1, browUpR: 1, part: 0.4 }],
  [8.8, { rx: 0.17, ry: 0.13, rz: -0.03, lx: -0.06, ly: 0.02, lz: 0, lean: 2, hp: 6, tight: 0.6 }],
  [10.2, { rx: 0.17, ry: 0.13, rz: -0.03, lx: -0.06, ly: 0.02, lz: 0, lean: 2, hp: 7, hr: 6, tight: 0.7 }],
  [11.6, {}],
] // biome-ignore format: one key a line reads as a timeline
/** His hand kept to himself while she reaches across. */
const kept = { rx: 0.09, ry: 0.14, rz: -0.15, rg: 0.2 }
/** How long before the toast he takes his hand off the table. */
const ROOM = 2
/** Taking the glass, up to hers, a mouthful, and back where it was. */
const toasts: Keys = [
  [0, {}],
  [0.8, { ...kept }],
  [ROOM + 0.2, { ...kept, hp: 3 }],
  [ROOM + 0.75, { rx: 0.155, ry: 0.06, rz: 0.135, rg: 0.35, lean: 4, hp: 8 }],
  [ROOM + TOAST.taken, { rx: 0.155, ry: 0.025, rz: 0.135, rg: 0.85, lean: 4, hp: 8 }],
  [ROOM + 2.1, { rx: 0.12, ry: 0.2, rz: 0.1, rg: 0.85, lean: 1, ...SMILES }],
  [ROOM + TOAST.meets, { rx: 0.075, ry: 0.27, rz: 0.12, rg: 0.85, lean: 2, ...SMILES }],
  [ROOM + 3.8, { rx: 0.08, ry: 0.26, rz: 0.1, rg: 0.85, lean: 1, ...SMILES }],
  [ROOM + TOAST.drinks, { rx: 0.08, ry: 0.24, rz: -0.23, rg: 0.85, hp: -5 }],
  [ROOM + 6.1, { rx: 0.08, ry: 0.25, rz: -0.23, rg: 0.85, hp: -9 }],
  [ROOM + 7.2, { rx: 0.13, ry: 0.12, rz: 0.1, rg: 0.85, lean: 3 }],
  [ROOM + TOAST.down, { rx: 0.155, ry: 0.025, rz: 0.135, rg: 0.85, lean: 4, hp: 6 }],
  [ROOM + 8.3, { rx: 0.155, ry: 0.06, rz: 0.13, rg: 0.2, lean: 3 }],
  [ROOM + 8.9, { ...kept }],
  [ROOM + 10.6, { ...kept }],
  [ROOM + 11.6, {}],
] // biome-ignore format: one key a line reads as a timeline
/** The book in her lap, with a hand on it. */
const lap = { rx: 0.03, ry: -0.17, rz: -0.09, rg: -0.3, lx: -0.02, ly: -0.17, lz: -0.09, lg: -0.3 } // biome-ignore format: one place
const free = { rx: lap.rx, ry: lap.ry, rz: lap.rz, rg: lap.rg }
/** Her palm turned in from the book to the stem of a glass. */
const tilt = { lr: 45, lw: 15 }
const E = EVENING
/** All of her evening, by the clock of it: nothing of hers begins until the last thing is over. */
const hears: Keys = [
  [0, {}],
  [E.lowers, {}],
  [E.lowers + 1.4, { ...lap }],
  [E.tells + 3, { ...lap, hr: 5, smileL: 0.2, smileR: 0.2 }],
  [E.tells + 5.4, { ...lap, hr: 5, browUpL: 0.6, browUpR: 0.3 }],
  [E.tells + 7.4, { ...lap, hr: -4, hp: -3, browUpL: 1, browUpR: 0.4, tight: 0.4 }],
  [E.laughs, { ...lap, hr: -4, browUpL: 0.6, tight: 0.5 }],
  [E.laughs + 0.6, { ...lap, ...SMILES, part: 0.4, squint: 0.4, hp: -6, lean: -4, shrug: 4 }],
  [E.laughs + 0.9, { ...lap, ...SMILES, part: 0.35, squint: 0.4, hp: -3, lean: -2, shrug: 1 }],
  [E.laughs + 1.2, { ...lap, ...SMILES, part: 0.4, squint: 0.4, hp: -6, lean: -4, shrug: 4 }],
  [E.laughs + 1.5, { ...lap, ...SMILES, part: 0.35, squint: 0.4, hp: -2, lean: -1, shrug: 1 }],
  [E.laughs + 1.9, { ...lap, ...SMILES, part: 0.3, squint: 0.3, hp: -4, lean: -2, shrug: 3 }],
  [E.laughs + 3.4, { ...lap, smileL: 0.4, smileR: 0.4, hp: 2 }],
  [E.toast - 1.5, { ...lap, smileL: 0.3, smileR: 0.3 }],
  [E.toast - 0.75, { ...free, ...tilt, lx: 0.333, ly: 0.03, lz: -0.097, lg: -0.1, lean: 4, hp: 6 }],
  [E.toast + HERS_IS.taken, { ...free, ...tilt, lx: 0.333, ly: -0.002, lz: -0.097, lg: 0.4, lean: 4, hp: 6 }],
  [E.toast + 0.4, { ...free, ...tilt, lx: 0.1, ly: 0.13, lz: -0.03, lg: 0.4, ...SMILES }],
  [E.toast + 2.1, { ...free, ...tilt, lx: 0.08, ly: 0.14, lz: -0.03, lg: 0.4, ...SMILES }],
  [E.toast + TOAST.meets, { ...free, ...tilt, lx: 0.09, ly: 0.2, lz: -0.03, lg: 0.4, lean: 2, ...SMILES }],
  [E.toast + 3.8, { ...free, ...tilt, lx: 0.09, ly: 0.175, lz: -0.03, lg: 0.4, ...SMILES }],
  [E.toast + TOAST.drinks, { ...free, ...tilt, lx: -0.03, ly: 0.2, lz: -0.17, lg: 0.4, hp: -4 }],
  [E.toast + 6.1, { ...free, ...tilt, lx: -0.03, ly: 0.21, lz: -0.17, lg: 0.4, hp: -8 }],
  [E.toast + 7.4, { ...free, ...tilt, lx: 0.06, ly: 0.12, lz: -0.05, lg: 0.4, smileL: 0.3, smileR: 0.3 }],
  [E.toast + 8.7, { ...free, ...tilt, lx: 0.12, ly: 0.1, lz: -0.06, lg: 0.4, lean: 2 }],
  [E.toast + HERS_IS.down, { ...free, ...tilt, lx: 0.333, ly: -0.002, lz: -0.097, lg: 0.4, lean: 4, hp: 5 }],
  [E.toast + 10.1, { ...free, ...tilt, lx: 0.333, ly: 0.03, lz: -0.097, lg: -0.2, lean: 3 }],
  [E.toast + 11.2, { ...lap, smileL: 0.3, smileR: 0.3 }],
  [E.lifts, { ...lap }],
  [E.lifts + 1.5, {}],
  [E.lifts + 1.6, {}],
] // biome-ignore format: one key a line reads as a timeline

/** How far down in her lap the book is. */
export function lowered(t: number): number {
  const game = Math.floor(t / GAME)
  if (!isEvening(game)) return 0
  const s = t - game * GAME
  return ease((s - E.lowers) / 1.4) * (1 - ease((s - E.lifts) / 1.5))
}

/** What the two of them do on an evening with no cards. */
function eveningAt(from: number): { his: Part; hers: Part } {
  const his: Part = { beats: [], looks: [] }
  const hers: Part = { beats: [], looks: [] }
  const at = (t: number) => from + t
  his.beats.push(
    { at: at(E.tells), gesture: 'nod', keys: tells },
    { at: at(E.laughs - 0.7), gesture: 'laugh' },
    { at: at(E.laughs + 2.4), gesture: 'chat' },
    { at: at(E.toast - ROOM), gesture: 'nod', keys: toasts },
    { at: at(E.toast + 12.2), gesture: 'chat' },
  )
  his.looks.push(
    { at: at(0), yaw: -52, pitch: 4 },
    { at: at(E.tells + 5.2), yaw: 10, pitch: -4 },
    { at: at(E.tells + 7.4), yaw: -52, pitch: 4 },
    { at: at(E.toast), yaw: 0, pitch: 26 },
    { at: at(E.toast + 1.6), yaw: -50, pitch: 4 },
    { at: at(E.toast + 6.8), yaw: 0, pitch: 24 },
    // Then the two of them watch the big table for a while, and have something to say about it.
    { at: at(E.toast + 9.6), yaw: 52, pitch: 6 },
    { at: at(E.toast + 12.4), yaw: -50, pitch: 4 },
    { at: at(E.toast + 15), yaw: 50, pitch: 6 },
    { at: at(E.lifts + 1), yaw: 6, pitch: 30 },
  )
  hers.beats.push({ at: at(0), gesture: 'nod', keys: hears })
  hers.looks.push(
    { at: at(0), yaw: 0, pitch: 24 },
    { at: at(E.lowers + 0.4), yaw: 50, pitch: 4 },
    { at: at(E.toast - 1.5), yaw: 40, pitch: 24 },
    { at: at(E.toast + 0.4), yaw: 48, pitch: 4 },
    { at: at(E.toast + 8.6), yaw: 36, pitch: 24 },
    { at: at(E.toast + 10.4), yaw: 40, pitch: 6 },
    { at: at(E.toast + 12), yaw: 54, pitch: 4 },
    { at: at(E.lifts), yaw: 0, pitch: 24 },
  )
  return { his, hers }
}

const quiet = { tempo: 1, habits: [], habitEvery: 1e6 }
const HIS: Manner = { ...quiet, seed: 61, size: 0.7, blinkEvery: 4.2, breath: 5.4, posture: { tight: 0.2 } } // biome-ignore format: a person
const HERS: Manner = {
  ...quiet,
  seed: 62,
  size: 0.6,
  blinkEvery: 3.6,
  breath: 4.8,
  posture: { left: 1, rx: 0.022, ry: 0.075, rz: -0.02, rw: 20, rr: 40, rg: 0.5, lx: -0.022, ly: 0.075, lz: -0.02, lw: -20, lr: -40, lg: 0.5, smileL: 0.05, smileR: 0.1 }, // biome-ignore format: a person
}

/** Everything the two of them do in one game. */
export function gameAt(game: number): { his: Part; hers: Part } {
  const from = game * GAME
  if (isEvening(game)) return eveningAt(from)
  const his: Part = { beats: [], looks: [{ at: from, yaw: 6, pitch: 30 }] }
  const hers: Part = { beats: [], looks: [{ at: from, yaw: 0, pitch: 24 }] }
  for (let n = 0; n < LAID; n++) {
    const at = from + 1 + n * EVERY
    his.beats.push({ at, gesture: 'nod', keys: lay(columnOf(game, n)) })
    // The eyes go along the columns for somewhere to put the next.
    his.looks.push({ at: at + 2.5, yaw: -4, pitch: 30 }, { at: at + 3.4, yaw: 12, pitch: 31 })
    if (n % 3 === 1) hers.beats.push({ at: at + 2.7, gesture: 'nod', keys: turnPage })
  }
  const at = (t: number) => from + t
  his.looks.push(
    { at: at(CHEAT.looks), yaw: -58, pitch: 4 },
    { at: at(CHEAT.looks + 1.4), yaw: 42, pitch: 2 },
    { at: at(CHEAT.takes - 0.1), yaw: 8, pitch: 30 },
    { at: at(CHEAT.raps + 0.6), yaw: -62, pitch: 2 },
    { at: at(CHEAT.back - 1.2), yaw: 6, pitch: 30 },
  )
  his.beats.push({ at: at(CHEAT.takes), gesture: 'nod', keys: cheat })
  his.beats.push({ at: at(CHEAT.gathers), gesture: 'nod', keys: gather })
  hers.beats.push({ at: at(CHEAT.raps - 0.42), gesture: 'check', keys: rap })
  // Only when he has put it back does she look, and only for as long as it takes.
  hers.looks.push({ at: at(CHEAT.back + 1.6), yaw: 58, pitch: 4 })
  hers.looks.push({ at: at(CHEAT.back + 3), yaw: 0, pitch: 24 })
  hers.beats.push({ at: at(CHEAT.back + 4), gesture: 'nod', keys: turnPage })
  return { his, hers }
}
interface Part {
  beats: Beat[]
  looks: Look[]
}

/** Where she holds her book, before her. */
const BOOK = { out: 0.43, up: 0.985 }
const CARD = { w: 0.034, h: 0.05, thin: 0.0006 }
const PACKED = 14
/** The table, its lamp and the book, a colour a corner: one draw. */
function furniture(): THREE.BufferGeometry {
  const { x, z, top, r } = CORNER
  const { put, done } = painter()
  put(new THREE.CylinderGeometry(r, r - 0.012, 0.026, 40).translate(x, top - 0.013, z), '#3a1c10')
  put(new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.002, 40).translate(x, top, z), '#12382a')
  put(new THREE.TorusGeometry(r - 0.002, 0.005, 8, 48).rotateX(Math.PI / 2).translate(x, top - 0.004, z), '#a87432') // biome-ignore format: the rim
  put(new THREE.CylinderGeometry(0.022, 0.03, top - 0.04, 14).translate(x, top / 2, z), '#2c150d')
  put(new THREE.CylinderGeometry(0.05, 0.16, 0.04, 24).translate(x, 0.02, z), '#2c150d')
  // The lamp stands clear of the cards, on the side away from her.
  const [lx, lz] = [x + 0.14, z + 0.1]
  put(new THREE.CylinderGeometry(0.034, 0.042, 0.014, 20).translate(lx, top + 0.007, lz), '#a87432')
  put(new THREE.CylinderGeometry(0.005, 0.005, 0.19, 8).translate(lx, top + 0.1, lz), '#a87432')
  const shade = new THREE.CylinderGeometry(0.03, 0.075, 0.062, 24, 1, true)
  put(shade.clone().translate(lx, top + 0.21, lz), '#14623a', 0.5)
  put(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 20).translate(lx, top + 0.242, lz), '#a87432')
  put(new THREE.SphereGeometry(0.021, 12, 10).translate(lx, top + 0.19, lz), '#ffd08a', 3)
  return done()
}

/** Her book, open, about the middle of its spine. */
function bookOf(): THREE.BufferGeometry {
  const { put, done } = painter()
  for (const side of [-1, 1]) {
    const leaf = new THREE.Matrix4().makeRotationX(side * 0.16)
    const page = (thick: number, w: number, h: number, out: number) =>
      new THREE.BoxGeometry(thick, h, w).translate(out, 0, (side * w) / 2).applyMatrix4(leaf)
    put(page(0.004, 0.088, 0.135, 0.006), '#a02a34', 0.12)
    put(page(0.008, 0.082, 0.126, 0), '#d9c9a4')
  }
  return done()
}

/** A small glass of sherry, about the middle of its stem. */
function sherry(): THREE.BufferGeometry {
  const { put, done } = painter()
  put(new THREE.CylinderGeometry(0.016, 0.017, 0.003, 16).translate(0, -0.034, 0), '#b9a98c', 0.15)
  put(new THREE.CylinderGeometry(0.0022, 0.0022, 0.034, 8).translate(0, -0.016, 0), '#c9b896', 0.2)
  put(new THREE.CylinderGeometry(0.0155, 0.004, 0.028, 16).translate(0, 0.015, 0), '#c0621c', 0.55)
  put(new THREE.CylinderGeometry(0.0165, 0.0157, 0.012, 16, 1, true).translate(0, 0.035, 0), '#e8d9b8', 0.3) // biome-ignore format: the rim
  return done()
}

/** What the lamp lays on the cloth. */
function pool(): THREE.BufferGeometry {
  const geometry = new THREE.CircleGeometry(CORNER.r - 0.022, 40).rotateX(-Math.PI / 2)
  const at = geometry.getAttribute('position')
  const colours = new Float32Array(at.count * 3)
  const warm = new THREE.Color('#ffb45e')
  for (let i = 0; i < at.count; i++) {
    const k = 0.42 * Math.exp(-((at.getX(i) - 0.13) ** 2 + (at.getZ(i) + 0.09) ** 2) / 0.045)
    colours.set([warm.r * k, warm.g * k, warm.b * k], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry.translate(CORNER.x, CORNER.top + 0.0018, CORNER.z)
}

const red = new THREE.Color('#8c1d28')
const ivory = new THREE.Color('#efe4c8')

function Game({ clock, grip }: { clock: RefObject<Clock>; grip: Grip }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const at = useMemo(() => new THREE.Object3D(), [])
  useLayoutEffect(() => coloured(mesh.current), [])
  useFrame(() => {
    const cards = mesh.current
    if (cards === null) return
    const t = clock.current.now
    const game = Math.max(0, Math.floor(t / GAME))
    const s = t - game * GAME
    const evening = isEvening(game)
    const swept = evening ? 1 : Math.max(1 - ease((s - 0.1) / 0.8), ease((s - CHEAT.gathers - 0.6) / 1.1)) // biome-ignore format: in, and out again
    const pack = { x: CORNER.x + PACK.x, z: CORNER.z + PACK.z }
    let i = 0
    const put = (x: number, y: number, z: number, turn: number, tint: THREE.Color, tip = 0) => {
      at.position.set(x, y, z)
      at.rotation.set(tip, turn, 0)
      at.updateMatrix()
      cards.setMatrixAt(i, at.matrix)
      cards.setColorAt(i, tint)
      i++
    }
    for (let n = 0; n < PACKED; n++)
      put(pack.x, CORNER.top + 0.002 + n * 0.001, pack.z, 0.06 * (chance(9, n) - 0.5), red)
    // The first row is there from the start, and each one laid goes further down its column.
    const rows = Array.from({ length: COLUMNS }, () => 0)
    for (let n = -COLUMNS; n < LAID; n++) {
      const column = n < 0 ? n + COLUMNS : columnOf(game, n)
      const row = rows[column] ?? 0
      rows[column] = row + 1
      const since = n < 0 ? 99 : evening ? -1 : s - 1 - n * EVERY
      const spot = spotOf(column, row)
      let [x, z] = [CORNER.x + spot.x, CORNER.z + spot.z]
      let y = CORNER.top + 0.002 + row * 0.0011
      let tip = 0
      const carried =
        n < 0 ? 0 : ease((since - TAKEN) / 0.12) * (1 - ease((since - DOWN + 0.05) / 0.12))
      const isCheated = !evening && n === CHEATED.from - COLUMNS
      const held =
        isCheated || carried > 0
          ? isCheated
            ? ease((s - CHEAT.takes - 0.9) / 0.15) * (1 - ease((s - CHEAT.back) / 0.15))
            : carried
          : 0
      if (since < TAKEN) [x, y, z] = [pack.x, CORNER.top + 0.004, pack.z]
      if (held > 0) {
        const from = since < (TAKEN + DOWN) / 2 && !isCheated ? pack : { x, z }
        x = from.x + (grip.pinch.x - from.x) * held
        z = from.z + (grip.pinch.z + 0.012 - from.z) * held
        y += Math.max(0, grip.pinch.y - 0.006 - y) * held
        // Held up beside him it shows its face to the room.
        tip = (0.35 + 1.1 * ease((grip.pinch.y - CORNER.top - 0.08) / 0.15)) * held
      }
      x += (pack.x - x) * swept
      z += (pack.z - z) * swept
      put(x, y, z, 0.12 * (chance(10 + game, n + 9) - 0.5), since < TAKEN ? red : ivory, tip)
    }
    cards.instanceMatrix.needsUpdate = true
    if (cards.instanceColor) cards.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, PACKED + COLUMNS + LAID]}
      frustumCulled={false}
    >
      <boxGeometry args={[CARD.w, CARD.thin, CARD.h]} />
      <meshStandardMaterial roughness={0.6} />
    </instancedMesh>
  )
}

const HIS_GLASS = { x: 0.055, z: 0.155 }
const HER_GLASS = { x: -0.025, z: 0.165 }

/** Their glasses, and the book. */
function Theirs({ clock, his, hers }: { clock: RefObject<Clock>; his: Grip; hers: Grip }) {
  const made = useMemo(() => ({ book: bookOf(), glass: sherry() }), [])
  useEffect(
    () => () => {
      made.book.dispose()
      made.glass.dispose()
    },
    [made],
  )
  const book = useRef<THREE.Mesh>(null)
  const glasses = useRef<(THREE.Mesh | null)[]>([])
  useFrame(() => {
    const t = clock.current.now
    const k = lowered(t)
    if (book.current) {
      const out = BOOK.out - 0.1 * k
      const [c, d] = [Math.cos(READS.facing), Math.sin(READS.facing)]
      book.current.position.set(READS.x + d * out, BOOK.up - 0.2 * k, READS.z + c * out)
      book.current.rotation.set(0, READS.facing - Math.PI / 2, -0.3 - 0.9 * k, 'YXZ')
    }
    const game = Math.floor(t / GAME)
    const s = t - game * GAME - E.toast
    // It is tipped only as it is drunk from.
    const tips = ease((s - TOAST.drinks + 0.5) / 0.6) * (1 - ease((s - 6.2) / 0.6))
    for (const [i, [at, grip, when]] of (
      [
        [HIS_GLASS, his, TOAST],
        [HER_GLASS, hers, HERS_IS],
      ] as const
    ).entries()) {
      // biome-ignore format: a pair
      const glass = glasses.current[i]
      if (!glass) continue
      const held = isEvening(game)
        ? ease((s - when.taken + 0.1) / 0.15) * (1 - ease((s - when.down) / 0.15))
        : 0
      glass.position.set(CORNER.x + at.x, CORNER.top + 0.0365, CORNER.z + at.z)
      if (held > 0) glass.position.lerp(grip.pinch, held)
      glass.rotation.x = -0.5 * tips * held
    }
  })
  return (
    <>
      <mesh ref={book} geometry={made.book} material={inTheirLight} dispose={null} />
      {[0, 1].map((i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            glasses.current[i] = mesh
          }}
          geometry={made.glass}
          material={inTheirLight}
          dispose={null}
        />
      ))}
    </>
  )
}

const gripOf = (): Grip => ({
  at: new THREE.Vector3(),
  under: 0,
  pinch: new THREE.Vector3(CORNER.x, 1, CORNER.z),
})

function Two({ clock }: { clock: RefObject<Clock> }) {
  const [game, setGame] = useState(0)
  const [grip, other] = useMemo(() => [gripOf(), gripOf()] as const, [])
  useFrame(() => {
    const now = Math.max(0, Math.floor(clock.current.now / GAME))
    if (now !== game) setGame(now)
  })
  const { his, hers } = useMemo(() => {
    const games = [game - 1, game, game + 1].map(gameAt)
    const all = (who: 'his' | 'hers'): Part => ({
      beats: games.flatMap((one) => one[who].beats),
      looks: games.flatMap((one) => one[who].looks),
    })
    return { his: all('his'), hers: all('hers') }
  }, [game])
  return (
    <>
      <Character
        id="avery"
        position={[PLAYS.x, 0, PLAYS.z]}
        facing={PLAYS.facing}
        clock={clock}
        beats={his.beats}
        looks={his.looks}
        manner={HIS}
        worn={HIM}
        hand={grip}
        drinkAt={null}
      />
      <Character
        id="quinn"
        position={[READS.x, 0, READS.z]}
        facing={READS.facing}
        clock={clock}
        beats={hers.beats}
        looks={hers.looks}
        manner={HERS}
        worn={HER}
        hand={other}
        drinkAt={null}
      />
      <Game clock={clock} grip={grip} />
      <Theirs clock={clock} his={grip} hers={other} />
    </>
  )
}
const HIM = { ...OWN.avery, cut: 'slick', hair: 9, beard: 'full', eyes: 'halfmoon', outfit: 'waistcoat', jacket: 10, skin: 1 } as const // biome-ignore format: a person
const HER = { ...OWN.quinn, cut: 'bun', hair: 5, eyes: 'round', outfit: 'mandarin', jacket: 9, ears: 'pearls', skin: 6 } as const // biome-ignore format: a person

export function Patience({ clock }: { clock: RefObject<Clock> }) {
  const made = useMemo(() => ({ furniture: furniture(), pool: pool() }), [])
  useEffect(
    () => () => {
      made.furniture.dispose()
      made.pool.dispose()
    },
    [made],
  )
  return (
    <>
      <mesh geometry={made.furniture} material={inTheirLight} dispose={null} />
      <mesh geometry={made.pool} name="flat">
        <meshBasicMaterial
          vertexColors
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <Suspense fallback={null}>
        <Two clock={clock} />
      </Suspense>
    </>
  )
}
