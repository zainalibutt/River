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
/** Everybody in the carriage: the players and the conductor who deals to them. */
export const EVERYONE = [...CAST_IDS, 'albin'] as const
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

/** Who these people are, in the only terms the table can show: how they sit and how they move. */
export const STYLISED_CAST: Readonly<Record<StylisedId, CastMember>> = {
  okoro: {
    name: 'Okoro',
    role: 'The veteran regular',
    asset: asset('okoro'),
    drink: 'tumbler',
    manner: {
      seed: 1,
      tempo: 0.88,
      size: 1.05,
      posture: { lean: -3, smileL: 0.22, smileR: 0.3, lx: -0.03, rx: 0.03, rc: 0.12, lc: 0.12 },
      habits: ['drum', 'sip', 'riffle', 'stretch', 'sip'],
      habitEvery: 8.5,
      blinkEvery: 4.4,
      breath: 4.6,
    },
  },
  marlowe: {
    name: 'Marlowe',
    role: 'The composed professional',
    asset: asset('marlowe'),
    drink: 'espresso',
    manner: {
      seed: 2,
      tempo: 1,
      size: 0.7,
      posture: { lean: 1, hp: 1, tight: 0.15, lz: 0.02, lx: -0.04, lw: 6 },
      habits: ['cuffs', 'sip', 'drum', 'think', 'riffle'],
      habitEvery: 11,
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
      tempo: 0.94,
      size: 1.1,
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
      habitEvery: 9,
      blinkEvery: 3.8,
      breath: 4.8,
      stance: 'hip',
    },
  },
  wren: {
    name: 'Wren',
    role: 'The ambitious newcomer',
    asset: asset('wren'),
    drink: 'mug',
    manner: {
      seed: 4,
      tempo: 1.18,
      size: 1.35,
      posture: { lean: 4, browUpL: 0.25, browUpR: 0.25, rx: 0.05, lx: -0.05, rz: 0.01, rc: 0.1 },
      habits: ['glasses', 'sip', 'riffle', 'glasses', 'stretch'],
      habitEvery: 6.5,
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
      tempo: 0.92,
      size: 0.5,
      posture: { lean: 2, hp: 2, rx: 0.07, lx: -0.07, rw: 10, lw: 10, rc: 0.15, lc: 0.15 },
      habits: ['think', 'sip'],
      habitEvery: 14,
      blinkEvery: 6,
      breath: 5.6,
    },
  },
  dolores: {
    name: 'Dolores',
    role: 'The eccentric',
    asset: asset('dolores'),
    drink: 'tea',
    manner: {
      seed: 6,
      tempo: 1.06,
      size: 1.2,
      posture: { lean: 0, tilt: -2, hr: -4, browUpR: 0.4, frown: 0.12, lw: -4 },
      habits: ['glasses', 'sip', 'drum', 'cuffs', 'sip'],
      habitEvery: 7.5,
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
      tempo: 1.1,
      size: 1.4,
      posture: {
        lean: -2,
        twist: -4,
        smileL: 0.3,
        smileR: 0.4,
        browUpL: 0.15,
        rx: 0.06,
        rc: 0.1,
        lw: 8,
      },
      habits: ['sip', 'drum', 'riffle', 'cuffs', 'stretch', 'sip'],
      habitEvery: 7,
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
      tempo: 0.97,
      size: 0.75,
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
      habitEvery: 10,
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
      tempo: 1.05,
      size: 0.8,
      posture: { lean: 3, hp: 2, smileL: 0.12, smileR: 0.12, lc: 0.2, rc: 0.15 },
      habits: ['cuffs', 'nod'],
      habitEvery: 12,
      blinkEvery: 4.8,
      breath: 4.9,
    },
  },
}
