'use client'

import { type CSSProperties, type PointerEvent, useCallback, useRef, useState } from 'react'
import type { TableView } from '@/lib/table-view'

/**
 * From the table drawn flat to a chair at it, on one bead in a groove. The two words are the real
 * controls, for a keyboard and for anybody told the page; the bead is for a hand. `onTravel` says
 * where it is while it is being moved, from 0 to 1, and null once it has been let go of.
 */
export function ViewSlider({
  view,
  onChange,
  onTravel,
}: {
  view: TableView
  onChange: (view: TableView) => void
  onTravel?: (at: number | null, to: TableView) => void
}) {
  const groove = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<number | null>(null)
  // What the hand is doing, kept beside the picture of it: a quick flick is over before one is drawn.
  const hand = useRef<{ x: number; at: number; moved: boolean } | null>(null)

  const placeOf = useCallback((x: number) => {
    const box = groove.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return 0
    // The bead's middle never leaves the groove, so its ends are half a bead in.
    const inset = box.height / 2
    return Math.min(1, Math.max(0, (x - box.left - inset) / (box.width - 2 * inset)))
  }, [])

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const at = view === 'three' ? 1 : 0
    hand.current = { x: event.clientX, at, moved: false }
    setHeld(at)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const it = hand.current
    if (it === null) return
    if (Math.abs(event.clientX - it.x) > 3) it.moved = true
    if (!it.moved) return
    it.at = placeOf(event.clientX)
    setHeld(it.at)
    onTravel?.(it.at, view)
  }
  const up = () => {
    const it = hand.current
    if (it === null) return
    hand.current = null
    setHeld(null)
    // Pressed and not dragged, it goes to the other end.
    const to: TableView = it.moved === it.at >= 0.5 ? 'three' : 'two'
    onTravel?.(null, to)
    onChange(to)
  }

  const choose = (to: TableView) => {
    if (to === view) return
    onTravel?.(null, to)
    onChange(to)
  }

  const at = held ?? (view === 'three' ? 1 : 0)
  return (
    <fieldset className="club-view" data-held={held === null ? undefined : ''}>
      <legend className="club-choice-legend">Table view</legend>
      <button type="button" aria-pressed={view === 'two'} onClick={() => choose('two')}>
        2D
      </button>
      <div
        ref={groove}
        className="club-view-groove"
        style={{ '--at': at } as CSSProperties}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          hand.current = null
          setHeld(null)
          onTravel?.(null, view)
        }}
        aria-hidden="true"
      >
        <span className="club-view-travelled" />
        <span className="club-view-bead" />
      </div>
      <button type="button" aria-pressed={view === 'three'} onClick={() => choose('three')}>
        3D
      </button>
    </fieldset>
  )
}
