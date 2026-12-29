'use client'

import { type ComponentProps, useEffect, useState } from 'react'
import { Boutique, useBoutique } from './boutique-tag'
import { objects } from './cloakroom'
import { Fitting } from './fitting'

/** How long the shelves may take to come before the glass is shown without them. */
const PATIENCE = 9_000

function Room({ failed, onDone }: { failed: boolean; onDone: () => void }) {
  const stocked = useBoutique() !== null
  const [waited, setWaited] = useState(false)
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PATIENCE)
    return () => clearTimeout(timer)
  }, [])
  // Not opened and then filled: it is set out once, with whatever there is.
  const ready = stocked || waited || failed
  useEffect(() => {
    if (ready) setEntered(true)
  }, [ready])
  if (!ready && !entered)
    return (
      <p className="shop-wait" role="status">
        Opening the shop
      </p>
    )
  return <Fitting key={stocked ? 'shop' : 'glass'} title="The shop" onDone={onDone} />
}

/** The shop with no table round it. */
export function ShopFront({
  failed,
  onDone,
  ...shop
}: Pick<ComponentProps<typeof Boutique>, 'socket' | 'balance' | 'setBalance' | 'guest'> & {
  failed: boolean
  onDone: () => void
}) {
  return (
    <Boutique {...shop} stack={null} hands={0} inHand={false} objects={objects}>
      <Room failed={failed} onDone={onDone} />
    </Boutique>
  )
}
