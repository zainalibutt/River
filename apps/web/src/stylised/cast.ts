import type { Manner } from './motion'

export const CAST_IDS = [
  'okoro',
  'marlowe',
  'ines',
  'wren',
  'sato',
  'dolores',
  'rafa',
  'noor',
] as const
/** Everybody in the carriage: the players, the conductor, and the viewer's own two builds. */
export const EVERYONE = [...CAST_IDS, 'albin', 'avery', 'quinn'] as const
export type StylisedId = (typeof EVERYONE)[number]

export type Drink = 'tumbler' | 'martini' | 'tea' | 'mug' | 'cup' | 'espresso' | 'flute'

export interface CastMember {
  name: string
  role: string
  asset: string
  manner: Manner
  /** What stands at their right hand, if anything. */
  drink?: Drink
}

const asset = (id: StylisedId) => `/assets/stylised/${id}.glb`

/** The viewer's own player does what the viewer does, when they do it, and otherwise sits quietly. */
const OWN: Manner = {
  seed: 10,
  tempo: 1,
  size: 0.6,
  posture: { lean: 1, tight: 0.1 },
  habits: ['drum', 'cuffs', 'riffle'],
  habitEvery: 16.7,
  blinkEvery: 4.1,
  breath: 4.7,
}

/** Who these people are, in the only terms the table can show: how they sit and how they move. */
export const STYLISED_CAST: Readonly<Record<StylisedId, CastMember>> = {
  okoro: {
    name: 'Okoro',
    role: 'The veteran regular',
    asset: asset('okoro'),
    drink: 'tumbler',
    manner: {
      seed: 1,
      tempo: 0.84,
      size: 0.74,
      posture: { lean: -3, smileL: 0.1, smileR: 0.16, lx: -0.03, rx: 0.03, rc: 0.12, lc: 0.12 },
      habits: ['drum', 'sip', 'riffle', 'cuffs', 'sip'],
      habitEvery: 11.1,
      blinkEvery: 4.4,
      breath: 4.6,
    },
  },
  marlowe: {
    name: 'Marlowe',
    role: 'The composed professional',
    asset: asset('marlowe'),
    drink: 'martini',
    manner: {
      seed: 2,
      tempo: 0.96,
      size: 0.49,
      posture: { lean: 1, hp: 1, tight: 0.15, lz: 0.02, lx: -0.04, lw: 6 },
      habits: ['cuffs', 'sip', 'drum', 'think', 'riffle'],
      habitEvery: 14.3,
      blinkEvery: 5.2,
      breath: 5,
      stance: 'hip',
    },
  },
  ines: {
    name: 'Ines',
    role: 'The high roller',
    asset: asset('ines'),
    drink: 'martini',
    manner: {
      seed: 3,
      tempo: 0.9,
      size: 0.77,
      posture: {
        lean: 2,
        twist: 7,
        hy: -5,
        hr: 3,
        smileR: 0.35,
        lx: -0.1,
        lz: -0.02,
        lw: 14,
        browUpR: 0.2,
      },
      habits: ['sip', 'riffle', 'think', 'sip'],
      habitEvery: 11.7,
      blinkEvery: 3.8,
      breath: 4.8,
      stance: 'hip',
    },
  },
  wren: {
    name: 'Wren',
    role: 'The ambitious newcomer',
    asset: asset('wren'),
    drink: 'tumbler',
    manner: {
      seed: 4,
      tempo: 1.04,
      size: 0.85,
      posture: { lean: 4, browUpL: 0.1, browUpR: 0.1, rx: 0.05, lx: -0.05, rz: 0.01, rc: 0.1 },
      habits: ['glasses', 'sip', 'riffle', 'glasses', 'drum'],
      habitEvery: 8.5,
      blinkEvery: 2.9,
      breath: 3.7,
    },
  },
  sato: {
    name: 'Sato',
    role: 'The quiet strategist',
    asset: asset('sato'),
    drink: 'cup',
    manner: {
      seed: 5,
      tempo: 0.88,
      size: 0.45,
      posture: { lean: 2, hp: 2, rx: 0.07, lx: -0.07, rw: 10, lw: 10, rc: 0.15, lc: 0.15 },
      habits: ['think', 'sip'],
      habitEvery: 18.2,
      blinkEvery: 6,
      breath: 5.6,
    },
  },
  dolores: {
    name: 'Dolores',
    role: 'The eccentric',
    asset: asset('dolores'),
    drink: 'flute',
    manner: {
      seed: 6,
      tempo: 1.02,
      size: 0.84,
      posture: { lean: 0, tilt: -2, hr: -4, browUpR: 0.25, frown: 0.08, lw: -4 },
      habits: ['glasses', 'sip', 'drum', 'cuffs', 'sip'],
      habitEvery: 9.8,
      blinkEvery: 3.4,
      breath: 4.2,
      stance: 'hip',
    },
  },
  rafa: {
    name: 'Rafa',
    role: 'The showman',
    asset: asset('rafa'),
    drink: 'flute',
    manner: {
      seed: 8,
      tempo: 1.04,
      size: 0.85,
      posture: {
        lean: -2,
        twist: -4,
        smileL: 0.12,
        smileR: 0.24,
        rx: 0.06,
        rc: 0.1,
        lw: 8,
      },
      habits: ['sip', 'drum', 'riffle', 'cuffs', 'cuffs', 'sip'],
      habitEvery: 9.1,
      blinkEvery: 4,
      breath: 4.4,
    },
  },
  noor: {
    name: 'Noor',
    role: 'The barrister',
    asset: asset('noor'),
    drink: 'tumbler',
    manner: {
      seed: 9,
      tempo: 0.93,
      size: 0.53,
      posture: {
        lean: 3,
        hp: 3,
        tilt: 2,
        browUpL: 0.1,
        tight: 0.1,
        lx: -0.05,
        rx: 0.05,
        lw: 10,
        rw: 6,
      },
      habits: ['think', 'sip', 'cuffs', 'riffle'],
      habitEvery: 13,
      blinkEvery: 4.6,
      breath: 5.2,
      stance: 'hip',
    },
  },
  albin: {
    name: 'Albin',
    role: 'The conductor',
    asset: asset('albin'),
    manner: {
      seed: 7,
      tempo: 1.01,
      size: 0.56,
      posture: { lean: 3, hp: 2, smileL: 0.12, smileR: 0.12, lc: 0.2, rc: 0.15 },
      habits: ['cuffs', 'nod'],
      habitEvery: 15.6,
      blinkEvery: 4.8,
      breath: 4.9,
    },
  },
  avery: { name: 'Avery', role: 'The viewer', asset: asset('avery'), manner: OWN },
  quinn: { name: 'Quinn', role: 'The viewer', asset: asset('quinn'), manner: OWN },
}
