/**
 * What a player wears, as the table is told it.
 *
 * It is all choices from short lists, so that nothing else can be sent from one browser to another by way
 * of a coat. It is for show: no hand, chip or read of anybody depends on it.
 */

export const LOOK_KINDS = {
  build: ['avery', 'quinn'],
  cut: ['side', 'slick', 'crop', 'curls', 'bob', 'waves', 'bun', 'afro', 'turban', 'scarf', 'none'],
  outfit: [
    ...(['dinner', 'silk', 'roll', 'waistcoat', 'mandarin', 'gown'] as const),
    ...(['luggage', 'commuter', 'dining', 'chairman', 'lastword', 'nocturne'] as const),
  ],
  eyes: ['none', 'round', 'square', 'monocle', 'halfmoon', 'tinted'],
  beard: ['none', 'moustache', 'goatee', 'full'],
  /** What is on the lips, for the build that has it where the other has a beard. */
  lips: ['rose', 'bare', 'brick', 'oxblood', 'plum'],
  pin: ['none', 'flower', 'star', 'feather', 'pearl'],
  pocket: ['none', 'square', 'points', 'puff'],
  ears: ['none', 'drops', 'studs', 'hoops', 'pearls', 'strands'],
  hat: ['none', 'homburg', 'topper', 'bowler', 'pillbox'],
  gloves: ['none', 'white', 'black', 'silk'],
  weave: ['plain', 'pinstripe', 'windowpane', 'houndstooth', 'velvet', 'brocade'],
  wrap: ['close', 'cowl', 'tail'],
  print: ['plain', 'edged', 'spots', 'leaves'],
  wrist: ['plain', 'stationmaster', 'moonphase'],
  ring: ['none', 'signet'],
  neck: ['none', 'silk'],
} as const
/** The parts that are a colour, and how many there are of each. */
export const LOOK_COLOURS = { jacket: 18, accent: 12, hair: 10, skin: 10 } as const

type Kinds = {
  -readonly [K in keyof typeof LOOK_KINDS]: (typeof LOOK_KINDS)[K][number]
}
export type PlayerLook = Kinds & Record<keyof typeof LOOK_COLOURS, number>

/** What has to be bought, and the thing in the boutique that it is. */
const BOUGHT: Partial<Record<keyof Kinds, Readonly<Record<string, string>>>> = {
  outfit: {
    luggage: 'suit-lost-luggage',
    commuter: 'suit-commuter',
    dining: 'suit-dining-car',
    chairman: 'suit-chairman',
    lastword: 'suit-last-word',
    nocturne: 'dress-nocturne',
  },
  wrist: { stationmaster: 'wrist-stationmaster', moonphase: 'wrist-moonphase' },
  ring: { signet: 'hand-signet' },
  neck: { silk: 'neck-white-silk' },
}

/** What each build comes in. */
const SAME = {
  eyes: 'none',
  beard: 'none',
  lips: 'rose',
  pin: 'none',
  hat: 'none',
  gloves: 'none',
  weave: 'plain',
  wrap: 'close',
  print: 'plain',
  wrist: 'plain',
  ring: 'none',
  neck: 'none',
  hair: 1,
  skin: 2,
} as const
export const OWN_LOOKS: Readonly<Record<PlayerLook['build'], PlayerLook>> = {
  avery: { ...SAME, build: 'avery', cut: 'side', outfit: 'dinner', pocket: 'square', ears: 'none', jacket: 1, accent: 4 }, // biome-ignore format: one row
  quinn: { ...SAME, build: 'quinn', cut: 'bob', outfit: 'silk', pocket: 'none', ears: 'drops', jacket: 0, accent: 0 }, // biome-ignore format: one row
}

/** A look read back from wherever it was, with anything it does not say, or says wrong, as it came. */
export function readLook(kept: unknown): PlayerLook {
  if (kept === null || typeof kept !== 'object') return OWN_LOOKS.avery
  const said = { ...(kept as Record<string, unknown>) }
  // A square used to be one of the things a lapel could have, and now has a pocket of its own.
  if (typeof said.pin === 'string' && said.pocket === undefined) {
    said.pocket = said.pin === 'square' ? 'square' : 'none'
    if (said.pin === 'square') said.pin = 'none'
  }
  const own = said.build === 'quinn' ? OWN_LOOKS.quinn : OWN_LOOKS.avery
  const kinds = Object.entries(LOOK_KINDS).map(([kind, list]) => {
    const value = said[kind]
    const good = (list as readonly unknown[]).includes(value)
    return [kind, good ? value : own[kind as keyof PlayerLook]]
  })
  const colours = Object.entries(LOOK_COLOURS).map(([kind, below]) => {
    const value = said[kind]
    const good = typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < below
    return [kind, good ? value : own[kind as keyof PlayerLook]]
  })
  const look = Object.fromEntries([...kinds, ...colours]) as PlayerLook
  return look.build === 'quinn' ? { ...look, beard: 'none' } : { ...look, lips: 'rose' }
}

/** What of a look has to have been bought, by the names the boutique has for it. */
export function boughtIn(look: PlayerLook): string[] {
  return Object.entries(BOUGHT).flatMap(([part, items]) => {
    const item = items[look[part as keyof Kinds]]
    return item === undefined ? [] : [item]
  })
}

/** The look with whatever is not theirs taken off, and what the build came in put back. */
export function lookOf(look: PlayerLook, owned: readonly string[]): PlayerLook {
  const own = OWN_LOOKS[look.build]
  const worn = Object.entries(BOUGHT).map(([part, items]) => {
    const value = look[part as keyof Kinds]
    const item = items[value]
    return [part, item === undefined || owned.includes(item) ? value : own[part as keyof Kinds]]
  })
  return { ...look, ...(Object.fromEntries(worn) as Partial<PlayerLook>) }
}
