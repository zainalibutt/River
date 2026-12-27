/** Small drawings for the things in the trunk that cannot be photographed. */

import type { ReactNode } from 'react'
import type { EmoteName } from './emotes'
import type { Wardrobe } from './wardrobe'

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const // biome-ignore format: one pen
const Sign = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    {children}
  </svg>
)

export const EMOTE_SIGNS: Record<EmoteName, ReactNode> = {
  // The end of a sleeve, a band of shirt, and the link through it.
  cuffs: (
    <Sign>
      <path d="M8 16L36 11L42 45L14 51Z" fill="currentColor" />
      <path d="M38.5 12.5L49 10.7L54.8 41.5L44.3 43.4Z" {...line} />
      <circle cx="46.6" cy="27" r="3.6" fill="#a88238" />
      <path d="M50 11C55 8 59 11 59 16M55 41C60 41 62 37 61 32" {...line} opacity="0.55" />
    </Sign>
  ),
  // A back bent from the hip, and an arm across.
  bow: (
    <Sign>
      <circle cx="47" cy="22" r="6.4" fill="currentColor" />
      <path d="M40 25C30 21 21 25 19 35L17 56M27 34L28 56" {...line} strokeWidth={5.4} />
      <path d="M33 27L38 38L27 40" {...line} strokeWidth={3.6} />
      <path d="M52 34C52 41 48 46 42 48" {...line} opacity="0.5" />
      <path d="M46 45L41.5 48.2L46 51" {...line} opacity="0.5" />
    </Sign>
  ),
  wink: (
    <Sign>
      <path d="M6 31C11 23 21 23 26 31C21 38 11 38 6 31Z" {...line} />
      <circle cx="16" cy="31" r="4.4" fill="currentColor" />
      <path d="M38 30C43 36 53 36 58 30M41 35L39 39M48 36.6V41M55 35L57 39" {...line} />
      <path d="M7 19C12 14 20 14 25 18M39 21C44 18 52 18 57 22" {...line} strokeWidth={3} />
      <path d="M24 50C30 55 38 54 43 47" {...line} stroke="#8a1f2e" />
    </Sign>
  ),
  // Four knuckles, and a gold piece on its edge between two of them.
  coin: (
    <Sign>
      <path
        d="M5 54C5 44 7 41 12 41C17 41 18 44 18 47C18 43 21 40 26 40C31 40 32 44 32 47C32 43 35 40 40 40C45 40 46 44 46 47C46 44 48 42 52 42C57 42 59 45 59 54"
        {...line}
        strokeWidth={3}
      />{' '}
      {/* biome-ignore format: a hand */}
      <ellipse cx="33" cy="24" rx="6" ry="11.5" fill="#b98a35" stroke="currentColor" strokeWidth="2" transform="rotate(24 33 24)" />{' '}
      {/* biome-ignore format: a coin */}
      <path d="M12 31C14 22 18 16 23 13M45 14C50 18 53 24 54 31" {...line} opacity="0.5" />
    </Sign>
  ),
  turn: (
    <Sign>
      <circle cx="32" cy="12" r="6" fill="currentColor" />
      <path
        d="M24 22H40L37 38L36 48H28L27 38Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />{' '}
      {/* biome-ignore format: a coat */}
      <path d="M19 41C9 43 6 47 9 50.500C14 56 50 56 55 50.500C58 47 55 43 46 41" {...line} />
      <path d="M50.500 37L45 40.800L49.500 46" {...line} />
    </Sign>
  ),
}

const head = <ellipse cx="32" cy="21" rx="7.500" ry="9.500" fill="#1a0c0a" />
export const WRAP_SIGNS: Record<Wardrobe['wrap'], ReactNode> = {
  close: (
    <Sign>
      <path
        d="M32 6C20 6 18 17 19 26C19.500 33 17 36 14 42C22 49 42 49 50 42C47 36 44.500 33 45 26C46 17 44 6 32 6Z"
        fill="currentColor"
      />{' '}
      {/* biome-ignore format: a scarf */}
      {head}
    </Sign>
  ),
  cowl: (
    <Sign>
      <path
        d="M32 6C20 6 18 17 19 26C19.500 32 16 34 9 38C15 50 25 58 32 60C39 58 49 50 55 38C48 34 44.500 32 45 26C46 17 44 6 32 6Z"
        fill="currentColor"
      />{' '}
      {/* biome-ignore format: a scarf */}
      <path d="M14 41C23 48 41 48 50 41M20 48C27 53 37 53 44 48" {...line} stroke="#1a0c0a" strokeWidth={1.6} />{' '}
      {/* biome-ignore format: two folds */}
      {head}
    </Sign>
  ),
  tail: (
    <Sign>
      <path
        d="M32 6C20 6 18 17 19 26C19.500 33 17 36 14 42C20 47 28 48 34 48L35 61H45L45 46C47 45 49 43.500 50 42C47 36 44.500 33 45 26C46 17 44 6 32 6Z"
        fill="currentColor"
      />{' '}
      {/* biome-ignore format: a scarf */}
      <path d="M35 47L36 36M40 58V44" {...line} stroke="#1a0c0a" strokeWidth={1.6} />
      {head}
    </Sign>
  ),
}
