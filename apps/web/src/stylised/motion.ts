/**
 * How a seated player moves, as numbers.
 *
 * A pose is a flat record of channels and a gesture is a few keys on those channels, all of
 * them offsets from the resting pose that begin and end at zero. So gestures add, overlap and
 * mirror without a blend tree, and the whole performance is a function of time: the lab can
 * pause it, scrub it or run it backwards and always see the same frame.
 *
 * Nothing here knows a card. The only inputs are what every player at the table can already
 * see - who acted, what they did, who won - so a body can never give away a hand.
 */

/** Right hand, left hand: x across, y up, z over the table, in metres; pitch, yaw, roll in
 * degrees about the hand itself; c curls the fingers and g pinches thumb to fingers. */
const CHANNELS = [
  'rx', 'ry', 'rz', 'rp', 'rw', 'rr', 'rc', 'rg',
  'lx', 'ly', 'lz', 'lp', 'lw', 'lr', 'lc', 'lg',
  // How far each hand is resting on their own face, and so goes where the head goes.
  'rh', 'lh',
  // Trunk and head, in degrees. Positive leans in, turns to the sitter's left, looks down.
  'lean', 'twist', 'tilt', 'shrug', 'hy', 'hp', 'hr', 'gy', 'gp',
  // Face: lid 1 is shut, the rest are expression weights.
  'lid', 'smileL', 'smileR', 'frown', 'tight', 'browUpL', 'browUpR', 'furrow', 'open', 'part', 'pucker', 'squint',
  // How far the player's own cards are lifted off the felt to be read by them alone.
  'peel',
  // How far the right arm is given to a drink or a cigar, wherever that is; how far the hand has closed on it.
  'reach', 'hold',
  // Where that has got to: up from the rail and out in front, to the lips, and tipped or drawn on.
  'lift', 'near', 'tip',
  // The left hand does what the right would have, because the right is full.
  'left',
  // The weight on one side of the seat or the other, in metres to the sitter's left.
  'shift',
  // How far the right fingers are drumming, and where in the roll of them they are.
  'drum', 'roll',
  // How far out of the chair: 0 sits, 1 stands.
  'rise',
  // How far the hands and the weight have gone to the rail, and how far the feet have stepped back.
  'plant', 'step',
  // How far in the chair is drawn from where chairs stand, in metres, so that the elbows have room to bend.
  'drawn',
  // How far the hands are on work that was measured out for them, and are left exactly as they are put.
  'sure',
  // How much of the hand's last opening or closing the little finger has still to do.
  'rf', 'lf',
  // The chest, from -1 empty to 1 full.
  'swell',
] as const // biome-ignore format: grouped by limb

export type Channel = (typeof CHANNELS)[number]
export type Pose = Record<Channel, number>
export type Keys = readonly (readonly [time: number, values: Partial<Pose>])[]

export type GestureName =
  | 'peek' | 'check' | 'bet' | 'fold' | 'allin' | 'win' | 'winBig' | 'lose' | 'bust'
  | 'think' | 'riffle' | 'nod' | 'reveal' | 'greet' | 'cuffs' | 'glasses' | 'stretch'
  | 'laugh' | 'chat' | 'listen' | 'scoff' | 'sip' | 'draw' | 'wince' | 'betBig' | 'drum' | 'watch'
  | 'deal' | 'burn' | 'sweep' | 'pushL' | 'pushR' | 'yieldL' | 'yieldR' | 'shyL' | 'shyR' | 'shuffle' // biome-ignore format: list

/** When a hand is on an object, so props and fingers move as one thing. Seconds. */
export const CONTACT = {
  bet: { grip: 0.4, release: 0.84 },
  betBig: { grip: 0.7, release: 1.36 },
  allin: { grip: 0.92, release: 1.74 },
  fold: { grip: 0.42, release: 0.78 },
  reveal: { grip: 0.45, release: 1.0 },
  win: { grip: 0.95, release: 1.85 },
} as const

const both = (values: Partial<Pose>): Partial<Pose> => {
  // Mirror what the right hand does onto the left.
  const out: Partial<Pose> = { ...values }
  const flip: readonly [Channel, Channel, number][] = [
    ['rx', 'lx', -1], ['ry', 'ly', 1], ['rz', 'lz', 1], ['rp', 'lp', 1],
    ['rw', 'lw', -1], ['rr', 'lr', -1], ['rc', 'lc', 1], ['rg', 'lg', 1],
  ] // biome-ignore format: table
  for (const [from, to, sign] of flip) {
    const value = values[from]
    if (value !== undefined) out[to] = value * sign
  }
  return out
}

const smile = (amount: number): Partial<Pose> => ({ smileL: amount, smileR: amount })
const brows = (amount: number): Partial<Pose> => ({ browUpL: amount, browUpR: amount })

export const GESTURES: Record<GestureName, Keys> = {
  // Both hands close round the cards, the near edge comes up, and only the eyes go down to it.
  peek: [
    [0, {}],
    [0.55, { rx: 0.085, rz: 0.06, ry: -0.005, rp: 4, rw: 10, rg: 0.5, lx: -0.075, lz: 0.085, ly: 0.012, lp: -6, lw: 14, lr: -24, lc: 0.2, lean: 5, hp: 12, gp: 12, peel: 0 }],
    [0.85, { rx: 0.085, rz: 0.055, ry: 0.004, rp: -9, rw: 10, rg: 0.8, lx: -0.075, lz: 0.085, ly: 0.014, lp: -6, lw: 14, lr: -26, lc: 0.25, lean: 7, hp: 17, gp: 17, lid: 0.12, peel: 1 }],
    [1.75, { rx: 0.085, rz: 0.055, ry: 0.004, rp: -10, rw: 10, rg: 0.8, lx: -0.075, lz: 0.085, ly: 0.014, lp: -6, lw: 14, lr: -26, lc: 0.25, lean: 5, hp: 14, gp: 16, lid: 0.1, peel: 1 }],
    [2.05, { rx: 0.08, rz: 0.06, ry: -0.004, rp: 4, rg: 0.5, lx: -0.06, lz: 0.07, ly: 0.012, lr: -14, lean: 4, hp: 6, gp: 4, peel: 0 }],
    [2.65, {}],
  ],
  // Two raps of the knuckles.
  check: [
    [0, {}],
    [0.28, { rx: 0.03, ry: 0.07, rz: 0.12, rc: 0.75, rp: -12, hp: 3, lean: 2 }],
    [0.4, { rx: 0.03, ry: -0.012, rz: 0.14, rc: 0.8, rp: 14, hp: 5, lean: 3 }],
    [0.54, { rx: 0.03, ry: 0.048, rz: 0.14, rc: 0.8, rp: -8, hp: 3, lean: 3 }],
    [0.66, { rx: 0.03, ry: -0.012, rz: 0.145, rc: 0.8, rp: 14, hp: 5, lean: 3 }],
    [0.86, { rx: 0.02, ry: 0.03, rz: 0.09, rc: 0.5, hp: 1, lean: 1 }],
    [1.25, {}],
  ],
  // An open palm set behind the chips, and one push: the eyes drop first, the back follows the hand,
  // and the head is the last thing home.
  bet: [
    [0, {}],
    [0.2, { rx: 0.01, ry: 0.06, rz: 0.0, rp: -24, rc: 0.12, hp: 5, gp: 10, gy: -6, lean: 1, shift: -0.006 }],
    [0.4, { rx: 0.01, ry: 0.04, rz: 0.02, rp: -56, rw: 4, rc: 0.1, hp: 8, gp: 10, gy: -6, lean: 2, shift: -0.01 }],
    [0.84, { rx: 0.07, ry: 0.03, rz: 0.2, rp: -60, rw: 6, rc: 0.05, hp: 4, gp: 4, lean: 10, twist: 5, shift: 0.006 }],
    [1.0, { rx: 0.07, ry: 0.06, rz: 0.17, rp: -34, rw: 4, rc: 0.2, hp: 1, lean: 8, twist: 4 }],
    [1.3, { rx: 0.02, ry: 0.035, rz: 0.04, rp: -8, rc: 0.24, lean: 0.5 }],
    [1.5, { rc: 0.12, lean: -1.4, hp: -1 }],
    [1.95, {}],
  ],
  // The same with something riding on it: the chips are weighed up, squared, and driven in with the shoulder.
  betBig: [
    [0, {}],
    [0.3, { rx: 0.01, ry: 0.05, rz: 0.01, rp: -12, rc: 0.2, hp: 9, gp: 12, gy: -7, lean: -1.5, shift: -0.018, tight: 0.35 }],
    [0.7, { rx: 0.01, ry: 0.04, rz: 0.02, rp: -58, rw: 4, rc: 0.08, hp: 9, gp: 11, gy: -6, lean: 3, shift: -0.02, shrug: 2, tight: 0.5, furrow: 0.25 }],
    [1.36, { rx: 0.07, ry: 0.03, rz: 0.2, rp: -62, rw: 8, rc: 0.04, hp: -2, gp: -2, lean: 14.5, twist: 8, shift: 0.014, shrug: 1, tight: 0.5, furrow: 0.2 }],
    [1.56, { rx: 0.07, ry: 0.035, rz: 0.19, rp: -52, rw: 8, rc: 0.08, hp: -3, gp: -2, lean: 14, twist: 7, shift: 0.014, tight: 0.4 }],
    [1.8, { rx: 0.05, ry: 0.07, rz: 0.12, rp: -22, rc: 0.24, hp: -3, lean: 6, twist: 3, shift: 0.006 }],
    [2.15, { rx: 0.01, ry: 0.03, rz: 0.02, rc: 0.2, lean: -2.5, hp: -3, shrug: -2, browUpR: 0.25 }],
    [2.9, {}],
  ],
  // The cards are flicked in, then the player sits back out of the hand.
  fold: [
    [0, {}],
    [0.4, { rx: 0.1, ry: -0.004, rz: 0.075, rp: 6, rw: 8, rg: 0.8, hp: 8, gp: 9, lean: 3 }],
    [0.58, { rx: 0.1, ry: 0.004, rz: 0.06, rp: -6, rw: 14, rg: 0.85, hp: 6, gp: 6, lean: 2 }],
    [0.78, { rx: 0.12, ry: 0.022, rz: 0.23, rp: -16, rw: -22, rg: 0.2, lean: 8, hp: 2 }],
    [1.05, { rx: 0.09, ry: 0.045, rz: 0.15, rp: -10, rw: -8, rg: 0, lean: 0, hp: -2, tight: 0.5 }],
    [1.7, { ry: 0, lean: -5, hp: -3, hy: 8, tight: 0.7, lid: 0.12 }],
    [2.8, { lean: -4, hy: 4, tight: 0.3 }],
    [3.6, {}],
  ],
  // Everything: a breath held at the far side of the chair, both palms down, and the whole back behind them.
  allin: [
    [0, {}],
    [0.42, { lean: -5, hp: -3, furrow: 0.5, lid: 0.12, shrug: 5, tight: 0.6, squint: 0.3 }],
    [0.92, { ...both({ rx: 0.0, ry: 0.04, rz: 0.03, rp: -56, rw: -14, rc: 0.08 }), lean: 5, hp: 8, gp: 9, furrow: 0.7, shrug: 4, tight: 0.5 }],
    [1.74, { ...both({ rx: 0.05, ry: 0.03, rz: 0.21, rp: -62, rw: -16, rc: 0.03 }), lean: 18, hp: -3, gp: 2, furrow: 0.8, shrug: 3, tight: 0.6 }],
    [1.96, { ...both({ rx: 0.05, ry: 0.035, rz: 0.2, rp: -54, rw: -16, rc: 0.06 }), lean: 17.5, hp: -5, furrow: 0.6, browUpL: 0.3 }],
    [2.3, { ...both({ rx: 0.0, ry: 0.07, rz: 0.12, rp: -20, rw: -12, rc: 0.22 }), lean: 8, hp: -6, browUpL: 0.5 }],
    [2.9, { ...both({ rx: 0.0, ry: 0.0, rz: -0.02, rc: 0.15 }), lean: -2, hp: -2, browUpL: 0.7, tight: 0.6, shrug: -2 }],
    [3.9, { lean: -3, hp: -2, browUpL: 0.3, tight: 0.4 }],
    [4.9, {}],
  ],
  // The pot drawn in with both hands and half a smile, as if it had been a matter of time.
  win: [
    [0, {}],
    [0.4, { smileR: 0.35, smileL: 0.12, hp: 2, lid: 0.12 }],
    [1.0, { ...both({ rx: 0.02, ry: 0.02, rz: 0.24, rp: 4, rw: -26, rr: 12, rc: 0.2 }), lean: 12, smileR: 0.4, smileL: 0.18, hp: 5, gp: 8 }],
    [1.95, { ...both({ rx: 0.05, ry: 0.016, rz: 0.04, rp: 6, rw: -30, rr: 14, rc: 0.3 }), lean: 2, smileR: 0.45, smileL: 0.2, hp: 6, gp: 10 }],
    [2.6, { smileR: 0.4, smileL: 0.18, lean: -1.5, hp: -1, hr: 2, squint: 0.15 }],
    [3.8, { smileR: 0.2, smileL: 0.1 }],
    [4.6, {}],
  ],
  // The biggest pot of the night gets a long breath, one look sideways, and a nod to the table.
  winBig: [
    [0, {}],
    [0.45, { lid: 0.3, hp: 4, lean: -1, shrug: 3, tight: 0.35 }],
    [0.95, { lid: 0.1, hp: -1, lean: -2.5, shrug: -3, smileR: 0.15, browUpR: 0.2 }],
    [1.5, { hy: 11, gy: 9, hp: -3, hr: 2, lean: -2.5, shrug: -2, smileR: 0.3, smileL: 0.05, lid: 0.16, browUpR: 0.25 }],
    [2.6, { hy: 11, gy: 8, hp: -2, hr: 2, lean: -2, smileR: 0.32, smileL: 0.06, lid: 0.16, browUpR: 0.15 }],
    [3.1, { hy: 2, hp: 7, lid: 0.22, smileR: 0.3, smileL: 0.08 }],
    [3.6, { hp: -1, smileR: 0.25, smileL: 0.06 }],
    [4.6, { smileR: 0.15 }],
    [5.4, {}],
  ],
  // One slow blink, a look at the cards that did it, and nothing else to see.
  lose: [
    [0, {}],
    [0.35, { lid: 0.3, tight: 0.55, hp: 3 }],
    [0.9, { lid: 0.6, tight: 0.6, hp: 7, lean: 1.5, shrug: -2 }],
    [1.6, { lid: 0.2, tight: 0.45, hp: 3, shrug: -3 }],
    [2.3, { lid: 0.12, tight: 0.3, hp: -1, hy: 3, lean: -3, shrug: -1 }],
    [3.6, {}],
  ],
  // Everything gone: both palms flat on the rail, eyes down, and then a nod to whoever has it.
  bust: [
    [0, {}],
    [0.5, { lid: 0.2, lean: -2, hp: -1, tight: 0.5 }],
    [1.3, { ...both({ rx: 0.01, ry: 0.004, rz: 0.02, rp: 6, rc: 0.04 }), lean: 5, hp: 14, lid: 0.7, tight: 0.7, shrug: -3 }],
    [2.4, { ...both({ rx: 0.01, ry: 0.004, rz: 0.02, rp: 6, rc: 0.04 }), lean: 5, hp: 13, lid: 0.65, tight: 0.6, shrug: -4 }],
    [3.2, { lean: -2, hp: -2, tight: 0.5, lid: 0.08 }],
    [3.6, { hp: 7, tight: 0.35, lid: 0.15 }],
    [4.0, { hp: -1, smileL: 0.2 }],
    [5, {}],
  ],
  // Chin on a loose fist, elbow staying on the rail.
  think: [
    [0, {}],
    [0.75, { rx: 0.1, ry: 0.21, rz: -0.21, rp: 28, rr: 120, rc: 0.62, rg: 0.2, lean: 7, twist: 3, hp: 5, hr: -3, gp: 7, furrow: 0.25 }],
    [1.7, { rx: 0.1, ry: 0.21, rz: -0.21, rp: 30, rr: 120, rc: 0.7, rg: 0.2, lean: 8, twist: 3, hp: 4, hr: -4, gp: 6, furrow: 0.5, lid: 0.12, pucker: 0.35, squint: 0.3 }],
    [3.1, { rx: 0.1, ry: 0.212, rz: -0.208, rp: 28, rr: 120, rc: 0.58, rg: 0.2, lean: 7, twist: 2, hp: 2, hr: -2, gp: 1, furrow: 0.3 }],
    [4, {}],
  ],
  // Two short stacks fed into one another, over and over, without looking.
  riffle: [
    [0, {}],
    [0.4, { rx: 0, rz: 0.04, ry: 0.006, rp: 14, rg: 0.5 }],
    [0.65, { rx: 0, rz: 0.04, ry: 0.014, rp: 8, rg: 0.9, rc: 0.1 }],
    [0.85, { rx: 0, rz: 0.04, ry: 0.004, rp: 16, rg: 0.35 }],
    [1.1, { rx: 0, rz: 0.04, ry: 0.014, rp: 8, rg: 0.9, rc: 0.1 }],
    [1.3, { rx: 0, rz: 0.04, ry: 0.004, rp: 16, rg: 0.35 }],
    [1.55, { rx: 0, rz: 0.04, ry: 0.014, rp: 8, rg: 0.9, rc: 0.1 }],
    [2.1, {}],
  ],
  nod: [
    [0, {}],
    [0.22, { hp: 8, lid: 0.15 }],
    [0.5, { hp: -2 }],
    [0.8, {}],
  ],
  reveal: [
    [0, {}],
    [0.45, { rx: 0.1, ry: 0.0, rz: 0.06, rp: 4, rw: 10, rg: 0.8, hp: 9, gp: 10, lean: 4 }],
    [0.75, { rx: 0.1, ry: 0.06, rz: 0.09, rp: -4, rr: 50, rg: 0.8, hp: 5, gp: 7, lean: 6 }],
    [1.0, { rx: 0.1, ry: 0.016, rz: 0.12, rp: 6, rr: 70, rg: 0.3, hp: 3, lean: 7 }],
    [1.3, { rx: 0.06, ry: 0.04, rz: 0.08, rr: 20, lean: 3 }],
    [1.8, {}],
  ],
  greet: [
    [0, {}],
    [0.4, { ry: 0.05, rz: 0.03, rp: -10, rc: 0.12, ...smile(0.25), browUpR: 0.25, hp: 6, lid: 0.12 }],
    [0.8, { ry: 0.05, rz: 0.03, rp: -10, rc: 0.12, ...smile(0.3), hp: -1 }],
    [1.6, { ...smile(0.2) }],
    [2.4, {}],
  ],
  cuffs: [
    [0, {}],
    [0.55, { rx: 0.19, ry: 0.045, rz: -0.03, rw: 46, rp: 10, rg: 0.85, lx: -0.06, ly: 0.02, lz: -0.01, lr: -30, hp: 9, hy: 9, gp: 12 }],
    [0.85, { rx: 0.175, ry: 0.045, rz: -0.045, rw: 46, rp: 10, rg: 0.9, lx: -0.055, ly: 0.02, lr: -34, hp: 9, hy: 9, gp: 12 }],
    [1.1, { rx: 0.19, ry: 0.045, rz: -0.03, rw: 46, rp: 10, rg: 0.85, lx: -0.06, ly: 0.02, lr: -30, hp: 7, hy: 7, gp: 8 }],
    [1.8, {}],
  ],
  glasses: [
    [0, {}],
    [0.5, { rx: 0.115, ry: 0.27, rz: -0.19, rp: 20, rw: 10, rr: 135, rc: 0.3, hp: 5 }],
    [0.72, { rx: 0.115, ry: 0.285, rz: -0.2, rp: 24, rw: 10, rr: 135, rc: 0.3, hp: 1, ...brows(0.35) }],
    [1.4, {}],
  ],
  stretch: [
    [0, {}],
    [0.8, { lean: -8, shrug: 9, hr: 10, hp: -4, lid: 0.35 }],
    [1.5, { lean: -8, shrug: 2, hr: -10, hp: -3, lid: 0.4 }],
    [2.4, {}],
  ],
  // Through the nose, shoulders moving twice: funny, but not worth anybody hearing.
  laugh: [
    [0, {}],
    [0.2, { ...smile(0.35), hp: -1, lid: 0.1 }],
    [0.45, { ...smile(0.55), part: 0.35, squint: 0.35, hp: -4, lean: -2, shrug: 2.5 }],
    [0.68, { ...smile(0.55), part: 0.3, squint: 0.35, hp: -2, lean: -1, shrug: 0.5 }],
    [0.92, { ...smile(0.55), part: 0.3, squint: 0.35, hp: -3, lean: -1.5, shrug: 2 }],
    [1.6, { ...smile(0.4), squint: 0.15, hp: 1 }],
    [2.4, { ...smile(0.2) }],
    [3, {}],
  ],
  // A remark across the table: the brows go up, the mouth makes a few shapes, a hand turns over.
  chat: [
    [0, {}],
    [0.25, { ...brows(0.4), hp: -2, hy: 4, part: 0.3 }],
    [0.45, { open: 0.3, part: 0.5, ...smile(0.25), ry: 0.05, rz: 0.06, rr: 40, rw: -10, rc: 0.2 }],
    [0.65, { open: 0.08, pucker: 0.4, ry: 0.07, rz: 0.08, rr: 55, rw: -14, rc: 0.15, hp: 2 }],
    [0.85, { open: 0.35, part: 0.6, ...smile(0.35), ry: 0.07, rz: 0.08, rr: 60, rw: -16, rc: 0.15, ...brows(0.5) }],
    [1.05, { open: 0.12, part: 0.3, ry: 0.06, rz: 0.07, rr: 50, rc: 0.2, hp: -1 }],
    [1.25, { open: 0.28, part: 0.5, ...smile(0.5), ry: 0.05, rz: 0.06, rr: 40, rc: 0.2, hr: 3 }],
    [1.55, { ...smile(0.55), part: 0.35, squint: 0.3, ...brows(0.3) }],
    [2.4, { ...smile(0.25) }],
    [3, {}],
  ],
  // Being talked to: a tilt, a small nod, the eyes kind.
  listen: [
    [0, {}],
    [0.4, { hr: 5, hp: 2, ...brows(0.25), ...smile(0.2) }],
    [1.0, { hr: 6, hp: 7, ...smile(0.3), squint: 0.2 }],
    [1.3, { hr: 5, hp: 0, ...smile(0.35) }],
    [2.2, { hr: 3, ...smile(0.25) }],
    [2.8, {}],
  ],
  // One short breath through the nose at somebody else's luck.
  scoff: [
    [0, {}],
    [0.2, { smileL: 0.6, hy: -6, hp: -4, browUpR: 0.5, lid: 0.15, tight: 0.3 }],
    [0.34, { smileL: 0.8, hy: -9, hp: -7, browUpR: 0.6, lid: 0.25, shrug: 3, part: 0.2 }],
    [0.8, { smileL: 0.5, hy: -4, hp: -2, browUpR: 0.4, lid: 0.15 }],
    [1.6, {}],
  ],
  // The hand opens for the glass and closes on it; up, and the head meets it; the rim is on the lip before it
  // is tipped, and the chin goes up with it; down again, swallowed, a moment in the hand, and set back.
  sip: [
    [0, {}],
    [0.6, { reach: 1, hp: 6, gp: 8, hy: -5, lean: 2, twist: -5 }],
    [0.95, { reach: 1, hold: 1, hp: 7, gp: 8, hy: -5, lean: 2.5, twist: -5 }],
    [1.08, { reach: 1, hold: 1, hp: 6, gp: 6, hy: -4, lean: 2, twist: -4 }],
    [1.7, { reach: 1, hold: 1, lift: 0.9, near: 0.42, hp: 3, gp: 5, lean: 2, twist: -1 }],
    [2.12, { reach: 1, hold: 1, lift: 1, near: 1, hp: 3, gp: 4, lean: 3, lid: 0.2, pucker: 0.45, part: 0.25 }],
    [2.24, { reach: 1, hold: 1, lift: 1, near: 1, tip: 0.1, hp: 2, gp: 3, lean: 3, lid: 0.25, pucker: 0.55, part: 0.3 }],
    [2.75, { reach: 1, hold: 1, lift: 1, near: 1, tip: 1, hp: -5, gp: -2, lean: 1, lid: 0.45, pucker: 0.6, part: 0.3 }],
    [3.15, { reach: 1, hold: 1, lift: 1, near: 1, tip: 1, hp: -6, gp: -2, lean: 1, lid: 0.45, pucker: 0.6, part: 0.3 }],
    [3.5, { reach: 1, hold: 1, lift: 1, near: 1, tip: 0.12, hp: -1, lean: 1.5, lid: 0.2, pucker: 0.35, tight: 0.2 }],
    [3.72, { reach: 1, hold: 1, lift: 1, near: 0.72, hp: 3.5, lean: 1, lid: 0.15, tight: 0.6 }],
    [4.05, { reach: 1, hold: 1, lift: 0.92, near: 0.06, hp: -1, tight: 0.35 }],
    [4.75, { reach: 1, hold: 1, lift: 0.03, tip: 0.07, hp: 5, gp: 7, hy: -5, lean: 2, twist: -4 }],
    [4.86, { reach: 1, hold: 1, tip: 0.05, hp: 5, gp: 7, hy: -5, lean: 2.5, twist: -4 }],
    [4.98, { reach: 1, hold: 1, hp: 5, gp: 6, hy: -4, lean: 2, twist: -4 }],
    [5.3, { reach: 1, hp: 3, lean: 1.5, twist: -3 }],
    [5.95, {}],
  ],
  // A cigar out of its dish between two fingers and up; the head comes to it; drawn on, slowly; the hand
  // drifts away with the breath still held; then that goes, upward; and it is put back.
  draw: [
    [0, {}],
    [0.6, { reach: 1, hp: 7, gp: 9, hy: -6, lean: 3, twist: -5 }],
    [0.92, { reach: 1, hold: 1, hp: 7, gp: 9, hy: -6, lean: 3, twist: -5 }],
    [1.04, { reach: 1, hold: 1, lift: 0.03, hp: 6, gp: 6, hy: -5, lean: 2.5, twist: -4 }],
    [1.72, { reach: 1, hold: 1, lift: 0.95, near: 0.25, hp: 2, hy: -3, lean: 2, twist: -1 }],
    [2.2, { reach: 1, hold: 1, lift: 1, near: 1, tip: 1, hp: 4, hy: -4, lean: 3, pucker: 0.5, part: 0.4 }],
    [2.6, { reach: 1, hold: 1, lift: 1, near: 1, tip: 1, hp: 3, hy: -4, lean: 3, pucker: 0.8, part: 0.3, squint: 0.4, lid: 0.3, shrug: 1.5 }],
    [3.25, { reach: 1, hold: 1, lift: 1, near: 1, tip: 1, hp: 2, hy: -4, lean: 2, pucker: 0.8, part: 0.3, squint: 0.45, lid: 0.35, shrug: 3 }],
    [3.4, { reach: 1, hold: 1, lift: 1, near: 0.95, hp: 1, hy: -3, lean: 2, pucker: 0.4, part: 0.3, lid: 0.3, shrug: 3 }],
    [4.0, { reach: 1, hold: 1, lift: 1, hp: -3, hy: 2, tight: 0.3, lid: 0.25, shrug: 3 }],
    [4.5, { reach: 1, hold: 1, lift: 1, hp: -9, hy: 5, open: 0.18, pucker: 0.7, lid: 0.3, shrug: 1 }],
    [5.6, { reach: 1, hold: 1, lift: 1, hp: -7, hy: 4, open: 0.1, pucker: 0.6, lid: 0.25, shrug: -2 }],
    [6.1, { reach: 1, hold: 1, lift: 0.94, hp: 1, hy: -2, shrug: -1 }],
    [6.95, { reach: 1, hold: 1, hp: 6, gp: 7, hy: -6, lean: 3, twist: -4 }],
    [7.1, { reach: 1, hold: 1, hp: 6, gp: 7, hy: -6, lean: 3, twist: -4 }],
    [7.4, { reach: 1, hp: 4, gp: 3, hy: -3, lean: 2, twist: -3 }],
    [8.05, {}],
  ],
  // Fingers rolled on the felt, little finger first, by somebody waiting.
  drum: [
    [0, {}],
    [0.3, { ry: 0.006, rc: 0.16, drum: 0.4 }],
    [0.6, { ry: 0.008, rc: 0.18, drum: 1, hy: -4, tight: 0.15 }],
    [2.0, { ry: 0.008, rc: 0.18, drum: 1, hy: 3, tight: 0.15 }],
    [2.4, { ry: 0.004, rc: 0.1, drum: 0 }],
    [2.7, {}],
  ],
  // Something is happening down the table: in for a better look, and out again.
  watch: [
    [0, {}],
    [0.25, { ...brows(0.55), lid: -0.08, hp: -3, lean: -1.5 }],
    [0.9, { ...brows(0.35), lean: 5, hr: 4, hp: 1, part: 0.2, shift: 0.012 }],
    [2.2, { ...brows(0.2), lean: 5.5, hr: 5, squint: 0.25, shift: 0.012 }],
    [2.9, { lean: -2, hr: -1, tight: 0.3 }],
    [3.8, {}],
  ],
  // Somebody else's bad beat, felt from across the table.
  // The dealer's are built below.
  deal: [],
  burn: [],
  sweep: [],
  pushL: [],
  pushR: [],
  // The conductor's near hand gives way while the player beside him pushes chips past it.
  yieldL: [
    [0, {}],
    [0.32, { lx: -0.1, lz: -0.085, ly: 0.012, lc: 0.25, twist: -3, tilt: -1.5, shift: -0.03 }],
    [1.75, { lx: -0.1, lz: -0.085, ly: 0.004, lc: 0.3, twist: -3, tilt: -1.5, shift: -0.03 }],
    [2.3, {}],
  ],
  yieldR: [
    [0, {}],
    [0.32, { rx: 0.1, rz: -0.085, ry: 0.012, rc: 0.25, twist: 3, tilt: 1.5, shift: 0.03 }],
    [1.75, { rx: 0.1, rz: -0.085, ry: 0.004, rc: 0.3, twist: 3, tilt: 1.5, shift: 0.03 }],
    [2.3, {}],
  ],
  // The same with the hands left where they are: sat back, the arms straighten and the elbows come in.
  shyL: [[0, {}], [0.32, { lean: -9, hp: 3, twist: -2, shift: -0.02 }], [1.75, { lean: -9, hp: 3, twist: -2, shift: -0.02 }], [2.3, {}]],
  shyR: [[0, {}], [0.32, { lean: -9, hp: 3, twist: 2, shift: 0.02 }], [1.75, { lean: -9, hp: 3, twist: 2, shift: 0.02 }], [2.3, {}]],
  shuffle: [],
  wince: [
    [0, {}],
    [0.2, { squint: 0.35, tight: 0.5, furrow: 0.3, hp: -1.5, lean: -1 }],
    [0.8, { squint: 0.2, tight: 0.4, furrow: 0.2, hy: -4 }],
    [1.6, {}],
  ],
} // biome-ignore format: one key a line reads as a timeline

/** The deck held low in the left hand, the right taking from it. */
const DECK = { lx: -0.1, ly: 0.01, lz: 0.12, lr: -55, lp: 8, lc: 0.35, lg: 0.6 }

/** Both hands out to the bets and drawn in to the middle. */
const SWEEP: Keys = [
  [0, {}],
  [
    0.3,
    {
      rx: -0.08,
      ry: 0.03,
      rz: 0.24,
      rp: 10,
      rw: 20,
      rc: 0.1,
      lx: 0.08,
      ly: 0.03,
      lz: 0.24,
      lp: 10,
      lw: -20,
      lc: 0.1,
      lean: 9,
      hp: 10,
      gp: 12,
    },
  ],
  [
    0.42,
    {
      rx: -0.1,
      ry: 0.006,
      rz: 0.29,
      rp: 4,
      rw: 25,
      rc: 0.1,
      lx: 0.1,
      ly: 0.006,
      lz: 0.29,
      lp: 4,
      lw: -25,
      lc: 0.1,
      lean: 12,
      hp: 12,
      gp: 14,
    },
  ],
  [
    0.85,
    {
      rx: 0.04,
      ry: 0.006,
      rz: 0.27,
      rp: 4,
      rw: -10,
      rc: 0.15,
      lx: -0.04,
      ly: 0.006,
      lz: 0.27,
      lp: 4,
      lw: 10,
      lc: 0.15,
      lean: 11,
      hp: 12,
      gp: 14,
    },
  ],
  [
    1.1,
    { rx: 0.03, ry: 0.03, rz: 0.2, rp: -6, lx: -0.03, ly: 0.03, lz: 0.2, lp: -6, lean: 6, hp: 6 },
  ],
  [1.6, {}],
]

/** The flat of a hand along the felt with a pot in front of it goes where the pot goes. */
const surely = (keys: Keys): Keys =>
  keys.map(([t, pose], i) => [t, i === 0 || i === keys.length - 1 ? pose : { ...pose, sure: 1 }])
const push = (side: number): Keys => [
  [0, {}],
  [0.35, { rx: side * 0.02, ry: 0.03, rz: 0.22, rp: 8, rc: 0.1, lean: 8, hp: 10, gp: 12 }],
  [
    0.5,
    {
      rx: side * 0.02,
      ry: 0.006,
      rz: 0.27,
      rp: 4,
      rw: -side * 30,
      rc: 0.15,
      lean: 10,
      hp: 11,
      gp: 13,
    },
  ],
  [
    1.25,
    {
      rx: -side * 0.17,
      ry: 0.006,
      rz: 0.3,
      rp: 4,
      rw: -side * 55,
      rc: 0.15,
      lean: 12,
      twist: -side * 8,
      hp: 9,
      hy: -side * 20,
      gy: -side * 15,
    },
  ],
  [
    1.5,
    {
      rx: -side * 0.15,
      ry: 0.035,
      rz: 0.26,
      rp: -8,
      rw: -side * 40,
      lean: 9,
      twist: -side * 6,
      hy: -side * 18,
      ...{ smileL: 0.3, smileR: 0.3 },
    },
  ],
  [2.2, { smileL: 0.2, smileR: 0.2 }],
  [2.6, {}],
]

/** Between hands: the deck cut, riffled and squared, without once looking at it. */
const SHUFFLE: Keys = (() => {
  const keys: [number, Partial<Pose>][] = [[0, {}]]
  const halves = {
    rx: 0.06,
    ry: 0.012,
    rz: 0.12,
    rr: 40,
    rc: 0.3,
    rg: 0.6,
    lx: -0.06,
    ly: 0.012,
    lz: 0.12,
    lr: -40,
    lc: 0.3,
    lg: 0.6,
  }
  for (let n = 0; n < 2; n++) {
    const t = 0.45 + n * 1.3
    keys.push([t, { ...halves, rx: 0.1, lx: -0.1, hp: 6, gp: 6 }])
    keys.push([
      t + 0.35,
      { ...halves, rx: 0.075, lx: -0.075, rp: -16, lp: -16, rg: 0.85, lg: 0.85, hp: 7 },
    ])
    keys.push([
      t + 0.7,
      { ...halves, rx: 0.035, lx: -0.035, rp: 6, lp: 6, rg: 0.6, lg: 0.6, hp: 6 },
    ])
    keys.push([
      t + 1.0,
      { ...halves, rx: 0.02, lx: -0.02, ry: 0.02, ly: 0.02, rp: 10, lp: 10, hp: 5 },
    ])
  }
  keys.push([3.2, { ...DECK, rx: 0.1, ry: 0.012, rz: 0.12, rg: 0.4 }], [3.8, {}])
  return keys
})()

Object.assign(GESTURES, {
  sweep: surely(SWEEP),
  pushL: surely(push(-1)),
  pushR: surely(push(1)),
  shuffle: SHUFFLE,
})

/** How long the corners take to come up, and to go back down. */
export const LIFTED = { from: 0.34, up: 0.62, down: 0.28 }
/** The viewer's own look at their cards, held for as long as they hold it. */
export function lookKeys(held: number): Keys {
  // Not yet put down is a long time, not for ever: there is no arithmetic with for ever.
  const down = Math.min(1e5, Math.max(LIFTED.up + 0.01, held))
  // A thumb and finger at each outside corner, so that nothing is in front of the faces.
  const hold = {
    ...both({ rx: -0.012, rz: 0.05, rp: -4, rw: -12, rr: 16, rg: 0.85, rc: 0.12 }),
    rx: 0.036,
  }
  const reach: Partial<Pose> = { ...hold, ry: -0.012, ly: -0.012, lean: 5, hp: 12, gp: 12 }
  const lift: Partial<Pose> = { ...hold, ry: 0.03, ly: 0.03, lean: 8, hp: 17, gp: 17 }
  return [
    [0, {}],
    [LIFTED.from, reach],
    [LIFTED.up, lift],
    [down, lift],
    [down + LIFTED.down, reach],
    [down + LIFTED.down + 0.6, {}],
  ]
}

export const gestureLength = (name: GestureName): number => GESTURES[name].at(-1)?.[0] ?? 0

const REST = Object.fromEntries(CHANNELS.map((channel) => [channel, 0])) as Pose
export const rest = (): Pose => ({ ...REST })

/**
 * One channel of a timeline at a moment, through every key that names it.
 *
 * A monotone cubic: it passes through each key without overshooting, so a hand set down on
 * the felt at one key cannot dip through it on the way to the next.
 */
function channelAt(keys: Keys, channel: Channel, t: number): number {
  const last = keys.length - 1
  if (t <= 0 || t >= (keys[last]?.[0] ?? 0)) return 0
  let i = 0
  while (i < last - 1 && t >= (keys[i + 1]?.[0] ?? 0)) i++
  const time = (k: number) => keys[Math.min(last, Math.max(0, k))]?.[0] ?? 0
  const value = (k: number) => keys[Math.min(last, Math.max(0, k))]?.[1][channel] ?? 0
  const slope = (k: number) => (value(k + 1) - value(k)) / Math.max(1e-6, time(k + 1) - time(k))
  const tangent = (k: number) => {
    if (k <= 0 || k >= last) return 0
    const a = slope(k - 1)
    const b = slope(k)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const h = time(i + 1) - time(i)
  const s = (t - time(i)) / h
  const s2 = s * s
  const s3 = s2 * s
  return (
    (2 * s3 - 3 * s2 + 1) * value(i) +
    (s3 - 2 * s2 + s) * h * tangent(i) +
    (-2 * s3 + 3 * s2) * value(i + 1) +
    (s3 - s2) * h * tangent(i + 1)
  )
}

/** What makes one player's version of a gesture theirs. */
export interface Manner {
  seed: number
  /** Above 1 is quicker. */
  tempo: number
  /** How large the trunk, head and face go; hands must still reach what they reach for. */
  size: number
  /** Channels held all the time: how this person sits. */
  posture: Partial<Pose>
  /** What they do when nothing is happening, and roughly how often, in seconds. */
  habits: readonly GestureName[]
  habitEvery: number
  blinkEvery: number
  breath: number
  /** How they stand when all their chips are in. */
  stance?: Stance
  /** The ways they settle when the table wants nothing of them. Nobody sits still in one for long. */
  attitudes?: readonly Attitude[]
}

/** A time on their feet: when they start up, and when they start down again, if that is known yet. */
export interface Stand {
  up: number
  down: number
  /** The side with an elbow's room, for a hand on a hip; their left if it is not said. */
  room?: 'l' | 'r'
  /** Somebody else took the pot they stood up for. */
  beaten?: boolean
}

/** Seconds to get up, and to sit back down. */
export const GET_UP = 1.8
export const SIT_DOWN = 1.6
/** How far the hips, and all above them, go up. */
export const RISE = 0.41

/**
 * Getting up, from the moment it starts. The weight goes forward and the feet back before anything
 * leaves the seat; then it comes off in one unhurried piece, and settles.
 */
const UP: Keys = [
  [0, {}],
  [0.36, { rise: 0.03, lean: -5, hp: 6, shrug: 1 }],
  [0.58, { rise: 0.12, lean: 2, hp: 3, shrug: 2 }],
  [0.98, { rise: 0.56, lean: 5, hp: -1, shrug: 1.5 }],
  [1.52, { rise: 0.99, lean: -3, hp: -2, shrug: -2 }],
  [GET_UP, { rise: 1 }],
]
/** Sitting down again: a hand back for the chair, and let down into it, not dropped. */
const DOWN: Keys = [
  [0, { rise: 1 }],
  [0.26, { rise: 0.95, lean: 6, hp: 3 }],
  [1.02, { rise: 0.12, lean: -3, hp: 1 }],
  [1.26, { rise: 0, lean: -1.5, shrug: -3, hp: 1.5 }],
  [SIT_DOWN, {}],
]

/** With nothing left to stand for: the head goes first, the knees after it, and the chair takes the weight. */
const SINK: Keys = [
  [0, { rise: 1 }],
  [0.34, { rise: 0.97, lean: 1, hp: 11, shrug: -3 }],
  [0.98, { rise: 0.2, lean: 5, hp: 15, shrug: -6 }],
  [1.16, { rise: 0, lean: 3, hp: 16, shrug: 3 }],
  [1.36, { rise: 0, lean: -3, hp: 9, shrug: -4 }],
  [SIT_DOWN, {}],
]

type Rising = Record<'rise' | 'plant' | 'step' | 'lean' | 'hp' | 'shrug', number>

/** The glass that is already in the hand, up to the lips and down again. */
export const BAR_SIP: Keys = [
  [0, {}],
  [0.62, { near: 1, hp: 3, gp: 3, lid: 0.2, pucker: 0.45, part: 0.25 }],
  [0.74, { near: 1, tip: 0.1, hp: 2, gp: 2, lid: 0.25, pucker: 0.55, part: 0.3 }],
  [1.2, { near: 1, tip: 1, hp: -8, gp: -3, lid: 0.45, pucker: 0.6, part: 0.3 }],
  [1.55, { near: 1, tip: 1, hp: -9, gp: -3, lid: 0.45, pucker: 0.6, part: 0.3 }],
  [1.9, { near: 1, tip: 0.12, hp: -1, lid: 0.2, pucker: 0.35, tight: 0.2 }],
  [2.12, { near: 0.72, hp: 3.5, lid: 0.15, tight: 0.6 }],
  [2.75, { hp: -1, tight: 0.3 }],
  [3.3, {}],
] // biome-ignore format: one key a line reads as a timeline
/** A slow draw on a cigar: brought up, the cheeks in and the eyes narrowed, held, and let go upward. */
export const BAR_DRAW: Keys = [
  [0, {}],
  [0.75, { near: 1, tip: 1, hp: 4, hy: -3, pucker: 0.5, part: 0.4 }],
  [1.1, { near: 1, tip: 1, hp: 3, hy: -3, pucker: 0.8, part: 0.3, squint: 0.4, lid: 0.3, shrug: 1.5 }],
  [1.7, { near: 1, tip: 1, hp: 2, hy: -3, pucker: 0.8, part: 0.3, squint: 0.4, lid: 0.35, shrug: 3 }],
  [1.85, { near: 0.95, hp: 1, hy: -2, pucker: 0.4, part: 0.3, lid: 0.3, shrug: 3 }],
  [2.4, { hp: -3, tight: 0.3, lid: 0.25, shrug: 3 }],
  [2.8, { hp: -9, open: 0.18, pucker: 0.7, lid: 0.3, shrug: 0 }],
  [3.9, { hp: -7, open: 0.1, pucker: 0.6, lid: 0.25, shrug: -2 }],
  [4.6, {}],
] // biome-ignore format: one key a line reads as a timeline

/** Where somebody getting up, on their feet or sitting down has got to. */
function rising(stands: readonly Stand[], t: number): Rising | null {
  for (const { up, down, beaten } of stands) {
    if (t <= up || t >= down + SIT_DOWN) continue
    const [since, after] = [t - up, t - down]
    const at = (channel: 'rise' | 'lean' | 'hp' | 'shrug') => {
      if (after > 0) return channelAt(beaten ? SINK : DOWN, channel, after)
      return since >= GET_UP ? (channel === 'rise' ? 1 : 0) : channelAt(UP, channel, since)
    }
    return {
      rise: at('rise'),
      lean: at('lean'),
      hp: at('hp'),
      shrug: at('shrug'),
      plant: ease(since / 0.95) * (1 - ease((after - 0.6) / 0.8)),
      step: Math.min(1, since / 0.55) * (1 - Math.min(1, Math.max(0, (after - 0.8) / 0.6))),
    }
  }
  return null
}

/** How far out of the chair somebody is, 0 to 1. */
export const risen = (stands: readonly Stand[], t: number): number => rising(stands, t)?.rise ?? 0

/** Where a standing player's hands go, against where they rest seated. */
const STANCES = {
  /** Both hands on the rail, the weight over them. */
  rail: {
    rx: -0.001, ry: 0.075, rz: -0.06, rp: 30, rw: 12, rc: 0.16,
    lx: 0.001, ly: 0.075, lz: -0.06, lp: 30, lw: -12, lc: 0.16, lean: 21, hp: 2,
  },
  /** One hand on the rail, the other on a hip. */
  hip: {
    rx: -0.001, ry: 0.075, rz: -0.06, rp: 30, rw: 12, rc: 0.16,
    lx: 0, ly: 0.24, lz: -0.3, lw: -60, lc: 0.35, lean: 19, twist: 7, tilt: -3, hp: 2,
  },
  /** At a bar on the left: a hand flat on it, and a cigar held up in the other. */
  smoker: {
    lx: 0.12, ly: 0.305, lz: -0.2, lp: 6, lw: -30, lc: 0.12, lean: 4, twist: -5, tilt: -2,
  },
  /** At a bar on the right: a glass in the hand that rests there, and the other in no hurry at all. */
  drinker: {
    lx: 0, ly: 0.24, lz: -0.3, lw: -60, lc: 0.35, lean: 5, twist: 5, tilt: 2,
  },
  /** Before a glass, with nothing to do but look: one hand hanging, the other on a hip. */
  easy: {
    rx: -0.05, ry: -0.02, rz: -0.36, rp: 62, rw: 0, rc: 0.3,
    lx: 0, ly: 0.24, lz: -0.3, lw: -60, lc: 0.35, lean: 1, twist: 4, tilt: -2,
  },
  /** The same in a gown, with the hanging hand held clear of the skirt. */
  gowned: {
    rx: -0.135, ry: 0.0, rz: -0.3, rp: 58, rw: -10, rc: 0.26,
    lx: 0.01, ly: 0.245, lz: -0.285, lw: -60, lc: 0.35, lean: 1, twist: 4, tilt: -2,
  },
} satisfies Record<string, Partial<Pose>> // biome-ignore format: a hand a line
export type Stance = keyof typeof STANCES

/** The same pose in a mirror. */
function mirrored(values: Partial<Pose>): Partial<Pose> {
  const out: Partial<Pose> = {}
  for (const [channel, value] of Object.entries(values)) {
    const hand = HANDS.exec(channel)
    if (hand === null)
      out[channel as Channel] = /^(twist|tilt|hy|hr)$/.test(channel) ? -value : value
    else
      out[`${hand[1] === 'r' ? 'l' : 'r'}${hand[2]}` as Channel] = /[xwr]/.test(hand[2] ?? '')
        ? -value
        : value
  }
  return out
}

export const mirroredKeys = (keys: Keys): Keys => keys.map(([at, values]) => [at, mirrored(values)])

export interface Beat {
  at: number
  gesture: GestureName
  /** This one's own timeline, where the gesture depends on who is at the table or what it is for. */
  keys?: Keys
}

const keysOf = (beat: Beat): Keys => beat.keys ?? GESTURES[beat.gesture]
const beatLength = (beat: Beat): number => keysOf(beat).at(-1)?.[0] ?? 0

/** Where a player is looking, as angles from straight ahead: yaw to their left, pitch down. */
export interface Look {
  at: number
  yaw: number
  pitch: number
}

const HANDS = /^(r|l)(x|y|z|p|w|r|c|g|h)$/
/** Channels that say where a thing is, not how big a gesture is: never scaled. */
const PROPS = new Set<Channel>([
  'peel',
  'reach',
  'hold',
  'lift',
  'near',
  'tip',
  'drum',
  'roll',
  'sure',
])

/** How far behind the hands the rest of a body runs, in seconds: a back, then a neck. Nobody moves all at once. */
const TRAIL: Partial<Record<Channel, number>> = {
  // The trunk and the shoulder start first, and the arm is thrown from them.
  lean: -0.05,
  twist: -0.04,
  shrug: -0.06,
  tilt: 0.06,
  shift: 0.03,
  hp: 0.08,
  hy: 0.09,
  hr: 0.12,
  // The eyes are there before any of it.
  gp: -0.09,
  gy: -0.09,
}
const TRAILS = 0.12
/** A loose wrist is dragged behind the arm: seconds behind, and degrees for every metre it has gone up. */
const DRAG = 0.085
const WRIST = 105
/** Gestures whose hand has hold of nothing, so that the wrist may be loose in them. */
const LOOSE = new Set<GestureName>(['greet', 'chat'])
/** How loose the wrist is, 0 to 1: not at all until whatever the hand came for has been let go. */
function looseness(gesture: GestureName, t: number): number {
  if (LOOSE.has(gesture)) return 1
  if (!(gesture in CONTACT)) return 0
  return ease((t - CONTACT[gesture as keyof typeof CONTACT].release - 0.06) / 0.2)
}
/** Fingers open and close one after another, the last this long after the first. */
const FAN = 0.12

/** The channels a timeline has anything to say about: most of them only a few. */
const USED = new WeakMap<Keys, readonly Channel[]>()
function usedBy(keys: Keys): readonly Channel[] {
  const had = USED.get(keys)
  if (had !== undefined) return had
  const used = CHANNELS.filter((channel) => keys.some(([, values]) => channel in values))
  USED.set(keys, used)
  return used
}

export function addGesture(
  pose: Pose,
  gesture: GestureName | Keys,
  t: number,
  manner: Manner,
  trail = 0,
  loose = 0,
): void {
  const keys = typeof gesture === 'string' ? GESTURES[gesture] : gesture
  for (const channel of usedBy(keys)) {
    const value = channelAt(keys, channel, t - (TRAIL[channel] ?? 0) * trail)
    if (value !== 0)
      pose[channel] += HANDS.test(channel) || PROPS.has(channel) ? value : value * manner.size
  }
  if (trail > 0)
    for (const side of ['r', 'l'] as const)
      pose[`${side}f`] += channelAt(keys, `${side}c`, t) - channelAt(keys, `${side}c`, t - FAN)
  if (loose > 0)
    for (const side of ['r', 'l'] as const)
      pose[`${side}p`] +=
        (channelAt(keys, `${side}y`, t) - channelAt(keys, `${side}y`, t - DRAG)) * WRIST * loose
}

/** A repeatable random number in 0..1 for the nth of something. */
export function chance(seed: number, n: number): number {
  const x = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** The nth irregular moment of a habit: evenly spaced, then pushed off the beat. */
const moment = (seed: number, n: number, every: number) =>
  (n + 0.15 + 0.7 * chance(seed, n)) * every

function blink(t: number, manner: Manner): number {
  const n = Math.floor(t / manner.blinkEvery)
  const since = t - moment(manner.seed + 9, n, manner.blinkEvery)
  return shutFor(since)
}

/** People blink as they finish something: the eyes let go with the hands. */
const DONE: Partial<Record<GestureName, number>> = {
  peek: 2.1,
  bet: 1.02,
  betBig: 1.7,
  allin: 2.25,
  fold: 0.95,
  check: 0.9,
}
const shutFor = (since: number) =>
  since < 0 || since > 0.26
    ? 0
    : since < 0.08
      ? since / 0.08
      : since < 0.12
        ? 1
        : (0.26 - since) / 0.14

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}

/**
 * How somebody sits between one shift in the chair and the next, from -1 to 1: still for a while,
 * then over to somewhere else in about a second. People settle; they do not sway.
 */
function settled(seed: number, t: number, every: number): number {
  const n = Math.floor(t / every)
  const place = (i: number) => chance(seed, i) * 2 - 1
  const start = (n + 0.5 * chance(seed + 1, n)) * every
  return place(n - 1) + (place(n) - place(n - 1)) * ease((t - start) / 1.5)
}

/** In over two fifths of a breath, out over the rest: -1 empty, 1 full. */
function breathing(turns: number): number {
  const x = turns - Math.floor(turns)
  return (x < 0.4 ? ease(x / 0.4) : 1 - ease((x - 0.4) / 0.6)) * 2 - 1
}

/** How long somebody takes to leave off what they were idly doing, in seconds. */
const LET_GO = 0.7

/** What they idly begin in a turn, if nothing else has their hands then. */
function begunAt(
  manner: Manner,
  beats: readonly Beat[],
  stands: readonly Stand[],
  turn: number,
): ReturnType<typeof habitAt> {
  const habit = habitAt(manner, turn)
  if (habit === null) return null
  // Nobody on their feet reaches for a drink. That they were about to get up, nobody knew.
  if (stands.some(({ up, down }) => habit.start >= up && habit.start < down + SIT_DOWN)) return null
  // Whether or not they were sitting too comfortably for it: who sits beside them can change.
  const before = habitAt(manner, turn - 1, true)
  if (before !== null && before.end > habit.start - 0.2) return null
  const taken = beats.some(
    (beat) =>
      beat.at <= habit.start && beat.at + beatLength(beat) / manner.tempo >= habit.start - 0.2,
  )
  return taken ? null : habit
}

/** The same person with nothing by them to drink or smoke. */
export const dry = (manner: Manner): Manner => ({
  ...manner,
  habits: manner.habits.filter((habit) => habit !== 'sip' && habit !== 'draw'),
})

/** What a player idly does in the nth of their turns to fidget, and when. */
function habitAt(
  manner: Manner,
  n: number,
  regardless = false,
): { pick: GestureName; start: number; end: number } | null {
  const pick = manner.habits[Math.floor(chance(manner.seed + 3, n) * manner.habits.length)]
  if (n < 0 || pick === undefined) return null
  const start = moment(manner.seed, n, manner.habitEvery)
  // Somebody comfortable mostly stays that way, but never for too long to want their drink.
  if (!regardless && pick !== 'sip' && pick !== 'draw' && chance(manner.seed + 83, n) < 0.65) {
    const near = Math.floor(start / heldFor(manner))
    for (const turn of [near - 2, near - 1, near, near + 1])
      if (
        attitudeAt(manner, turn) !== undefined &&
        start >= settlesAt(manner, turn) &&
        start < settlesAt(manner, turn + 1)
      )
        return null
  }
  return { pick, start, end: start + gestureLength(pick) / manner.tempo }
}

/** What a hand does with a thing it has: the channels that belong to the arm and not to the head. */
const CARRIED = ['reach', 'hold', 'lift', 'near', 'tip'] as const
type Carried = Record<(typeof CARRIED)[number], number>

/** Into each: from when the fingers have begun to close on it and it is theirs to set down, on its way back already, and let go. */
const HANDLED = {
  sip: { taken: 0.669, back: 4.05, down: 4.98 },
  draw: { taken: 0.663, back: 6.1, down: 7.1 },
} as const
/** How far the fingers are closed by then: from there on that hand is full. */
const HAD = 0.1
/** Putting back what was still between the fingers when the table called. */
const PUT_BACK: Keys = [
  [0, { reach: 1, hold: 1, lift: 1 }],
  [0.85, { reach: 1, hold: 1, hp: 6, gp: 7, hy: -6, lean: 3, twist: -4 }],
  [1.0, { reach: 1, hold: 1, hp: 6, gp: 7, hy: -6, lean: 3, twist: -4 }],
  [1.3, { reach: 1, hp: 4, gp: 3, hy: -3, lean: 2, twist: -3 }],
  [1.95, {}],
] // biome-ignore format: one key a line reads as a timeline
const PUTS_BACK = PUT_BACK.at(-1)?.[0] ?? 0
/** Seconds to set a glass down in when the table calls: before the other hand has got to the chips. */
const SET_DOWN = 0.72
/** Seconds after a thing is down before the hands take up anything else of their own. */
const RESTS = 2.5

/**
 * A cigar smoked because it was asked for, and put back at once if the table calls `called` seconds into it:
 * not picked up any more if it had not been yet, and as it was going to be if it was on its way down.
 */
export function smoked(called: number): Keys {
  const keys = GESTURES.draw
  const { taken, back } = HANDLED.draw
  if (called >= back) return keys
  const now: Partial<Pose> = {}
  for (const channel of CHANNELS) {
    const value = channelAt(keys, channel, called)
    if (value !== 0) now[channel] = value
  }
  const so = keys.filter(([at]) => at < called)
  if (called < taken) return [...so, [called, now], [called + 0.45, {}]]
  const down = { reach: 1, hold: 1, hp: 6, gp: 7, hy: -6, lean: 3, twist: -4 }
  return [
    ...so,
    [called, now],
    [called + 0.75, down],
    [called + 0.87, down],
    [called + 1.12, { reach: 1, hp: 4, gp: 3, hy: -3, lean: 2, twist: -3 }],
    [called + 1.65, {}],
  ]
}

/** Whether a smoke that was asked for still has the hand at a moment. */
const smoking = (beats: readonly Beat[], manner: Manner, t: number) =>
  beats.some(
    (beat) =>
      beat.gesture === 'draw' &&
      beat.at < t &&
      channelAt(keysOf(beat), 'hold', (t - beat.at) * manner.tempo) > HAD,
  )

/** The first time a thing of theirs is wanted elsewhere while they are busy with it. */
function calledAt(
  beats: readonly Beat[],
  stands: readonly Stand[],
  start: number,
  t: number,
): number {
  let first = Number.POSITIVE_INFINITY
  for (const { at } of beats) if (at > start && at <= t) first = Math.min(first, at)
  for (const { up } of stands) if (up > start && up <= t) first = Math.min(first, up)
  return first
}

/**
 * A cigar somebody still has in their hand because the table called while they were smoking it: since
 * when, from when they put it back, and when that is done, which is told for a while after so that
 * whatever else waited for the hand can come back gently. They fold, call or get to their feet with it, and
 * only then have the time. Nothing here is known before it has happened: once it is on its way back it goes
 * there, whatever is asked next.
 */
function kept(
  manner: Manner,
  beats: readonly Beat[],
  stands: readonly Stand[],
  t: number,
): { from: number; back: number; done: number } | null {
  if (!manner.habits.includes('draw')) return null
  const n = Math.floor(t / manner.habitEvery)
  const ends = (beat: Beat) => beat.at + beatLength(beat) / manner.tempo
  for (let turn = n; turn >= Math.max(0, n - 12); turn--) {
    const habit = begunAt(manner, beats, stands, turn)
    if (habit?.pick !== 'draw' || habit.start >= t) continue
    if (stillFull(manner, beats, stands, habit.start)) continue
    const first = calledAt(beats, stands, habit.start, t)
    const into = (first - habit.start) * manner.tempo
    if (into < HANDLED.draw.taken || into > HANDLED.draw.back) return null
    let back = first
    for (let before = -1; before < back; ) {
      before = back
      for (const beat of beats)
        if (beat.at > habit.start && beat.at <= Math.min(t, back)) back = Math.max(back, ends(beat))
      for (const { up, down } of stands)
        if (up <= Math.min(t, back) && down > first) back = Math.max(back, down + SIT_DOWN)
    }
    return { from: first, back, done: back + PUTS_BACK / manner.tempo }
  }
  return null
}

/** Whether something would have begun with the last thing still in the hand: it never did. */
function stillFull(
  manner: Manner,
  beats: readonly Beat[],
  stands: readonly Stand[],
  start: number,
): boolean {
  if (!beats.some((beat) => beat.at < start)) return false
  const last = kept(manner, beats, stands, start)
  return last !== null && start < last.done + RESTS
}

/**
 * What the right hand is doing with the drink or the cigar at a moment. Left alone it is the gesture as it is
 * written. Called before it had hold of anything, the hand comes away; called with a glass in it, that is set
 * down at once and without dropping it; with a cigar, it is held aside until there is time to put it back.
 */
function carriedAt(
  manner: Manner,
  beats: readonly Beat[],
  stands: readonly Stand[],
  t: number,
): Carried | null {
  const read = (keys: Keys, at: number) =>
    Object.fromEntries(CARRIED.map((channel) => [channel, channelAt(keys, channel, at)])) as Carried
  const keep = kept(manner, beats, stands, t)
  if (keep !== null && t >= keep.done) return null
  const n = Math.floor(t / manner.habitEvery)
  for (let turn = n; turn >= Math.max(0, keep === null ? n - 1 : n - 12); turn--) {
    const habit = begunAt(manner, beats, stands, turn)
    if (habit === null || habit.start >= t) continue
    if (habit.pick !== 'sip' && habit.pick !== 'draw') continue
    if (stillFull(manner, beats, stands, habit.start)) continue
    const { taken, back, down } = HANDLED[habit.pick]
    const keys = GESTURES[habit.pick]
    const into = (t - habit.start) * manner.tempo
    const called = (calledAt(beats, stands, habit.start, t) - habit.start) * manner.tempo
    const since = into - called
    const now = read(keys, into)
    if (since < 0) return into < gestureLength(habit.pick) ? now : null
    if (called < taken || called > down) {
      now.reach *= 1 - ease(since / LET_GO)
      // Never picked up, it stays where it stands, whatever the hand was about to do with it.
      if (called < taken) {
        now.hold = read(keys, called).hold * (1 - ease(since / LET_GO))
        now.lift = now.near = now.tip = 0
      }
      return now
    }
    if (habit.pick === 'draw' && called <= back) {
      if (keep !== null && t > keep.back) return read(PUT_BACK, (t - keep.back) * manner.tempo)
      const aside = ease(since / 0.8)
      const away = 1 - ease(since / 0.65)
      return {
        reach: 1,
        // The fingers were perhaps still closing on it.
        hold: into < down ? now.hold : 1,
        lift: now.lift + (1 - now.lift) * aside,
        near: now.near * away,
        tip: now.tip * away,
      }
    }
    const release = Math.min(down, called + SET_DOWN)
    if (into < release)
      return {
        reach: 1,
        hold: now.hold,
        lift: now.lift * (1 - ease((since - 0.06) / (SET_DOWN - 0.1))),
        near: now.near * (1 - ease(since / 0.5)),
        tip: now.tip * (1 - ease(since / 0.26)),
      }
    return read(keys, down + into - release)
  }
  return null
}

/** The same thing done with the other hand, and this one left alone. */
const OTHER_HANDED = new WeakMap<Keys, Keys>()
function otherHanded(keys: Keys): Keys {
  const had = OTHER_HANDED.get(keys)
  if (had !== undefined) return had
  const right = /^r[xyzpwrcgh]$/
  const uses = keys.some(([, values]) => Object.keys(values).some((channel) => right.test(channel)))
  const turned = !uses
    ? keys
    : mirroredKeys(keys).map(
        ([at, values]) =>
          [
            at,
            Object.fromEntries(Object.entries(values).filter(([channel]) => !right.test(channel))),
          ] as const,
      )
  OTHER_HANDED.set(keys, turned)
  return turned
}
/** What only makes room for a neighbour is not done with the other hand instead. */
const GIVES_WAY = new Set<GestureName>(['yieldL', 'yieldR', 'shyL', 'shyR'])

/**
 * Ways of sitting that somebody settles into and stays in for a while: offsets like any other, but held.
 * Hands go where nobody else's are, over the rail in front of their own chest or up to their own face.
 */
export const ATTITUDES = {
  /** One hand over the other on the rail. */
  clasped: { rx: 0.125, rz: -0.03, rw: 34, rc: 0.4, lx: -0.12, lz: 0.03, ly: 0.036, lw: -30, lc: 0.45, lean: 4, hp: 1, shrug: -1 }, // biome-ignore format: a pose
  /** Forearms along the rail, one behind the other, the weight on them. */
  folded: { rx: 0.2, rz: -0.055, ry: 0.012, rw: 56, rc: 0.3, lx: -0.16, lz: 0.035, ly: 0.012, lw: -52, lc: 0.25, lean: 7, twist: -3, shrug: 2.5, hp: -2 }, // biome-ignore format: a pose
  /** Chin on a loose fist. */
  chin: { rx: 0.1, ry: 0.21, rz: -0.21, rp: 29, rr: 120, rc: 0.66, rg: 0.2, lx: -0.09, lz: 0.02, lw: -24, lc: 0.2, lean: 8, twist: 3, hp: 3, hr: -4 }, // biome-ignore format: a pose
  /** Sitting back out of the light, hands drawn in to the rail. */
  back: { rx: 0.02, rz: -0.05, rc: 0.3, lx: 0.0, lz: -0.04, lc: 0.35, lean: -7, hp: -2, tilt: 1.5, shrug: -2, shift: 0.012 }, // biome-ignore format: a pose
  /** The same with the other hand on top, a little nearer, and sitting straighter. */
  covered: { lx: -0.125, lz: -0.035, lw: -34, lc: 0.42, rx: 0.12, rz: 0.022, ry: 0.037, rw: 30, rc: 0.42, lean: 2, hp: 0, shrug: -1.5 }, // biome-ignore format: a pose
  /** Well forward over the rail, one hand in the other, looking up from under the brow. */
  forward: { rx: 0.13, rz: 0.0, ry: 0.004, rw: 42, rc: 0.42, lx: -0.12, lz: 0.05, ly: 0.036, lw: -36, lc: 0.4, lean: 12, shrug: 3, hp: -5 }, // biome-ignore format: a pose
  /** Two fingers at the temple, that elbow on the rail. */
  temple: { rx: 0.09, ry: 0.28, rz: -0.2, rp: 26, rw: 6, rr: 128, rc: 0.4, rg: 0.1, lx: -0.09, lz: 0.02, lw: -26, lc: 0.25, lean: 4, twist: 4, tilt: -2, hp: 2, hr: -6, hy: 3 }, // biome-ignore format: a pose
  /** A cheek on the other hand. */
  cheek: { lh: 1, lx: -0.052, ly: 0.212, lz: -0.299, lp: 38, lw: 1, lr: -119, lc: 0.72, lg: 0.02, rx: 0.09, rz: 0.02, rw: 24, rc: 0.22, lean: 8, twist: -4, hp: 3, hr: 6, hy: -3 }, // biome-ignore format: a pose
  /** Right back, a forearm along the rail and one shoulder lower than the other, in no hurry for anything. */
  lounge: { rx: 0.1, rz: -0.07, ry: 0.008, rw: 44, rc: 0.38, lx: 0.015, lz: -0.055, lw: -6, lc: 0.42, lean: -11, twist: 10, tilt: 6, hp: -5, hy: -7, hr: -5, shrug: -6.5, shift: -0.026, lid: 0.1 }, // biome-ignore format: a pose
  /** The weight on the right forearm instead. */
  propped: { rx: 0.05, rz: 0.03, rw: 26, rc: 0.18, lx: -0.05, lz: -0.05, lw: -12, lc: 0.38, lean: 4, twist: 8, tilt: -5, hr: 4, hy: -3, shift: -0.026 }, // biome-ignore format: a pose
  /** The weight on the left forearm, the right hand idle, the shoulders on a slope. */
  aslant: { rx: 0.07, rz: -0.05, rw: 14, rc: 0.35, lx: -0.05, lz: 0.055, lw: -26, lc: 0.15, lean: 3, twist: -8, tilt: 5, hr: -4, hy: 3, shift: 0.026 }, // biome-ignore format: a pose
} as const satisfies Record<string, Partial<Pose>>
export type Attitude = keyof typeof ATTITUDES

/** Seconds to settle into one, and to let it go when something is asked of them. */
const [SETTLE, ROUSE] = [1.9, 0.75]
/**
 * Nobody arrives all at once. The weight goes first, a hand after it and the other after that, and the
 * head finds its place last: how long after the start each part sets off, and how long it takes.
 */
function parting(channel: Channel, first: 'r' | 'l'): readonly [after: number, takes: number] {
  if (HANDS.test(channel)) return channel[0] === first ? [0.3, 1.8] : [0.62, 1.8]
  if (/^(h|g)/.test(channel)) return [0.75, 1.7]
  return channel === 'shift' || channel === 'lean' ? [0, 2.3] : [0.15, 2.2]
}
/** The longest any part of them takes. */
const SETTLED = 2.5
/** Off sooner than it arrives: most of the way quickly, and the last of it let down. */
const letDown = (x: number) => ease(Math.max(0, x) ** 0.8)
/** How far out to the side a hand swings on its way up to a face or down from one, and not across it. */
const AROUND = 0.075
/** How long each lasts, give or take a third. */
const HELD = 17

/**
 * The way somebody sits in the nth of their turns to settle: round their own set in one order or the other,
 * then for a while simply how they were. So each is seen in all of theirs, and never in one twice running.
 */
function ownWay(manner: Manner, n: number): Attitude | undefined {
  const ways = manner.attitudes ?? []
  if (n < 0 || ways.length === 0) return undefined
  const round = Math.floor(n / (ways.length + 1))
  const i = n % (ways.length + 1)
  if (i === ways.length) return undefined
  const first = Math.floor(chance(manner.seed + 73, round) * ways.length)
  const step = chance(manner.seed + 74, round) < 0.5 ? 1 : ways.length - 1
  return ways[(first + i * step) % ways.length]
}

/**
 * Who is at one table, by their seeds: which quarter of the while they all share each of them changes
 * in, and who is beside them. Two neighbours are always in different quarters, so they never shift
 * together; and every other chair gives way when the one beside it is already sitting like that.
 */
const TOGETHER = new Map<number, { quarter: number; gives: boolean; beside: readonly Manner[] }>()
export function seatTogether(along: readonly Manner[]): void {
  TOGETHER.clear()
  along.forEach((manner, i) => {
    const beside = [along[i - 1], along[i + 1]].filter((one) => one !== undefined)
    TOGETHER.set(manner.seed, { quarter: i % 4, gives: i % 2 === 1, beside })
  })
}

/** How long this one stays as they are, on the whole. */
const heldFor = (manner: Manner): number =>
  TOGETHER.has(manner.seed) ? HELD : HELD * (0.86 + 0.28 * chance(manner.seed + 77, 1))
/** From when, on that same count. */
export function settlesAt(manner: Manner, n: number): number {
  const place = TOGETHER.get(manner.seed)
  if (place === undefined) return moment(manner.seed + 71, n, heldFor(manner))
  return (n + 0.15 + place.quarter / 4 + 0.1 * chance(manner.seed + 71, n)) * HELD
}

/** The same with a neighbour on either side: nobody takes up a way of sitting that the next chair is in. */
export function attitudeAt(manner: Manner, n: number): Attitude | undefined {
  const way = ownWay(manner, n)
  const place = TOGETHER.get(manner.seed)
  if (way === undefined || place === undefined || !place.gives) return way
  const [from, to] = [settlesAt(manner, n), settlesAt(manner, n + 1) + SETTLED]
  for (const other of place.beside)
    for (let turn = n - 2; turn <= n + 2; turn++)
      if (
        ownWay(other, turn) === way &&
        settlesAt(other, turn) < to &&
        settlesAt(other, turn + 1) + SETTLED > from
      )
        return undefined
  return way
}

/**
 * How somebody has settled at a moment. Which way and when is chance and their own habit; what ends it is
 * only ever what has already happened, so nobody at the table can read anything into it.
 */
function settledInto(
  manner: Manner,
  busy: readonly { start: number; end: number }[],
  t: number,
): Partial<Pose> | null {
  const ways = manner.attitudes ?? []
  if (ways.length === 0) return null
  let free = 1
  for (const { start, end } of busy) {
    if (start > t) continue
    free = Math.min(free, 1 - ease((t - start) / ROUSE) * (1 - ease((t - end - 0.5) / SETTLE)))
  }
  if (free <= 0) return null
  const n = Math.floor(t / heldFor(manner))
  const pose: Partial<Pose> = {}
  // The one before last may have begun late in its turn, and still be easing off.
  for (const turn of [n - 2, n - 1, n, n + 1]) {
    const from = settlesAt(manner, turn)
    const to = settlesAt(manner, turn + 1)
    if (t <= from || t >= to + SETTLED) continue
    // A breath taken as they go, and let out once they are there.
    pose.shrug =
      (pose.shrug ?? 0) + 2.2 * free * ease((t - from) / 0.9) * (1 - ease((t - from - 1) / 1.7))
    const way = attitudeAt(manner, turn)
    if (way === undefined) continue
    const into = chance(manner.seed + 79, turn) < 0.5 ? 'r' : 'l'
    const out = chance(manner.seed + 79, turn + 1) < 0.5 ? 'r' : 'l'
    for (const [channel, value] of Object.entries(ATTITUDES[way])) {
      const at = channel as Channel
      const [after, takes] = parting(at, into)
      const [later, taking] = parting(at, out)
      const k =
        free * letDown((t - from - after) / takes) * (1 - letDown((t - to - later) / taking))
      if ((at === 'ry' || at === 'ly') && value > 0.15) {
        const [across, side] = at === 'ry' ? (['rx', -1] as const) : (['lx', 1] as const)
        pose[across] = (pose[across] ?? 0) + side * AROUND * 4 * k * (1 - k)
      }
      pose[at] = (pose[at] ?? 0) + (value - (HANDS.test(at) ? (manner.posture[at] ?? 0) : 0)) * k
    }
  }
  return pose
}

/** The gaze at a moment: the eyes jump, the head follows after and not all the way. */
export function gazeAt(looks: readonly Look[], t: number): { eyes: Look; head: Look } {
  const follow = (seconds: number, delay: number): Look => {
    let yaw = 0
    let pitch = 0
    for (const look of looks) {
      const k = ease((t - look.at - delay) / seconds)
      yaw += (look.yaw - yaw) * k
      pitch += (look.pitch - pitch) * k
    }
    return { at: t, yaw, pitch }
  }
  return { eyes: follow(0.12, 0), head: follow(0.62, 0.13) }
}

/**
 * Everything a player's body is doing at a moment.
 *
 * `beats` must be what the table saw, in order. Habits stay out of the way of them.
 */
/**
 * A look away and back that means nothing: eyes only, there in a fourteenth of a second. Nobody
 * holds a stare, and it is the eyes at rest that make a still face look made of wood.
 */
function glance(manner: Manner, t: number): { yaw: number; pitch: number } {
  const every = 2.9 + (manner.seed % 5) * 0.23
  const n = Math.floor(t / every)
  const luck = (k: number) => chance(manner.seed + k, n)
  if (luck(51) > 0.62) return { yaw: 0, pitch: 0 }
  const from = (n + 0.1 + luck(52) * 0.4) * every
  const k = ease((t - from) / 0.07) * (1 - ease((t - from - 0.3 - luck(53) * 0.7) / 0.07))
  const side = luck(54) < 0.5 ? -1 : 1
  return { yaw: side * (6 + luck(55) * 12) * k, pitch: (luck(56) * 12 - 3) * k }
}

export function poseAt(
  manner: Manner,
  beats: readonly Beat[],
  looks: readonly Look[],
  t: number,
  stands: readonly Stand[] = [],
): Pose {
  const pose = rest()
  for (const [channel, value] of Object.entries(manner.posture)) pose[channel as Channel] += value

  let busy = 0
  let shut = blink(t, manner)
  const asked = stands.map(({ up, down }) => ({ start: up, end: down + SIT_DOWN }))
  for (const beat of beats)
    if (beat.at <= t) asked.push({ start: beat.at, end: beat.at + beatLength(beat) / manner.tempo })
  for (const beat of beats) {
    const since = (t - beat.at) * manner.tempo
    const length = beatLength(beat)
    if (since > 0 && since < length + TRAILS) {
      // With the right hand full when it was asked, the left does it.
      const full =
        beat.gesture !== 'draw' &&
        ((carriedAt(manner, beats, stands, beat.at)?.hold ?? 0) > HAD ||
          smoking(beats, manner, beat.at))
      const keys = keysOf(beat)
      if (full && !GIVES_WAY.has(beat.gesture)) pose.left = 1
      addGesture(
        pose,
        full ? otherHanded(keys) : keys,
        since,
        manner,
        1,
        looseness(beat.gesture, since),
      )
      shut = Math.max(shut, shutFor(since - (DONE[beat.gesture] ?? Number.POSITIVE_INFINITY)))
      busy = Math.max(busy, ease(since / 0.4) * ease((length - since) / 0.4))
    }
  }

  const n = Math.floor(t / manner.habitEvery)
  // One begun late in its turn runs on into the next, which waits for it.
  for (const turn of [n - 1, n]) {
    const habit = habitAt(manner, turn)
    // Its hands are wanted from here, and are given back some time after.
    if (habit !== null) asked.push(habit)
    if (habit === null || t <= habit.start || t >= habit.end) continue
    if (begunAt(manner, beats, stands, turn) === null) continue
    // Still with a cigar from the last time, they have that to put down first.
    if (stillFull(manner, beats, stands, habit.start)) continue
    // Once begun, whatever the table asks of them ends it, but only from then on: at a real table nobody knows what is coming, and a glass
    // at the lips has to be put down, not vanish.
    let left = 1
    for (const beat of beats) {
      if (beat.at > t || beat.at <= habit.start) continue
      left = Math.min(left, 1 - ease((t - beat.at) / LET_GO))
    }
    if (left <= 0) continue
    const doing = rest()
    addGesture(doing, habit.pick, (t - habit.start) * manner.tempo, manner)
    for (const channel of CARRIED) doing[channel] = 0
    for (const channel of CHANNELS) pose[channel] += doing[channel] * left
  }

  const keep = kept(manner, beats, stands, t)
  if (keep !== null) {
    asked.push({ start: keep.from, end: keep.done })
    if (t > keep.back && t < keep.done) {
      const putting = rest()
      addGesture(putting, PUT_BACK, (t - keep.back) * manner.tempo, manner)
      for (const channel of CARRIED) putting[channel] = 0
      for (const channel of CHANNELS) pose[channel] += putting[channel]
    }
  }
  const has = carriedAt(manner, beats, stands, t)
  if (has !== null) for (const channel of CARRIED) pose[channel] = has[channel]

  const up = rising(stands, t)
  const at = settledInto(manner, asked, t)
  if (at !== null)
    for (const [channel, value] of Object.entries(at)) pose[channel as Channel] += value
  if (up !== null) {
    const { rise, plant } = up
    const theirs: Partial<Pose> = STANCES[manner.stance ?? 'rail']
    const tight = stands.findLast(({ up }) => up <= t)?.room === 'r'
    const stance = tight ? mirrored(theirs) : theirs
    // What a gesture is doing with a hand, it does as much higher as they are standing; a hand that is
    // doing nothing goes where this stance rests it.
    const busyHand = { r: ease(pose.ry / 0.2), l: ease(pose.ly / 0.2) }
    for (const channel of CHANNELS) {
      const side = HANDS.test(channel) ? (channel[0] as 'r' | 'l') : null
      const value = stance[channel] ?? 0
      // The palms go down where they lie, and are drawn in to the rail as the weight comes up.
      // A hand is put somewhere: it does not matter where it lay when they were sitting.
      if (side === null) pose[channel] += value * plant
      else
        pose[channel] +=
          (value - (manner.posture[channel] ?? 0)) *
          (/[xyz]/.test(channel) ? rise : plant) *
          (1 - busyHand[side])
    }
    pose.ry += RISE * rise * busyHand.r
    pose.ly += RISE * rise * busyHand.l
    // Upright for a fist in the air; over the rail to wait.
    const thrown = Math.max(busyHand.r, busyHand.l)
    pose.lean += up.lean - ((stance.lean ?? 0) - 6) * rise * thrown
    pose.hp += up.hp
    pose.shrug += up.shrug
    pose.rise = rise
    pose.plant = plant
    pose.step = up.step
    // Nerves: the weight from one foot to the other, and fingers that cannot keep still.
    const nerves = rise * (1 - thrown)
    const foot = settled(manner.seed + 61, t, 2.6)
    pose.shift += foot * 0.024 * nerves
    pose.tilt += foot * 2.2 * nerves
    const fidget = chance(manner.seed + 41, Math.floor(t / 2.6)) < 0.45 ? (t % 2.6) / 2.6 : 0
    pose.drum += Math.sin(Math.PI * fidget) ** 0.5 * 0.7 * nerves
  }

  // Breath, and the slow drift of somebody who is not a statue. The rates share no factor.
  const p = manner.seed * 1.7
  const still = 1 - 0.5 * busy
  const breath = breathing(t / manner.breath + p) * still
  const seat = settled(manner.seed + 21, t, 11)
  pose.swell += breath
  pose.shrug += breath * 1.1
  pose.lean +=
    breath * 0.6 + (settled(manner.seed + 23, t, 13) * 2.2 + Math.sin(t * 0.31 + p) * 0.3) * still
  pose.twist += (settled(manner.seed + 25, t, 9) * 3 + Math.sin(t * 0.23 + p * 2) * 0.5) * still
  pose.tilt += (seat * 2 + Math.sin(t * 0.19 + p * 3) * 0.3) * still
  pose.shift += seat * 0.014 * still
  pose.hr += (settled(manner.seed + 27, t, 7) * 2.4 + Math.sin(t * 0.41 + p) * 0.5) * still
  pose.hp += Math.sin(t * 0.53 + p * 2) * 0.5 - breath * 0.4
  pose.roll = t * 11
  pose.rc += Math.max(0, Math.sin(t * 0.9 + p)) * 0.06
  pose.lc += Math.max(0, Math.sin(t * 0.7 + p * 2)) * 0.06

  pose.part += Math.max(0, Math.sin(t * 0.37 + p * 4)) * 0.1
  pose.squint += (pose.smileL + pose.smileR) * 0.25

  const { eyes, head } = gazeAt(looks, t)
  pose.hy += head.yaw * 0.62
  pose.hp += head.pitch * 0.55
  pose.twist += head.yaw * 0.1
  pose.gy += eyes.yaw - head.yaw * 0.72
  pose.gp += eyes.pitch - head.pitch * 0.55
  // Small darts of the eye while the head is still.
  const beat = t * 1.7 + p
  const dart = Math.floor(beat)
  const landed = ease((beat - dart) / 0.1)
  for (const [channel, seed, wide] of [
    ['gy', 5, 3.6],
    ['gp', 6, 2.4],
  ] as const) {
    const [was, is] = [chance(manner.seed + seed, dart - 1), chance(manner.seed + seed, dart)]
    pose[channel] += (was + (is - was) * landed - 0.5) * wide
  }
  const away = glance(manner, t)
  pose.gy += away.yaw * (1 - busy)
  pose.gp += away.pitch * (1 - busy)
  // Eyes that go a long way shut on the way there.
  let from = 0
  for (const look of looks) {
    if (look.at > t) break
    if (Math.abs(look.yaw - from) > 24 && t - look.at < 0.5)
      shut = Math.max(shut, shutFor(t - look.at))
    from = look.yaw
  }
  // The lid follows the eye down, and a blink closes whatever is left.
  pose.lid += Math.max(-0.12, pose.gp * 0.011)
  pose.lid += (1 - pose.lid) * shut
  return pose
}
