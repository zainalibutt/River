'use client'

import { type ComponentProps, useEffect } from 'react'
import { boughtLook, type Objects } from './boutique-link'
import { Boutique, useBoutique } from './boutique-tag'
import { EmoteFan } from './emote-fan'
import { KEEPSAKES, keep, NAMES } from './keepsakes'

/** What is for sale for the table, as it looks from the chair. */
export const objects: Objects = Object.fromEntries(
  KEEPSAKES.map((id) => [
    id,
    () => (
      // biome-ignore lint/performance/noImgElement: a small still, already the size it is shown at
      <img
        src={`/assets/stylised/keepsakes/${id}.webp`}
        alt={NAMES[id]}
        width={560}
        height={420}
        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 6 }}
      />
    ),
  ]),
)

/** Puts whatever of the player's is out at the moment on the rail by their hand. */
function OnRail() {
  const owned = useBoutique()?.owned
  useEffect(() => {
    const out = owned === undefined ? null : boughtLook(owned).keepsake
    if (out !== null && out !== 'cigarette') keep(out)
  }, [owned])
  return null
}

type Shop = Omit<ComponentProps<typeof Boutique>, 'objects'>
type Manners = Omit<ComponentProps<typeof EmoteFan>, 'children' | 'socket'>

/** The shop as the table uses it: what was bought goes on the player, and on the table by them. */
export function Cloakroom({ children, manners, ...shop }: Shop & { manners: Manners }) {
  return (
    <Boutique {...shop} objects={objects}>
      <OnRail />
      <EmoteFan socket={shop.socket} {...manners}>
        {children}
      </EmoteFan>
    </Boutique>
  )
}
