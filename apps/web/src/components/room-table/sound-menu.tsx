import { useEffect, useRef, useState } from 'react'
import { RiverSoundControl } from '@/components/river-sound-control'
import { StripIcon } from '@/components/room-table/icons'
import { useRoomOffer } from '@/components/room-table/room-link'
import { useSoundMuted } from '@/lib/use-interface-sound'

/**
 * The speaker. Where there is only sound it is the switch itself, one press on or off.
 * Where the room has music too, it opens on the two of them.
 */
export function SoundMenu() {
  const room = useRoomOffer()
  const muted = useSoundMuted()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const shown = open && room !== null
  useEffect(() => {
    if (!shown) return
    const outside = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('focusin', outside)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', key)
    }
  }, [shown])
  if (room === null) return <RiverSoundControl variant="icon" />
  return (
    <div className="sound-menu" ref={box}>
      <button
        ref={trigger}
        type="button"
        className={`sound-toggle${muted ? ' muted' : ''}${shown ? ' open' : ''}`}
        aria-label="Sound and music"
        title="Sound and music"
        aria-expanded={shown}
        onClick={() => setOpen(!shown)}
      >
        <StripIcon name={muted ? 'speakerOff' : 'speaker'} />
      </button>
      {shown ? (
        <fieldset className="sound-sheet" aria-label="Sound and music">
          <RiverSoundControl variant="setting" />
          <button
            type="button"
            className="club-setting-toggle"
            aria-pressed={room.music}
            aria-label={room.music ? 'Music on' : 'Music off'}
            onClick={() => room.setMusic(!room.music)}
          >
            <span>Music</span>
            <strong>{room.music ? 'On' : 'Off'}</strong>
          </button>
        </fieldset>
      ) : null}
    </div>
  )
}
