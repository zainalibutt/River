/**
 * The conductor's gloves, as shapes that take hold of things.
 *
 * A pose can only close a whole hand at once. A card is held by two fingertips and a deck by five,
 * so here every joint has its own angle, and what is held has a fixed place in the hand that holds
 * it: the hand is worked out from the card or the card from the hand, and neither can drift.
 *
 * Everything is in the conductor's own frame: across to his left, up, and out over the table.
 */

export type V3 = readonly [x: number, y: number, z: number]
export type Q4 = readonly [x: number, y: number, z: number, w: number]
/** A place and a way of being turned. */
export interface Frame {
  p: V3
  q: Q4
}
export type Side = 'l' | 'r'

const RAD = Math.PI / 180

export const turn = (a: Q4, b: Q4): Q4 => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
export const undo = (q: Q4): Q4 => [-q[0], -q[1], -q[2], q[3]]
export const turned = (q: Q4, v: V3): V3 => {
  const [x, y, z, w] = q
  const tx = 2 * (y * v[2] - z * v[1])
  const ty = 2 * (z * v[0] - x * v[2])
  const tz = 2 * (x * v[1] - y * v[0])
  return [
    v[0] + w * tx + y * tz - z * ty,
    v[1] + w * ty + z * tx - x * tz,
    v[2] + w * tz + x * ty - y * tx,
  ]
}
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const mixed = (a: V3, b: V3, k: number): V3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
]
/** A place given in a frame, in the frame that one is given in. */
export const within = (frame: Frame, v: V3): V3 => add(frame.p, turned(frame.q, v))
export const times = (a: Frame, b: Frame): Frame => ({ p: within(a, b.p), q: turn(a.q, b.q) })
export const inverse = (a: Frame): Frame => {
  const q = undo(a.q)
  const p = turned(q, a.p)
  return { p: [-p[0], -p[1], -p[2]], q }
}
/** Turned about the upright first, then nodded, then rolled: degrees. */
export const facing = (yaw: number, pitch = 0, roll = 0): Q4 => {
  const [y, x, z] = [(yaw * RAD) / 2, (pitch * RAD) / 2, (roll * RAD) / 2]
  return turn(turn([0, Math.sin(y), 0, Math.cos(y)], [Math.sin(x), 0, 0, Math.cos(x)]), [
    0,
    0,
    Math.sin(z),
    Math.cos(z),
  ])
}
/** The same three angles back again. */
export const angles = (q: Q4): [yaw: number, pitch: number, roll: number] => {
  const [x, y, z, w] = q
  const nod = Math.max(-1, Math.min(1, 2 * (w * x - y * z)))
  return [
    Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) / RAD,
    Math.asin(nod) / RAD,
    Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) / RAD,
  ]
}
export const slerp = (a: Q4, b: Q4, k: number): Q4 => {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const sign = dot < 0 ? -1 : 1
  dot *= sign
  const far = Math.acos(Math.min(1, dot))
  const s = Math.sin(far)
  const [u, v] = s < 1e-5 ? [1 - k, k] : [Math.sin((1 - k) * far) / s, Math.sin(k * far) / s]
  const out = a.map((x, i) => x * u + (b[i] ?? 0) * sign * v) as unknown as Q4
  const long = Math.hypot(...out)
  return out.map((x) => x / long) as unknown as Q4
}
export const between = (a: Frame, b: Frame, k: number): Frame => ({
  p: mixed(a.p, b.p, k),
  q: slerp(a.q, b.q, k),
})

/**
 * A hand's own axes are x toward the right hand's thumb (away from the left one's), y out of its back
 * and z along its fingers. The left is the right one in a mirror, so one set of numbers does for both.
 */
export const mirroredFrame = ({ p, q }: Frame): Frame => ({
  p: [-p[0], p[1], p[2]],
  q: [q[0], -q[1], -q[2], q[3]],
})

/**
 * A hand's shape: for each finger how far it is spread and how far each joint is bent, then for the
 * thumb how far it is swung round, bent and rolled at its root, swung and bent at its middle, and bent
 * at its tip. In degrees, and the same for either hand.
 */
export type Grip = readonly number[]
export const JOINTS = 22

/** A hand's place on what it holds, and its shape there. The place is in the held thing's own frame. */
export interface Hold {
  at: Frame
  grip: Grip
}
const hold = (p: V3, q: Q4, ...grip: readonly (readonly number[])[]): Hold => ({
  at: { p, q },
  grip: grip.flat(),
})

/**
 * The holds. Each was found by closing the glove's own mesh round the thing until every pad that should
 * touch it did and no part of the hand was inside it, so they are measurements and not to be rounded.
 *
 * A pack lies with its long side ahead, its middle at the origin; `LYING` holds are for one turned to lie
 * along the rail, whose long side is across.
 */
/** The dealing hold: the pack along the left palm, three fingers up its far side, one round the front, the thumb on top. */
export const DEALING: Hold = hold(
  [0.074314, -0.0355, -0.066913], [0.406737, 0, -0.913545, 0],
  [-0.5, -21.5, 17.3, 34.5], [-8.5, -14.8, 10.8, 42], [-6.5, -14.3, 25, 39.5], [-3.8, -8, 13.5, 21.2],
  [-13.6, 10.2, -25.4, 1.1, 26, -44],
) // biome-ignore format: a finger at a time
/** The same with a third of the pack gone, its bottom where it was. */
export const DEALT_LOW: Hold = hold(
  [0.074314, -0.0322, -0.066913], [0.406737, 0, -0.913545, 0],
  [-4.3, -20.8, 13.5, 31.8], [-8, -26.3, 28.9, 26.8], [-6.5, -19.8, 30.6, 41.6], [1, -18.6, 27.5, 17.1],
  [-26.4, 16.8, -5.4, 3.5, 19.7, -44.5],
) // biome-ignore format: a finger at a time
/** And open under it, about to take it or having just given it up. */
export const OFFERED: Hold = hold(
  [0.074314, -0.0355, -0.066913], [0.406737, 0, -0.913545, 0],
  [10.1, 0.7, 7, 7.9], [1.5, -4.2, 3.4, 8.2], [-3, -0.5, 11.4, 8], [-9, 0, 12.5, 7.5],
  [-40.2, -14.4, -26.5, -2.8, -6.8, 4.3],
) // biome-ignore format: a finger at a time
/** Closing on it once it is there: out past the side of it first, and then up. */
export const CLOSING: readonly Grip[] = [
  [11.6, 0.7, 7, 7.9, 1.5, -4.2, 3.4, 8.2, -4.5, -2, 9.9, 8, -9, 0, 12.5, 7.5, 1.8, -2.4, -20.5, 10.7, -8.3, 5.8],
  [13.1, 0.7, 2.5, 7.9, 1.5, -14.7, 1.9, 8.2, -9, -0.5, 11.4, 8, -12, -1.5, 11, 7.5, -26, 64, -27.5, 12, 9, -7],
  [2.7, -14.8, 14.2, 26.5, -5.5, -16.1, 8.6, 31.9, -5.4, -10.2, 20.9, 30, -5.4, -5.6, 13.2, 17.1, -29.5, 50, -25, 0, 8, -18],
] // biome-ignore format: a moment at a time
/** And letting go of it again, once it has been taken by its other end. */
export const LETTING: readonly Grip[] = [
  [-3.3, -21, 14.5, 32.5, -8.1, -23.3, 24.1, 30.8, -6.5, -18.4, 29.1, 41, -0.3, -15.8, 23.8, 18.2, -28, 62, -25, 0, 9.5, -15],
  [7.4, -3.6, 8.5, 12.8, -0.4, -8, 7.5, 12.7, -3.7, -4.1, 14.9, 14.6, -7.3, -3.2, 14.8, 9.6, -5, 64, -20, 22.5, 0, -17.5],
] // biome-ignore format: a moment at a time
/** One card by its far right corner, thumb over and finger under. In the card's own frame. */
export const PINCH: Hold = hold(
  [-0.079843, 0.06111, -0.050177], [0.136671, 0.013997, 0.208825, 0.968255],
  [-8.5, -8, 61.9, 3.6], [1, 25, 62, 40], [0, 35, 75, 45], [0, 40, 80, 45],
  [-24.5, 2.2, -4.8, 3, 30, -21.8],
) // biome-ignore format: a finger at a time
/** Where the top card has been pushed to, from square on the pack. */
export const PUSHED: V3 = [-0.014, 0, 0.008]
/** A whole pack or a part of one from above, by its long sides. */
export const CARRY: Hold = hold(
  [-0.08522, 0.075587, -0.044645], [0.160297, 0.395113, -0.024209, 0.904215],
  [-18.5, -22, 4, 29.5], [-11.5, -41.5, 73.7, -23.5], [-6.5, -31.1, 59.8, 14.2], [10, -17.4, 41.2, 4.9],
  [3.6, -3.3, -15.3, 2.4, 14.3, 49.5],
) // biome-ignore format: a finger at a time
/** Half a pack for a riffle, the thumb under its inner corner and that corner lifted. */
export const RIFFLE: Hold = hold(
  [-0.046931, 0.063307, -0.082711], [0.075068, 0.033391, 0.135689, 0.987339],
  [-13.5, -11.8, 27.8, 20.3], [-5.5, -25.3, 54, 26], [0.5, -28.5, 54, 16.2], [6.3, -10.6, 17.6, 31],
  [28.5, 49.5, 1.9, -21.1, 6.2, -23.5],
) // biome-ignore format: a finger at a time
/** The outer end of a pack, to square it, bend it or lift it. */
export const ENDS: Hold = hold(
  [-0.068239, 0.070627, -0.075739], [0.162823, 0.163212, 0.023779, 0.972772],
  [-14, -39.5, 41.1, 21], [-11.3, -36.2, 44.9, 51.7], [-9, -40.8, 62.5, 12.2], [11, -14, 40, 25],
  [6.4, 63.6, -30.2, -55.4, -15.5, -39.6],
) // biome-ignore format: a finger at a time
/** Fingertips on the back of a card lying on the felt. */
export const RESTING: Hold = hold(
  [-0.008159, 0.073272, -0.12117], [0.121702, -0.006378, 0.051946, 0.991186],
  [-6, -25, 27.5, 28.6], [-5, -39.5, 64.7, -13.3], [-1.5, -33, 41, 15], [3, -14, 24, -16],
  [-10, 5, 0, 0, 5, 5],
) // biome-ignore format: a finger at a time
/** Under the near edge of cards that stand off the felt on their far one: given for a tilt of `SCOOPED`. */
export const SCOOP: Hold = hold(
  [-0.13831, 0.090251, -0.100662], [0.218561, -0.048966, 0.544064, 0.808596],
  [-3, -1.2, 34.6, 11.7], [15, 7.5, 58, 37], [0, 30, 50, 30], [0, 32, 50, 30],
  [-37.5, 8.2, -9.8, 23.5, 6.5, 7.2],
) // biome-ignore format: a finger at a time
export const SCOOPED = 40
/** Its edge just off the felt, and a finger going in under it: for a tilt of `EASED`. */
export const EASE: Hold = hold(
  [-0.157462, 0.091439, -0.072302], [0.148123, 0.148894, 0.148894, 0.966292],
  [-12.5, 33.8, 5.4, 22.6], [0, 25, 50, 28], [0, 35, 60, 35], [0, 40, 65, 38],
  [-50, 20.9, -26.2, 37, -16.9, 3.1],
) // biome-ignore format: a finger at a time
export const EASED = 13

/** The same hold in the other hand. */
export const mirrored = ({ at, grip }: Hold): Hold => ({ at: mirroredFrame(at), grip })
/**
 * Opened a little: about to close on it, or having let go. Knuckles and middle joints straighten, and
 * the thumb goes the way that is off the thing: back from the side of a pack, or up from the top of a card.
 */
export const opened = (grip: Grip, by = 1, pinched = false): Grip =>
  grip.map((angle, i) => {
    if (i === 16) return angle + (pinched ? 7 : 12) * by
    if (i === 17) return angle + (pinched ? -8 : 9) * by
    const joint = i < 16 ? i % 4 : 0
    return angle - (joint === 1 ? 9 : joint === 2 ? 10 : 0) * by
  })
/** The thumb alone swung out from under what it is lifting. */
export const thumbOut = (grip: Grip, by = 1): Grip =>
  grip.map((angle, i) => angle + (i === 16 ? 14 : i === 17 ? 6 : 0) * by)
export const blend = (a: Grip, b: Grip, k: number): Grip =>
  a.map((x, i) => x + ((b[i] ?? 0) - x) * k)

/** How each hand lies at rest: where its wrist is, and the way its own axes stand in the sitter's. */
export const AT_REST: Readonly<Record<Side, Frame>> = {
  l: { p: [0.165, 0.842, 0.43], q: [0.055259, -0.104578, -0.059032, 0.991224] },
  r: { p: [-0.165, 0.842, 0.43], q: [0.055259, 0.104578, 0.059032, 0.991224] },
}
const RESTS = { l: undo(AT_REST.l.q), r: undo(AT_REST.r.q) }

/** A hand's place as a pose has it: offsets from where it rests, and three angles. */
export function channelsOf(side: Side, { p, q }: Frame): readonly number[] {
  const rest = AT_REST[side].p
  const [yaw, pitch, roll] = angles(turn(RESTS[side], q))
  // Each hand turns over by way of its thumb.
  const over = side === 'l' ? (roll > 90 ? roll - 360 : roll) : roll < -90 ? roll + 360 : roll
  return [p[0] - rest[0], p[1] - rest[1], p[2] - rest[2], yaw, pitch, over]
}
export function frameOf(side: Side, at: readonly number[]): Frame {
  const rest = AT_REST[side]
  const [x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0] = at
  return {
    p: [rest.p[0] + x, rest.p[1] + y, rest.p[2] + z],
    q: turn(rest.q, facing(yaw, pitch, roll)),
  }
}

const about = (side: Side, local: Q4): Q4 => turn(turn(AT_REST[side].q, local), RESTS[side])
/** How far each of a hand's fifteen joints is turned, as its bones want it: the thumb's three last. */
export function jointsOf(side: Side, grip: Grip): Q4[] {
  const m = side === 'r' ? 1 : -1
  const g = (i: number) => grip[i] ?? 0
  const out: Q4[] = []
  for (let f = 0; f < 4; f++)
    out.push(
      about(side, facing(m * g(f * 4), g(f * 4 + 1))),
      about(side, facing(0, g(f * 4 + 2))),
      about(side, facing(0, g(f * 4 + 3))),
    )
  out.push(
    about(side, facing(m * g(16), g(17), m * g(18))),
    about(side, facing(m * g(19), g(20))),
    about(side, facing(0, g(21))),
  )
  return out
}
