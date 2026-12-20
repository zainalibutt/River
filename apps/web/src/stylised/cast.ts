import type { Manner } from './motion'

export const CAST_IDS = ['okoro', 'marlowe', 'ines', 'wren', 'sato', 'dolores'] as const
/** Everybody in the carriage: the six players and the conductor who deals to them. */
export const EVERYONE = [...CAST_IDS, 'albin'] as const
export type StylisedId = (typeof EVERYONE)[number]

export interface CastMember {
  name: string
  role: string
  asset: string
  manner: Manner
}

const asset = (id: StylisedId) => `/assets/stylised/${id}.glb`

/** Who these people are, in the only terms the table can show: how they sit and how they move. */
export const STYLISED_CAST: Readonly<Record<StylisedId, CastMember>> = {
  okoro: {
    name: 'Okoro',
    role: 'The veteran regular',
    asset: asset('okoro'),
    manner: {
      seed: 1,
      tempo: 0.88,
      size: 1.05,
      posture: { lean: -3, smileL: 0.22, smileR: 0.3, lx: -0.03, rx: 0.03, rc: 0.12, lc: 0.12 },
      habits: ['riffle', 'nod', 'riffle', 'stretch'],
      habitEvery: 8.5,
      blinkEvery: 4.4,
      breath: 4.6,
    },
  },
  marlowe: {
    name: 'Marlowe',
    role: 'The composed professional',
    asset: asset('marlowe'),
    manner: {
      seed: 2,
      tempo: 1,
      size: 0.7,
      posture: { lean: 1, hp: 1, tight: 0.15, lz: 0.02, lx: -0.04, lw: 6 },
      habits: ['cuffs', 'riffle', 'think'],
      habitEvery: 11,
      blinkEvery: 5.2,
      breath: 5,
    },
  },
  ines: {
    name: 'Ines',
    role: 'The high roller',
    asset: asset('ines'),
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
      habits: ['think', 'riffle', 'nod'],
      habitEvery: 9,
      blinkEvery: 3.8,
      breath: 4.8,
    },
  },
  wren: {
    name: 'Wren',
    role: 'The ambitious newcomer',
    asset: asset('wren'),
    manner: {
      seed: 4,
      tempo: 1.18,
      size: 1.35,
      posture: { lean: 4, browUpL: 0.25, browUpR: 0.25, rx: 0.05, lx: -0.05, rz: 0.01, rc: 0.1 },
      habits: ['glasses', 'stretch', 'riffle', 'glasses'],
      habitEvery: 6.5,
      blinkEvery: 2.9,
      breath: 3.7,
    },
  },
  sato: {
    name: 'Sato',
    role: 'The quiet strategist',
    asset: asset('sato'),
    manner: {
      seed: 5,
      tempo: 0.92,
      size: 0.5,
      posture: { lean: 2, hp: 2, rx: 0.07, lx: -0.07, rw: 10, lw: 10, rc: 0.15, lc: 0.15 },
      habits: ['think'],
      habitEvery: 14,
      blinkEvery: 6,
      breath: 5.6,
    },
  },
  dolores: {
    name: 'Dolores',
    role: 'The eccentric',
    asset: asset('dolores'),
    manner: {
      seed: 6,
      tempo: 1.06,
      size: 1.2,
      posture: { lean: 0, tilt: -2, hr: -4, browUpR: 0.4, frown: 0.12, lw: -4 },
      habits: ['glasses', 'riffle', 'cuffs', 'think'],
      habitEvery: 7.5,
      blinkEvery: 3.4,
      breath: 4.2,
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
