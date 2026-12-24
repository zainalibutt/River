import { useEffect, useRef } from 'react'

/** How long the ticket is held out, in milliseconds. */
const HELD_OUT = 8_000

/** A ticket for signing in: all of it is the button. With `onGone` it is put away again by itself. */
export function SaveTicket({ onOpen, onGone }: { onOpen: () => void; onGone?: () => void }) {
  const gone = useRef(onGone)
  gone.current = onGone
  useEffect(() => {
    const timer = window.setTimeout(() => gone.current?.(), HELD_OUT)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <button type="button" className="save-ticket" onClick={onOpen}>
      <small>Guest</small>
      <strong>Keep your chips</strong>
    </button>
  )
}
