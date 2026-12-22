'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { bandOn, onBand, setBand } from './band'
import styles from './dressing.module.css'

const Fitting = dynamic(() => import('./fitting').then((module) => module.Fitting), { ssr: false })

/** The way to the dressing compartment, and the way back from looking round the room. */
export function Dressing({
  turned,
  onHome,
  called = false,
  onAway,
}: {
  turned: boolean
  onHome: () => void
  /** It is the viewer's turn: nobody misses one for a looking-glass. */
  called?: boolean
  /** Whether the room is out of sight, and need not be drawn with care. */
  onAway?: (away: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const music = useSyncExternalStore(onBand, bandOn, () => true)
  const done = useCallback(() => setOpen(false), [])
  useEffect(() => onAway?.(open), [open, onAway])
  if (open) return <Fitting called={called} onDone={done} />
  return (
    <div className={styles.dressing}>
      {turned ? (
        <button type="button" className={styles.home} onClick={onHome}>
          Back to my seat
        </button>
      ) : null}
      <button
        type="button"
        className={styles.open}
        aria-pressed={music}
        onClick={() => setBand(!music)}
      >
        {music ? 'Music on' : 'Music off'}
      </button>
      <button type="button" className={styles.open} disabled={called} onClick={() => setOpen(true)}>
        Your look
      </button>
    </div>
  )
}
