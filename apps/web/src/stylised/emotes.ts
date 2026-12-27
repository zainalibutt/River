/**
 * What somebody does at the table or in front of a looking-glass.
 *
 * Two kinds: the few set pieces a player can ask for, and the small things a person does without being
 * asked when something new is put on them. Each is a few keys for the back, the head and the face, and
 * a few places for each hand to be: said from the breastbone or from the head, with which way the
 * fingers point and which way the back of the hand faces, because that is how one would say it to a
 * person; or, for a hand busy with the other one, by how its own wrist is held. A function of time and of what was asked for when, like everything else that moves here.
 */

import type { Keys, Pose } from './motion'

/** The set pieces, in the order they are dealt. */
export const EMOTES = ['cuffs', 'bow', 'wink', 'coin', 'turn'] as const
export type EmoteName = (typeof EMOTES)[number]
export const TABLE_EMOTES = [
  'wave', 'fingerGuns', 'shrug', 'hatTip', 'applause', 'brush', 'cuffs', 'bow', 'wink', 'coin',
] as const // biome-ignore format: in order round the fan
export type TableEmote = (typeof TABLE_EMOTES)[number]
export const isTableEmote = (name: string): name is TableEmote =>
  TABLE_EMOTES.some((one) => one === name)
/** What is noticed: which part of them has just been changed. */
export type Notice = 'jacket' | 'hat' | 'glasses' | 'ear' | 'chin' | 'gloves' | 'pin' | 'scarf' | 'hair' | 'skin' | 'hello' // biome-ignore format: a list

type Triple = readonly [number, number, number]
/** Where a wrist is, which way the fingers point, which way the back of the hand faces, and how the fingers are. */
export interface Hold {
  at: Triple
  fingers: Triple
  back: Triple
  /** 0 open, 1 a fist; and the thumb brought to the fingers. */
  curl: number
  grip: number
  /** The forefinger straight, and the thumb up, independently of a closed hand. */
  point: number
  thumb: number
  /** Said instead of which way it faces: bent toward the palm, toward the thumb, and turned palm down, in degrees. */
  wrist?: Triple
  /** The finger and thumb brought to the other arm's cuff, from 0 to 1, and how far they have drawn it, in metres. */
  touch: number
  drawn: number
}
type HandKeys = readonly (readonly [time: number, hold: Partial<Hold>])[]
interface Hand {
  /** What the places are measured from, and go about with. */
  from: 'chest' | 'head'
  keys: HandKeys
  /** Seconds to be there, and when it starts back and is back. */
  there: number
  back: number
}
export interface Act {
  length: number
  body: Keys
  r?: Hand
  l?: Hand
  /** One eye shut and not the other, 0 to 1. */
  wink?: readonly (readonly [number, number])[]
  /** When a coin is in the right hand, and how far along the knuckles it has walked. */
  coin?: { from: number; to: number; along: readonly (readonly [number, number])[] }
  /** How far round the step has gone, in turns. */
  round?: readonly (readonly [number, number])[]
}

const flip = ([x, y, z]: Triple): Triple => [-x, y, z]
const mirror = (keys: HandKeys): HandKeys =>
  keys.map(([t, { at, fingers, back, ...rest }]) => [
    t,
    {
      ...rest,
      ...(at === undefined ? {} : { at: flip(at) }),
      ...(fingers === undefined ? {} : { fingers: flip(fingers) }),
      ...(back === undefined ? {} : { back: flip(back) }),
    },
  ])
const later = (keys: HandKeys, by: number): HandKeys => keys.map(([t, hold]) => [t + by, hold])

// One cuff at a time: this arm laid across, and the other hand's finger and thumb on the end of its sleeve.
const OFFERED: HandKeys = [
  [0, { at: [-0.04, -0.17, 0.215], wrist: [10, -4, 64], curl: 0.07, grip: 0.04 }],
  [0.62, { at: [-0.012, -0.15, 0.232], wrist: [14, -6, 68] }],
  [0.9, { at: [-0.022, -0.152, 0.228], wrist: [4, -8, 64] }],
  [1.08, { at: [-0.014, -0.15, 0.232], wrist: [10, -6, 67] }],
  [1.32, { at: [-0.024, -0.153, 0.227], wrist: [0, -9, 62], curl: 0.02 }],
  [1.5, { at: [-0.024, -0.153, 0.227], wrist: [6, -8, 64], curl: 0.07 }],
] // biome-ignore format: one key a line reads as a timeline
const TUGS: HandKeys = [
  [0, { at: [0.07, -0.06, 0.29], wrist: [14, -4, 58], curl: 0.2, grip: 0.12, touch: 0, drawn: 0 }],
  [0.46, { at: [0.05, -0.05, 0.29], wrist: [36, -8, 70], grip: 0.3, touch: 0.8 }],
  [0.64, { curl: 0.3, grip: 0.86, touch: 1 }],
  [0.9, { wrist: [44, -10, 74], drawn: 0.017 }],
  [1.08, { wrist: [39, -8, 71], drawn: 0.004 }],
  [1.32, { wrist: [46, -12, 75], curl: 0.3, grip: 0.86, touch: 1, drawn: 0.02 }],
  [1.5, { at: [0.055, -0.045, 0.295], wrist: [26, -6, 66], curl: 0.16, grip: 0.2, touch: 0.25 }],
  [1.62, { touch: 0 }],
] // biome-ignore format: one key a line reads as a timeline
const SWAP = 1.62
const joined = (a: HandKeys, b: HandKeys): HandKeys => [...a, ...later(b, SWAP + 0.22)]

/** The coin's walk: out over the knuckles one at a time, resting on each, and back again. */
const WALK = ((): readonly (readonly [number, number])[] => {
  const keys: [number, number][] = [[1.0, 0]]
  let t = 1.12
  for (const [from, to] of [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 2],
    [2, 1],
    [1, 0],
  ] as const) {
    // biome-ignore format: a walk
    keys.push([t, from], [t + 0.3, to])
    t += 0.37
  }
  return keys
})()
const WALKED = WALK.at(-1)?.[0] ?? 0
/** When it comes down on each knuckle, for the small sound of it. */
export const FLIPS: readonly number[] = WALK.flatMap(([t], i) => (i > 0 && i % 2 === 0 ? [t] : []))

const wave: HandKeys = [0.32, 0.52, 0.72, 0.92, 1.12].flatMap((t, i): HandKeys => {
  const sign = i % 2 ? 1 : -1
  const angle = (sign * Math.PI) / 10
  return [
    [t, { fingers: [Math.sin(angle), Math.cos(angle), 0], back: [0, 0, -1], curl: 0.04 }],
    [t + 0.04, { at: [-0.25 + sign * 0.025, -0.02, 0.16] }],
  ]
})

/** When each of the three goes off: the right, the left, and then the pair of them. */
export const SHOTS = [0.62, 1.0, 1.46] as const
/** One hand of it, with the shots that are its own. Up, level, and thrown back by every one. */
const guns = (shots: readonly number[]): HandKeys => [
  [0.26, { at: [-0.23, -0.17, 0.13], fingers: [0, 0.45, 0.9], back: [-1, 0, 0], curl: 0.62, point: 0, thumb: 0 }],
  [0.46, { at: [-0.165, -0.015, 0.31], fingers: [0, 0, 1], curl: 0.94, point: 1, thumb: 1 }],
  ...shots.flatMap((at): HandKeys => [
    [at - 0.07, { at: [-0.163, -0.022, 0.318], fingers: [0, -0.04, 1], thumb: 1 }],
    [at, { at: [-0.163, -0.02, 0.32], fingers: [0, 0, 1], thumb: 0 }],
    [at + 0.1, { at: [-0.172, 0.024, 0.27], fingers: [0, 0.42, 0.907], thumb: 0 }],
    [at + 0.24, { at: [-0.166, -0.01, 0.306], fingers: [0, 0.05, 1], thumb: 0.8 }],
  ]),
  // Held up to be admired, and put away.
  [1.86, { at: [-0.185, 0.02, 0.262], fingers: [0, 0.62, 0.78], point: 1, curl: 0.94, thumb: 0.9 }],
  [2.3, { at: [-0.19, 0.014, 0.25], fingers: [0, 0.7, 0.71], point: 0.9, curl: 0.9, thumb: 0.8 }],
  [2.62, { point: 0, curl: 0.3, thumb: 0 }],
] // biome-ignore format: one key a line
const palms: HandKeys = [
  [0.38, { at: [-0.24, -0.06, 0.24], fingers: [-0.22, 0.12, 1], back: [0, -1, 0], curl: 0.15 }],
]
/** When the palms meet: unhurried, and the last of them the softest. */
export const CLAPS = [0.5, 0.76, 1.02, 1.28, 1.56] as const
/** The left palm waits, tipped up, and the right one comes to it and springs off again. */
const clapping = (side: 'r' | 'l'): HandKeys => {
  const sign = side === 'r' ? -1 : 1
  const [near, far] = side === 'r' ? [0.046, 0.13] : [0.043, 0.068]
  const height = side === 'r' ? 0.012 : -0.012
  const fingers = (open: number): Triple => [sign * (open * 0.3 - 0.05), 0.62, 0.72]
  const back: Triple = [sign, side === 'r' ? 0.18 : -0.18, 0.1]
  return CLAPS.flatMap((at, i): HandKeys => {
    const wide = i === CLAPS.length - 1 ? 0.7 : 1
    return [
      [at - 0.13, { at: [sign * (near + (far - near) * wide), height, 0.255], fingers: fingers(wide), back, curl: 0.1 }],
      [at, { at: [sign * near, height, 0.265], fingers: fingers(0), back, curl: 0.05 }],
    ]
  }) // biome-ignore format: there, and together
}
/** Off the shoulder with the backs of the fingers: along it, and away. Twice. */
const dusting: HandKeys = [
  [0.38, { at: [-0.012, 0.15, 0.185], fingers: [0.95, 0.12, -0.28], back: [0.1, 0.45, 0.9], curl: 0.12 }],
  [0.46, { at: [-0.008, 0.146, 0.182] }],
  [0.62, { at: [0.072, 0.142, 0.2], fingers: [0.98, 0.1, -0.12], curl: 0.02 }],
  [0.74, { at: [0.052, 0.19, 0.235], fingers: [0.8, 0.5, 0.1] }],
  [0.88, { at: [-0.008, 0.156, 0.19], fingers: [0.95, 0.12, -0.28], curl: 0.12 }],
  [0.94, { at: [-0.006, 0.146, 0.182] }],
  [1.1, { at: [0.076, 0.142, 0.202], fingers: [0.98, 0.1, -0.12], curl: 0.02 }],
  [1.24, { at: [0.06, 0.18, 0.25], fingers: [0.75, 0.5, 0.3] }],
] // biome-ignore format: one key a line
export const ACTS: Record<EmoteName | TableEmote, Act> = {
  wave: {
    length: 1.9,
    r: { from: 'head', there: 0.32, back: 1.2, keys: wave },
    body: [
      [0, {}],
      [0.18, { hp: 3, lid: 0.25 }],
      [0.42, { hp: -6, hr: -4, lean: 2, twist: -3, shrug: 2, browUpL: 0.8, browUpR: 0.8, smileL: 0.72, smileR: 0.72 }],
      [0.72, { hp: -4, hr: 2, lean: 2, twist: -2, browUpL: 0.5, browUpR: 0.5, smileL: 0.85, smileR: 0.85, squint: 0.25 }],
      [1.2, { hp: 3, hr: -3, browUpL: 0.3, browUpR: 0.3, smileL: 0.8, smileR: 0.8, squint: 0.25 }],
      [1.9, {}],
    ],
  },
  fingerGuns: {
    length: 3.1,
    r: { from: 'chest', there: 0.28, back: 2.35, keys: guns([SHOTS[0], SHOTS[2]]) },
    l: { from: 'chest', there: 0.28, back: 2.35, keys: mirror(guns([SHOTS[1], SHOTS[2]])) },
    // And one eye shut to finish on.
    wink: [[1.84, 0], [1.94, 0.9], [2.16, 0.9], [2.32, 0]],
    body: [
      [0, {}],
      // Spotted somebody: chin down, a look from under the brows.
      [0.26, { hp: 8, gp: -7, lean: -5, shrug: 3, browUpR: 0.5, smileR: 0.15 }],
      [0.5, { hp: 5, gp: -5, lean: 5, twist: 3, hr: -4, squint: 0.45, smileL: 0.5, smileR: 0.2 }],
      [SHOTS[0], { hp: 5, lean: 6, twist: 4, hr: -4, squint: 0.55, smileL: 0.55, smileR: 0.2 }],
      [SHOTS[0] + 0.1, { hp: -4, lean: 0, twist: 9, shrug: 5, hr: -7, squint: 0.2, browUpL: 0.5, browUpR: 0.7, smileL: 0.7, smileR: 0.3 }],
      [SHOTS[1] - 0.08, { hp: 4, lean: 5, twist: -4, hr: 3, squint: 0.5, smileL: 0.6, smileR: 0.45 }],
      [SHOTS[1], { hp: 4, lean: 6, twist: -5, hr: 4, squint: 0.55, smileL: 0.6, smileR: 0.5 }],
      [SHOTS[1] + 0.1, { hp: -4, lean: 0, twist: -10, shrug: 5, hr: 7, squint: 0.2, browUpL: 0.7, browUpR: 0.5, smileL: 0.6, smileR: 0.75 }],
      [SHOTS[2] - 0.16, { hp: 7, lean: 1, twist: 0, hr: 0, squint: 0.35, smileL: 0.6, smileR: 0.6 }],
      [SHOTS[2], { hp: 6, lean: 6, hr: 0, squint: 0.6, smileL: 0.7, smileR: 0.7 }],
      [SHOTS[2] + 0.16, { hp: -8, lean: -2, shrug: 7, squint: 0, browUpL: 0.95, browUpR: 0.95, smileL: 0.9, smileR: 0.9 }],
      [1.9, { hp: 2, lean: -3, hr: -8, hy: -4, shrug: -1, browUpR: 0.6, smileL: 0.95, smileR: 0.4 }],
      [2.35, { hp: 1, lean: -2, hr: -6, hy: -3, browUpR: 0.3, smileL: 0.7, smileR: 0.35 }],
      [3.1, {}],
    ],
  },
  shrug: {
    length: 1.9,
    r: { from: 'chest', there: 0.38, back: 1.05, keys: palms },
    l: { from: 'chest', there: 0.38, back: 1.05, keys: mirror(palms) },
    body: [
      [0, {}],
      [0.2, { hp: 5, gp: 6, shrug: -2, lid: 0.3 }],
      [0.42, { shrug: 12, hr: 10, hp: -3, gy: 8, browUpL: 0.95, browUpR: 0.95, frown: 0.7 }],
      [0.85, { shrug: 11, hr: 11, hp: -2, gy: -8, browUpL: 0.9, browUpR: 0.9, frown: 0.65 }],
      [1.05, { shrug: 8, hr: 9, browUpL: 0.7, browUpR: 0.7, frown: 0.4 }],
      [1.32, { shrug: -3, hr: 3, hp: 3, lid: 0.35, smileL: 0.55, smileR: 0.3 }],
      [1.9, {}],
    ],
  },
  hatTip: {
    length: 1.45,
    r: { from: 'head', there: 0.36, back: 0.85, keys: [
      [0.36, { at: [-0.142, 0.118, 0.142], fingers: [0.56, 0.83, -0.16], back: [-0.65, 0.15, 0.76], curl: 0.22, grip: 0.65 }],
      [0.64, { at: [-0.142, 0.098, 0.142], grip: 0.72 }],
      [0.85, { at: [-0.154, 0.118, 0.18], grip: 0.08 }],
    ] },
    body: [[0, {}], [0.36, {}], [0.64, { hp: 6, lid: 1 }], [0.85, { hp: 4, lid: 0.45 }], [1.45, {}]],
  },
  applause: {
    length: 2.2,
    l: { from: 'chest', there: 0.34, back: 1.6, keys: clapping('l') },
    r: { from: 'chest', there: 0.34, back: 1.6, keys: clapping('r') },
    // Impressed in spite of themselves, and a nod to say so.
    body: [
      [0, {}],
      [0.4, { hp: -3, hr: -5, browUpL: 0.7, browUpR: 0.7, frown: 0.3 }],
      [0.7, { hp: 7, hr: -4, browUpL: 0.4, browUpR: 0.4, smileL: 0.4, smileR: 0.4 }],
      [0.98, { hp: -1, hr: -3, browUpL: 0.4, browUpR: 0.4, smileL: 0.6, smileR: 0.6, squint: 0.2 }],
      [1.28, { hp: 6, smileL: 0.65, smileR: 0.65, squint: 0.25 }],
      [1.6, { hp: 2, smileL: 0.6, smileR: 0.6, squint: 0.2 }],
      [2.2, {}],
    ],
  },
  brush: {
    length: 2.3,
    r: { from: 'chest', there: 0.38, back: 1.26, keys: dusting },
    // A look at the shoulder, not a speck left on it, and a look at whoever that was meant for.
    body: [
      [0, {}],
      [0.38, { hy: 20, hp: 11, lid: 0.15, browUpR: 0.5, frown: 0.2 }],
      [1.15, { hy: 19, hp: 10, lid: 0.15, browUpR: 0.4 }],
      [1.45, { hy: -4, hp: -6, hr: -4, lean: -2, lid: 0.35, browUpR: 0.75, smileL: 0.6, smileR: 0.15 }],
      [1.85, { hy: -3, hp: -4, hr: -3, lid: 0.3, browUpR: 0.5, smileL: 0.5, smileR: 0.15 }],
      [2.3, {}],
    ],
  },
  cuffs: {
    length: 5.1,
    r: { from: 'chest', there: 0.62, back: 3.62, keys: joined(mirror(TUGS), OFFERED) },
    l: { from: 'chest', there: 0.62, back: 3.5, keys: joined(mirror(OFFERED), TUGS) },
    body: [
      [0, {}],
      [0.5, { hp: 13, gp: 8, hy: 5, lean: 2, shrug: 1.5, lid: 0.08 }],
      [1.5, { hp: 13, gp: 8, hy: 6, lean: 2, shrug: 1.5, lid: 0.08 }],
      [2.1, { hp: 13, gp: 8, hy: -6, lean: 2, shrug: 1.5, lid: 0.08 }],
      [3.2, { hp: 12, gp: 7, hy: -6, lean: 2, shrug: 1, lid: 0.06 }],
      [3.85, { hp: -3, gp: -2, hy: 0, lean: -2.5, shrug: 3.5, smileR: 0.15 }],
      [4.35, { hp: -2.5, lean: -2, shrug: -2, smileR: 0.4, smileL: 0.22 }],
      [5.1, {}],
    ],
  },
  bow: {
    length: 4,
    r: {
      from: 'chest',
      there: 0.72,
      back: 2.75,
      keys: [
        [0, { at: [-0.1, -0.02, 0.2], fingers: [0.9, 0.36, -0.12], back: [0, 0.16, 1], curl: 0.14, grip: 0.05 }],
        [0.72, { at: [-0.055, 0.012, 0.142] }],
        [2.7, { at: [-0.055, 0.012, 0.142] }],
      ],
    },
    l: {
      from: 'chest',
      there: 0.8,
      back: 2.9,
      keys: [
        [0, { at: [0.265, -0.3, 0.02], fingers: [0.1, -1, 0.12], back: [1, 0.08, 0.1], curl: 0.34, grip: 0 }],
        [2.7, { at: [0.265, -0.3, 0.02] }],
      ],
    },
    body: [
      [0, {}],
      [0.35, { hp: -3, lean: -1.5, smileR: 0.12 }],
      [1.35, { hp: 15, gp: 6, lean: 27, lid: 0.45, shrug: -1.5 }],
      [1.95, { hp: 16, gp: 6, lean: 28, lid: 0.5, shrug: -1.5 }],
      [2.85, { hp: -2, lean: 0, lid: 0, shrug: 0, smileR: 0.42, smileL: 0.26 }],
      [3.3, { hp: 2, smileR: 0.4, smileL: 0.25 }],
      [4, {}],
    ],
  },
  wink: {
    length: 2.7,
    wink: [[0.62, 0], [0.74, 0.8], [0.94, 0.8], [1.12, 0]],
    body: [
      [0, {}],
      [0.45, { hp: 3, hr: -3, hy: -4, browUpR: 0.3, smileL: 0.12 }],
      [0.76, { hp: 5, hr: -7, hy: -5, browUpR: 0.55, smileL: 0.72, smileR: 0.14 }],
      [1.05, { hp: 3, hr: -6, hy: -4, browUpR: 0.3, smileL: 0.66, smileR: 0.2 }],
      [1.8, { hr: -2, smileL: 0.4, smileR: 0.16 }],
      [2.7, {}],
    ],
  },
  coin: {
    length: WALKED + 1.9,
    coin: { from: 0.62, to: WALKED + 0.62, along: WALK },
    r: {
      from: 'chest',
      there: 0.8,
      back: WALKED + 0.75,
      keys: [
        [0, { at: [-0.14, -0.1, 0.25], fingers: [0.72, 0.2, 0.62], back: [-0.12, 0.88, 0.5], curl: 0.6, grip: 0.1 }],
        [0.8, { at: [-0.135, 0.02, 0.265], curl: 0.44 }],
        [WALKED + 0.1, { at: [-0.13, 0.026, 0.265], curl: 0.44, grip: 0.1 }],
        [WALKED + 0.42, { at: [-0.135, 0.012, 0.26], fingers: [0.6, 0.3, 0.7], back: [-0.62, 0.62, 0.5], curl: 0.92, grip: 0 }],
        [WALKED + 0.75, { at: [-0.135, 0.0, 0.255], curl: 0.9 }],
      ],
    },
    body: [
      [0, {}],
      [0.7, { hp: 11, gp: 8, hy: -9, hr: 2 }],
      [2.0, { hp: 11, gp: 8, hy: -7, hr: 2, smileR: 0.1 }],
      [WALKED - 0.5, { hp: 10, gp: 7, hy: -9, smileR: 0.2 }],
      [WALKED + 0.35, { hp: -1, gp: 0, hy: 0, smileR: 0.5, smileL: 0.22, browUpL: 0.4 }],
      [WALKED + 1.0, { smileR: 0.42, smileL: 0.2, browUpL: 0.2 }],
      [WALKED + 1.9, {}],
    ],
  },
  turn: {
    length: 8.2,
    round: [[0.55, 0], [7.2, 1]],
    r: {
      from: 'chest',
      there: 0.7,
      back: 1.9,
      keys: [
        [0, { at: [-0.04, 0.07, 0.17], fingers: [0.72, 0.62, -0.1], back: [-0.1, 0.1, 1], curl: 0.2, grip: 0.35 }],
        [0.7, { at: [-0.035, 0.06, 0.146] }],
        [1.5, { at: [-0.045, -0.06, 0.146] }],
        [1.9, { at: [-0.055, -0.08, 0.16] }],
      ],
    },
    body: [
      [0, {}],
      [0.7, { hp: 8, gp: 5, shrug: 2, lean: -1 }],
      [1.6, { hp: -3, shrug: -1, lean: -2.5 }],
      [4.2, { hp: -3, shrug: -1, lean: -2.5, twist: 4 }],
      [6.8, { hp: -2, lean: -2, smileR: 0.15 }],
      [7.4, { hp: 1, smileR: 0.42, smileL: 0.25 }],
      [8.2, {}],
    ],
  },
} // biome-ignore format: one key a line reads as a timeline

export const NOTICES: Record<Notice, Act> = {
  // A look down, and a hand along the front of it to see how it lies.
  jacket: {
    length: 2.6,
    r: {
      from: 'chest',
      there: 0.6,
      back: 1.6,
      keys: [
        [0, { at: [-0.05, 0.07, 0.19], fingers: [0.72, 0.62, -0.1], back: [-0.1, 0.1, 1], curl: 0.18, grip: 0.3 }],
        [0.6, { at: [-0.035, 0.07, 0.146] }],
        [1.4, { at: [-0.045, -0.07, 0.146] }],
        [1.6, { at: [-0.055, -0.09, 0.165] }],
      ],
    },
    body: [
      [0, {}],
      [0.42, { hp: 17, gp: 9, lid: 0.06, lean: 1 }],
      [1.2, { hp: 18, gp: 10, lid: 0.06, lean: 1.5, twist: 3 }],
      [1.8, { hp: -2, lean: -2, shrug: 2, smileR: 0.2 }],
      [2.6, {}],
    ],
  },
  hat: {
    length: 2.3,
    r: {
      from: 'head',
      there: 0.62,
      back: 1.3,
      keys: [
        [0, { at: [-0.2, 0.1, 0.2], fingers: [0.42, 0.88, -0.2], back: [-0.62, 0.2, 0.75], curl: 0.3, grip: 0.4 }],
        [0.62, { at: [-0.142, 0.118, 0.142], grip: 0.85 }],
        [1.0, { at: [-0.142, 0.112, 0.146] }],
        [1.3, { at: [-0.15, 0.118, 0.155], grip: 0.5 }],
      ],
    },
    body: [
      [0, {}],
      [0.55, { hp: 5, hr: 2, gp: -4, shrug: 1 }],
      [1.0, { hp: 8, hr: 3, gp: -7, smileR: 0.25, shrug: 1 }],
      [1.5, { hp: -1, smileR: 0.35, smileL: 0.15 }],
      [2.3, {}],
    ],
  },
  glasses: {
    length: 2.1,
    r: {
      from: 'head',
      there: 0.56,
      back: 1.15,
      keys: [
        [0, { at: [-0.18, 0.0, 0.2], fingers: [0.42, 0.88, -0.25], back: [-0.66, 0.2, 0.7], curl: 0.42, grip: 0.4 }],
        [0.56, { at: [-0.134, 0.022, 0.128], grip: 0.7 }],
        [0.85, { at: [-0.132, 0.03, 0.124] }],
        [1.15, { at: [-0.14, 0.022, 0.14], grip: 0.5 }],
      ],
    },
    body: [
      [0, {}],
      [0.5, { hp: 4, lid: 0.1 }],
      [0.85, { hp: 0, browUpL: 0.35, browUpR: 0.35 }],
      [1.4, { hp: -2, squint: 0.2, hr: 2 }],
      [2.1, {}],
    ],
  },
  ear: {
    length: 2.2,
    r: {
      from: 'head',
      there: 0.6,
      back: 1.2,
      keys: [
        [0, { at: [-0.22, -0.04, 0.12], fingers: [0.3, 0.92, -0.2], back: [-0.86, 0.3, 0.3], curl: 0.4, grip: 0.4 }],
        [0.6, { at: [-0.152, -0.022, 0.05], grip: 0.75 }],
        [1.2, { at: [-0.152, -0.026, 0.052] }],
      ],
    },
    body: [
      [0, {}],
      [0.55, { hy: 17, hr: 4, hp: -1, gy: -12 }],
      [1.2, { hy: 18, hr: 5, hp: -2, gy: -13, smileR: 0.2 }],
      [2.2, {}],
    ],
  },
  chin: {
    length: 2.3,
    r: {
      from: 'head',
      there: 0.62,
      back: 1.4,
      keys: [
        [0, { at: [-0.12, -0.14, 0.2], fingers: [0.52, 0.8, -0.2], back: [-0.42, 0.25, 0.86], curl: 0.4, grip: 0.3 }],
        [0.62, { at: [-0.072, -0.082, 0.158], grip: 0.5 }],
        [1.2, { at: [-0.066, -0.1, 0.162], grip: 0.75 }],
        [1.4, { at: [-0.07, -0.115, 0.172] }],
      ],
    },
    body: [
      [0, {}],
      [0.6, { hp: -6, hy: 5, squint: 0.2 }],
      [1.3, { hp: -7, hy: -5, squint: 0.25, tight: 0.2 }],
      [2.3, {}],
    ],
  },
  gloves: {
    length: 3.2,
    r: {
      from: 'chest',
      there: 0.7,
      back: 2.3,
      keys: [
        [0, { at: [-0.13, -0.06, 0.22], fingers: [0.2, 0.62, 0.7], back: [-0.2, 0.76, -0.6], curl: 0.3, grip: 0 }],
        [0.7, { at: [-0.115, -0.03, 0.25], fingers: [0.24, 0.86, 0.45], back: [-0.3, -0.3, 0.88], curl: 0.1 }],
        [1.1, { curl: 0.66 }],
        [1.5, { at: [-0.115, -0.03, 0.25], curl: 0.06 }],
        [2.3, { at: [-0.12, -0.04, 0.25], curl: 0.2 }],
      ],
    },
    l: {
      from: 'chest',
      there: 0.9,
      back: 2.2,
      keys: [
        [0, { at: [0.12, -0.08, 0.2], fingers: [-0.3, 0.7, 0.6], back: [0.3, 0.6, -0.7], curl: 0.3, grip: 0 }],
        [0.9, { at: [0.1, -0.05, 0.25], fingers: [-0.24, 0.86, 0.45], back: [0.3, -0.3, 0.88], curl: 0.12 }],
        [1.35, { curl: 0.6 }],
        [1.75, { at: [0.1, -0.05, 0.25], curl: 0.08 }],
        [2.2, { at: [0.11, -0.06, 0.25] }],
      ],
    },
    body: [
      [0, {}],
      [0.55, { hp: 14, gp: 8, hy: -5, lid: 0.06 }],
      [1.9, { hp: 14, gp: 8, hy: 4, lid: 0.06 }],
      [2.5, { hp: -1, smileR: 0.25 }],
      [3.2, {}],
    ],
  },
  pin: {
    length: 2.2,
    r: {
      from: 'chest',
      there: 0.58,
      back: 1.3,
      keys: [
        [0, { at: [-0.06, 0.02, 0.21], fingers: [0.8, 0.5, -0.2], back: [-0.2, 0.2, 0.95], curl: 0.32, grip: 0.4 }],
        [0.58, { at: [-0.008, 0.075, 0.156], grip: 0.8 }],
        [1.0, { at: [-0.008, 0.066, 0.156] }],
        [1.3, { at: [-0.014, 0.062, 0.17], grip: 0.5 }],
      ],
    },
    body: [
      [0, {}],
      [0.45, { hp: 15, hy: 9, gp: 8, gy: 5, lid: 0.06 }],
      [1.1, { hp: 15, hy: 9, gp: 8, gy: 5, lid: 0.06 }],
      [1.6, { hp: -2, smileR: 0.22, shrug: 1 }],
      [2.2, {}],
    ],
  },
  scarf: {
    length: 2.5,
    r: {
      from: 'chest',
      there: 0.64,
      back: 1.6,
      keys: [
        [0, { at: [-0.12, 0.12, 0.22], fingers: [0.66, 0.72, -0.2], back: [-0.35, 0.2, 0.92], curl: 0.22, grip: 0.3 }],
        [0.64, { at: [-0.075, 0.145, 0.19] }],
        [1.4, { at: [-0.06, 0.075, 0.185] }],
        [1.6, { at: [-0.07, 0.05, 0.2] }],
      ],
    },
    body: [
      [0, {}],
      [0.55, { hp: -3, hy: 9, hr: 2 }],
      [1.3, { hp: -1, hy: -8, hr: -2, lid: 0.05 }],
      [1.8, { hy: -2, smileL: 0.3, smileR: 0.26 }],
      [2.5, {}],
    ],
  },
  hair: {
    length: 2,
    body: [
      [0, {}],
      [0.45, { hy: 15, hp: -3, hr: 2, gy: -11 }],
      [1.05, { hy: -13, hp: -3, hr: -2, gy: 10 }],
      [1.5, { hy: -2, smileR: 0.2 }],
      [2, {}],
    ],
  },
  skin: {
    length: 1.5,
    body: [[0, {}], [0.4, { hp: -4, hy: 5 }], [0.9, { hp: -3, hy: -3, smileR: 0.12 }], [1.5, {}]],
  },
  hello: {
    length: 1.9,
    body: [
      [0, {}],
      [0.3, { hp: -3, browUpL: 0.3, browUpR: 0.3 }],
      [0.65, { hp: 7, smileL: 0.3, smileR: 0.35, lid: 0.15 }],
      [1.1, { hp: -1, smileL: 0.3, smileR: 0.35 }],
      [1.9, {}],
    ],
  },
} // biome-ignore format: one key a line reads as a timeline

export type ActName = EmoteName | TableEmote | Notice
export const actOf = (name: ActName): Act => (name in ACTS ? ACTS[name as keyof typeof ACTS] : NOTICES[name as Notice]) // biome-ignore format: one thing

/** Something begun at a moment, and left off at another if something else was asked for before it was done. */
export interface Doing {
  name: ActName
  at: number
  until?: number
  seated?: boolean
}
/** Seconds to leave off one thing for another. */
export const LEAVES = 0.42

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}

/** A short ease at either end leaves most of the journey for a steady hand. */
function travel(value: number): number {
  const t = Math.min(1, Math.max(0, value))
  const edge = 0.14
  if (t < edge) return (t * t) / (2 * edge * (1 - edge))
  if (t > 1 - edge) return 1 - travel(1 - t)
  return (t - edge / 2) / (1 - edge)
}

/** One number through its keys, held before the first of them and after the last, with nothing overshot. */
export function through(keys: readonly (readonly [number, number])[], t: number): number {
  const last = keys.length - 1
  const time = (k: number) => keys[Math.min(last, Math.max(0, k))]?.[0] ?? 0
  const value = (k: number) => keys[Math.min(last, Math.max(0, k))]?.[1] ?? 0
  if (t <= time(0)) return value(0)
  if (t >= time(last)) return value(last)
  let i = 0
  while (i < last - 1 && t >= time(i + 1)) i++
  const slope = (k: number) => (value(k + 1) - value(k)) / Math.max(1e-6, time(k + 1) - time(k))
  const tangent = (k: number) => {
    if (k <= 0 || k >= last) return 0
    const [a, b] = [slope(k - 1), slope(k)]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const h = time(i + 1) - time(i)
  const s = (t - time(i)) / h
  return (
    (2 * s ** 3 - 3 * s * s + 1) * value(i) +
    (s ** 3 - 2 * s * s + s) * h * tangent(i) +
    (3 * s * s - 2 * s ** 3) * value(i + 1) +
    (s ** 3 - s * s) * h * tangent(i + 1)
  )
}

const tracks = new WeakMap<HandKeys, Map<string, (readonly [number, number])[]>>()
/** Each number of a hand has a line of its own, through only the keys that say anything about it. */
function handAt(keys: HandKeys, t: number): Hold {
  let lines = tracks.get(keys)
  if (lines === undefined) {
    lines = new Map()
    for (const [time, hold] of keys)
      for (const [name, value] of Object.entries(hold))
        for (const [k, number] of (typeof value === 'number' ? [value] : [...value]).entries()) {
          const line = lines.get(`${name}${k}`) ?? []
          lines.set(`${name}${k}`, line)
          line.push([time, number])
        }
    tracks.set(keys, lines)
  }
  const read = (name: string) => through(lines.get(name) ?? [[0, 0]], t)
  const three = (name: string): Triple => [read(`${name}0`), read(`${name}1`), read(`${name}2`)]
  return {
    at: three('at'),
    fingers: three('fingers'),
    back: three('back'),
    curl: read('curl0'),
    grip: read('grip0'),
    point: read('point0'),
    thumb: read('thumb0'),
    touch: read('touch0'),
    drawn: read('drawn0'),
    ...(lines.has('wrist0') ? { wrist: three('wrist') } : {}),
  }
}

export interface Now {
  name: ActName
  /** Seconds into it, and how much of it there is: less than all while it is being left off. */
  t: number
  share: number
  act: Act
  seated: boolean
  hands: { side: 'l' | 'r'; from: 'chest' | 'head'; w: number; hold: Hold }[]
}

/** Everything being done at a moment, the last begun last. */
export function doingAt(doing: readonly Doing[], now: number): Now[] {
  return doing.flatMap(({ name, at, until, seated }) => {
    const act = actOf(name)
    const t = (seated && until !== undefined ? Math.min(now, until) : now) - at
    const share =
      until === undefined
        ? 1
        : 1 - (seated ? travel((now - until) / 0.3) : ease((now - until) / LEAVES))
    if (t < 0 || t >= act.length || share <= 0) return []
    const hands = (['l', 'r'] as const).flatMap((side) => {
      const hand = act[side]
      if (hand === undefined) return []
      if (seated && name === 'bow' && side === 'l') return []
      // Off its hip or its thigh, and away again over what is left of it.
      const move = seated ? travel : ease
      const w = move(t / hand.there) * (1 - move((t - hand.back) / (act.length - hand.back))) * share // biome-ignore format: one sum
      return w <= 0 ? [] : [{ side, from: hand.from, w, hold: handAt(hand.keys, t) }]
    })
    return [{ name, t, share, act, hands, seated: seated === true }]
  })
}

/** Begins something, and leaves off whatever else was being done. What is long over is forgotten. */
export function begin(doing: readonly Doing[], name: ActName, now: number): Doing[] {
  const still = doing
    .filter((one) => now - one.at < actOf(one.name).length && (one.until ?? now) > now - LEAVES)
    .map((one) => (one.until === undefined ? { ...one, until: now } : one))
  return [...still, { name, at: now }]
}

/** Whether a small thing may interrupt: never a set piece, and not the same thing twice in a breath. */
export function minds(doing: readonly Doing[], name: Notice, now: number): boolean {
  const on = doing.findLast((one) => one.until === undefined)
  if (on === undefined || now - on.at >= actOf(on.name).length) return true
  if (on.name in ACTS) return false
  return on.name !== name || now - on.at > actOf(name).length * 0.7
}

/** How far round the step has been turned by what is being done, in radians. */
export const roundAt = (now: readonly Now[]): number =>
  now.reduce((sum, { act, t }) => sum + (act.round === undefined ? 0 : through(act.round, t) * Math.PI * 2), 0) // biome-ignore format: one sum

export type BodyPose = Partial<Pose>
