'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { offerRoom } from '@/components/room-table/room-link'
import { bandOn, onBand, setBand } from './band'
import styles from './dressing.module.css'

const Fitting = dynamic(() => import('./fitting').then((module) => module.Fitting), { ssr: false })

/**
 * The dressing compartment, and the way back from looking round the room. The way in is by the
 * player's own portrait and the music is behind the speaker: the room only says that it has them.
 */
export function Dressing({
  turned,
  onHome,
  onAway,
}: {
  turned: boolean
  onHome: () => void
  /** Whether the room is out of sight, and need not be drawn with care. */
  onAway?: (away: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const music = useSyncExternalStore(onBand, bandOn, () => true)
  const done = useCallback(() => setOpen(false), [])
  /** Counts up when the table asks for them back: what they have on is kept. */
  const [asked, setAsked] = useState(0)
  const [handSlot, setHandSlot] = useState<HTMLElement | null>(null)
  useEffect(() => onAway?.(open), [open, onAway])
  useEffect(() => {
    offerRoom({
      openLook: () => setOpen(true),
      closeLook: () => setAsked((n) => n + 1),
      handSlot,
      music,
      setMusic: setBand,
    })
  }, [handSlot, music])
  useEffect(() => () => offerRoom(null), [])
  if (open) return <Fitting asked={asked} onDone={done} handSlot={setHandSlot} />
  if (!turned) return null
  return (
    <button type="button" className={styles.home} onClick={onHome}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9.5 6.5 5 11l4.5 4.5M5.5 11H15a4 4 0 0 1 4 4v2.5" />
      </svg>
      Back to my seat
    </button>
  )
}
