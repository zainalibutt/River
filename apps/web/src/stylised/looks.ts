/**
 * Whole looks: the house's, put together by somebody who knows how, and the viewer's own, kept on hooks.
 *
 * One of the house's changes what somebody has on and never who they are. Hair, face and skin stay as
 * they were, and nothing in one is for sale, so all of it can be worn to the table at once.
 */

import { FREE_JACKETS, FREE_OUTFITS, readLook, type Wardrobe, WOUND } from './wardrobe'

type Dressed = Omit<Wardrobe, 'build' | 'cut' | 'hair' | 'skin' | 'beard' | 'lips' | 'wrap' | 'print' | 'wrist' | 'ring' | 'neck'> // biome-ignore format: one thing

/** What a look does not mention is not worn. */
const NOTHING: Dressed = {
  outfit: 'dinner',
  jacket: 0,
  accent: 4,
  weave: 'plain',
  eyes: 'none',
  pin: 'none',
  pocket: 'none',
  ears: 'none',
  hat: 'none',
  gloves: 'none',
}

export interface Look {
  id: string
  name: string
  wear: Partial<Dressed>
}

export const LOOKS: readonly Look[] = [
  { id: 'regular', name: 'The regular', wear: { jacket: 1, pocket: 'square' } },
  { id: 'riviera', name: 'Riviera', wear: { jacket: 5, accent: 0, pin: 'flower', pocket: 'points' } },
  { id: 'solicitor', name: 'Bad news', wear: { outfit: 'waistcoat', jacket: 8, weave: 'pinstripe', eyes: 'halfmoon', hat: 'bowler', accent: 10 } },
  { id: 'informant', name: 'The informant', wear: { outfit: 'roll', jacket: 8, weave: 'windowpane', hat: 'homburg', eyes: 'tinted' } },
  { id: 'porter', name: 'Night porter', wear: { outfit: 'mandarin', jacket: 2, accent: 1, hat: 'pillbox', gloves: 'white' } },
  { id: 'magician', name: 'The magician', wear: { weave: 'velvet', accent: 0, eyes: 'monocle', hat: 'topper', pocket: 'puff', gloves: 'white' } },
  { id: 'professor', name: 'Bad at maths', wear: { outfit: 'roll', jacket: 10, weave: 'houndstooth', eyes: 'round', accent: 7, pocket: 'square' } },
  { id: 'rope', name: 'Velvet rope', wear: { outfit: 'silk', jacket: 4, weave: 'velvet', accent: 9, pin: 'star', ears: 'studs' } },
  { id: 'diplomat', name: 'The diplomat', wear: { outfit: 'mandarin', jacket: 9, weave: 'brocade', accent: 1, eyes: 'square' } },
  { id: 'countess', name: 'The countess', wear: { outfit: 'gown', jacket: 6, accent: 10, ears: 'strands', gloves: 'silk' } },
  { id: 'box', name: 'Box five', wear: { outfit: 'gown', jacket: 3, weave: 'velvet', accent: 4, ears: 'pearls', gloves: 'white' } },
  { id: 'burglar', name: 'Burglar, retired', wear: { outfit: 'roll', eyes: 'tinted', gloves: 'black' } },
] // biome-ignore format: a look a line

/** Somebody in one of the house's looks. */
export function inLook(now: Wardrobe, look: Look): Wardrobe {
  return readLook({ ...now, ...NOTHING, ...look.wear })
}

/** Whether that is what they have on, however they came by it. */
export function isIn(now: Wardrobe, look: Look): boolean {
  const all = { ...NOTHING, ...look.wear }
  return (Object.keys(all) as (keyof Dressed)[]).every((part) => {
    // Under something wound round the head there is no telling.
    if ((part === 'hat' || part === 'ears') && WOUND.includes(now.cut)) return true
    return now[part] === all[part]
  })
}

/** Everything in the house's looks is in everybody's trunk. */
export const isFree = ({ wear }: Look): boolean =>
  (wear.jacket ?? 0) < FREE_JACKETS &&
  FREE_OUTFITS.some((outfit) => outfit === (wear.outfit ?? 'dinner'))

/** How many of their own somebody can keep. */
export const HOOKS = 4
const KEY = 'river-looks'

/** The looks on the hooks, with nothing on a hook that is empty or cannot be read. */
export function kept(): (Wardrobe | null)[] {
  let saved: unknown = null
  try {
    saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Nothing was kept, or nothing that makes sense.
  }
  return Array.from({ length: HOOKS }, (_, i) => {
    const one: unknown = Array.isArray(saved) ? saved[i] : null
    return typeof one === 'object' && one !== null ? readLook(one) : null
  })
}

export function hang(all: readonly (Wardrobe | null)[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // They last for this visit only.
  }
}
