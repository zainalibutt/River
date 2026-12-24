/**
 * The Argument, taken up off the felt and shown off: twice round the finger and into the hand, its
 * cylinder run past the thumb, turned over, thrown and caught, once round the other way, and put back.
 *
 * All that is said here is where the hand goes and how far round the finger the piece has gone. What is
 * in a hand is hung from that hand, wherever the arm has really got it to: see keepsake-carry.ts.
 */

import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

export const INSPECT = 8.2

const RAD = Math.PI / 180
const TAU = Math.PI * 2
const ease = MathUtils.smoothstep

/** From the piece as it is made (barrel x, top y) to a hand whose thumb is x, whose back is y and whose fingers are z. */
export const IN_HAND = new Quaternion(-0.5, -0.5, -0.5, 0.5)
/** How it lies on the rail, on its left side with the grip to its owner's hand. */
const LYING = { yaw: -60, pitch: 0, roll: 0 }
const facing = (yaw: number, pitch: number, roll: number) =>
  new Quaternion().setFromEuler(new Euler(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'))
export const AT_REST = facing(LYING.yaw, LYING.pitch, LYING.roll).multiply(IN_HAND)

/** When the hand has it, and when it lets go. */
const [TAKEN, LEFT] = [0.55, 7.45] as const
// Held up across its owner for the tricks, then stood on end to show its other side.
/** Which way the hand goes, and where the guard goes from where it lies: to its owner's left, up, and away. */
const WAY = [
  [0.5, LYING.yaw, 0, 0, 0, 0, 0],
  [1.2, 40, -16, 80, 0.13, 0.4, -0.14],
  [2.35, 40, -16, 80, 0.13, 0.4, -0.14],
  [2.8, 36, -30, 72, 0.13, 0.43, -0.14],
  [3.7, 36, -30, 72, 0.13, 0.43, -0.14],
  [4.35, -14, -52, 36, 0.1, 0.44, -0.12],
  [4.9, -10, -48, 36, 0.1, 0.44, -0.12],
  [5.3, 40, -10, 80, 0.12, 0.38, -0.12],
  [5.46, 40, -4, 80, 0.12, 0.35, -0.12],
  [5.66, 40, -26, 80, 0.12, 0.41, -0.12],
  [6.02, 40, -12, 80, 0.12, 0.38, -0.12],
  [6.16, 40, -10, 80, 0.12, 0.355, -0.12],
  [6.6, 40, -14, 80, 0.12, 0.38, -0.12],
  [7.35, LYING.yaw, 0, 0, 0, 0, 0],
] as const
/** Eased from one of those to the next. */
function way(t: number): readonly [number, number, number, number, number, number] {
  const i = WAY.findIndex(([at]) => t <= at)
  const [from, to] = [WAY[Math.max(0, i - 1)] ?? WAY[0], WAY[i] ?? WAY[WAY.length - 1] ?? WAY[0]]
  const k = from === to ? 1 : ease(t, from[0], to[0])
  const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map((n) =>
    MathUtils.lerp(from[n] ?? 0, to[n] ?? 0, k),
  ) as [number, number, number, number, number, number]
  return [a, b, c, d, e, f]
}
/** Thrown at the first, caught at the second, and how high it goes. */
const [THROWN, CAUGHT, HIGH] = [5.62, 6.1, 0.15] as const

export interface Inspecting {
  /** The hand: yaw, pitch and roll in degrees, and where the guard is to be, from where it lies. */
  aim: readonly [yaw: number, pitch: number, roll: number]
  finger: Vector3
  /** How far the piece is the hand's and not the felt's. */
  held: number
  /** How far round the finger it has gone, in radians, and how high over the hand it has been thrown. */
  round: number
  thrown: number
  /** How far the fingers are closed on it, and whether the first has straightened to let it go. */
  grip: number
  loose: number
  /** The cylinder, in turns, how far the thumb is on it, and the hammer, from 0 down to 1 back. */
  cylinder: number
  thumb: number
  cocked: number
  near: number
  /** Where the piece has got to, from where it lay: worked out from the hand. */
  at: Vector3
  turned: Quaternion
}

/** Quick to start and slow to stop, as a wheel is that has been flicked. */
const flicked = (x: number) => 1 - (1 - MathUtils.clamp(x, 0, 1)) ** 3

export function inspecting(t: number): Inspecting {
  // Off at speed and caught at speed: the hand goes with it a little at either end.
  const forward = MathUtils.clamp((t - 1.32) / 0.92, 0, 1)
  const back = MathUtils.clamp((t - 6.18) / 0.5, 0, 1)
  const air = MathUtils.clamp((t - THROWN) / (CAUGHT - THROWN), 0, 1)
  const spin = (x: number) => MathUtils.lerp(x, ease(x, 0, 1), 0.55)
  const open =
    ease(t, 1.16, 1.32) * (1 - ease(t, 2.14, 2.3)) +
    ease(t, THROWN - 0.1, THROWN) * (1 - ease(t, CAUGHT + 0.42, CAUGHT + 0.62))
  const [yaw, pitch, roll, x, y, z] = way(t)
  return {
    aim: [yaw, pitch, roll],
    finger: new Vector3(x, y, z),
    held: ease(t, TAKEN - 0.1, TAKEN + 0.05) * (1 - ease(t, LEFT - 0.08, LEFT + 0.05)),
    round: -TAU * 2 * spin(forward) + TAU * air + TAU * spin(back),
    thrown: 4 * HIGH * air * (1 - air),
    grip: ease(t, 0.38, 0.62) * (1 - ease(t, 7.36, 7.56)) * (1 - open),
    loose: ease(t, THROWN - 0.05, THROWN + 0.04) * (1 - ease(t, CAUGHT - 0.1, CAUGHT)),
    cylinder: 2.5 * flicked((t - 2.95) / 0.95),
    thumb: ease(t, 2.72, 2.92) * (1 - ease(t, 3.0, 3.2)),
    cocked: ease(t, 4.35, 4.5) * (1 - ease(t, 4.78, 4.84)),
    near: ease(t, 0.35, 1.5) * (1 - ease(t, 6.7, 7.9)),
    at: new Vector3(),
    turned: AT_REST.clone(),
  }
}

/** What is heard of it, and when. */
export type Knock = 'ratchet' | 'hammer' | 'down'
export const KNOCKS: readonly (readonly [at: number, what: Knock, loud: number])[] = [
  // One for each chamber that goes by, further and further apart.
  ...Array.from({ length: 15 }, (_, i) => [2.95 + 0.95 * (1 - (1 - (i + 0.5) / 15) ** (1 / 3)), 'ratchet', 0.2 - i * 0.007] as const), // biome-ignore format: one row
  [4.46, 'hammer', 0.3],
  [4.83, 'hammer', 0.2],
  [7.4, 'down', 0.4],
]
