'use client'

import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react'
import styles from './fitting.module.css'
import { usePicture } from './fitting-pictures'
import { hear } from './fitting-sound'
import { hang, inLook, isIn, kept, LOOKS } from './looks'
import type { Wardrobe } from './wardrobe'

/** A photograph of somebody in all of it. */
function Portrait({ id, look }: { id: string; look: Wardrobe }) {
  const source = usePicture('look', id, look)
  // biome-ignore lint/performance/noImgElement: made in this browser a moment ago, and nowhere to be fetched from
  return source === undefined ? <i className={styles.awaited} /> : <img src={source} alt="" draggable={false} /> // biome-ignore format: one thing
}

/** The house's own looks, a photograph of the viewer in each. */
export function HouseLooks({ worn, onWear }: { worn: Wardrobe; onWear: (next: Wardrobe) => void }) {
  return (
    <div className={styles.looks}>
      {LOOKS.map((look) => {
        const on = isIn(worn, look)
        return (
          <button
            key={look.id}
            type="button"
            aria-pressed={on}
            onPointerEnter={hear.over}
            onClick={() => {
              if (!on) onWear(inLook(worn, look))
            }}
          >
            <Portrait id={look.id} look={inLook(worn, look)} />
            <span>{look.name}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Four hooks for looks of the viewer's own. */
export function OwnLooks({ worn, onWear }: { worn: Wardrobe; onWear: (next: Wardrobe) => void }) {
  const [hooks, setHooks] = useState(kept)
  const put = (i: number, look: Wardrobe | null) => {
    const next = hooks.map((had, j) => (i === j ? look : had))
    setHooks(next)
    hang(next)
    hear.hanger()
  }
  return (
    <div className={styles.hooks}>
      {hooks.map((look, i) => {
        const name = `Hook ${i + 1}`
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a hook is its place on the wall
          <div key={i}>
            {look === null ? (
              <button type="button" className={styles.empty} onClick={() => put(i, worn)}>
                <span>Hang this here</span>
              </button>
            ) : (
              <>
                <button type="button" aria-label={`Wear ${name}`} onClick={() => onWear(look)}>
                  <Portrait id={`hook${i}`} look={look} />
                  <span>{name}</span>
                </button>
                <p>
                  <button type="button" aria-label={`Replace ${name}`} onClick={() => put(i, worn)}>
                    Replace
                  </button>
                  <button type="button" aria-label={`Clear ${name}`} onClick={() => put(i, null)}>
                    Clear
                  </button>
                </p>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

export interface Section {
  id: string
  name: string
  /** What it is set to, in a word or two. */
  now?: string | undefined
  body: ReactNode
}

/** One thing at a time: a slip of paper for each part of the drawer, and under them only the one that is out. */
export function Sections({
  of,
  open,
  onOpen,
}: {
  of: readonly Section[]
  open: string
  onOpen: (id: string) => void
}) {
  const slips = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.max(0, of.findIndex(({ id }) => id === open)) // biome-ignore format: one line
  const out = of[at]
  if (out === undefined) return null
  const go = (event: KeyboardEvent, i: number) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (by === undefined) return
    event.preventDefault()
    const to = (i + by + of.length) % of.length
    onOpen(of[to]?.id ?? open)
    slips.current[to]?.focus()
  }
  return (
    <>
      <div className={styles.slips} role="tablist" aria-label="What to look at in it">
        {of.map(({ id, name, now }, i) => (
          <button
            key={id}
            ref={(node) => {
              slips.current[i] = node
            }}
            type="button"
            role="tab"
            id={`slip-${id}`}
            aria-selected={i === at}
            aria-controls="section"
            tabIndex={i === at ? 0 : -1}
            onPointerEnter={hear.over}
            onKeyDown={(event) => go(event, i)}
            onClick={() => {
              if (i === at) return
              hear.cutting()
              onOpen(id)
            }}
          >
            <span>{name}</span>
            <small>{now ?? '\u00a0'}</small>
          </button>
        ))}
      </div>
      <div
        key={out.id}
        id="section"
        className={styles.section}
        role="tabpanel"
        aria-labelledby={`slip-${out.id}`}
      >
        {out.body}
      </div>
    </>
  )
}
