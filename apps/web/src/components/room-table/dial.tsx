import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react'

export type MenuSlot = 'call' | 'raise' | 'fold'

/** The enamel: where its middle is in the menu's 244 pixels, and how far out and in it goes. */
const CENTRE = 122
const FACE = 115
const HUB = 27
/** Half the brass wire laid between two enamels. */
const WIRE = 1.25

/** A third each, clockwise from twelve: raise, fold, call. */
const FROM: Record<MenuSlot, number> = { raise: 0, fold: 120, call: 240 }

/** The box each third stands in, so that a press on the middle of the box is on the enamel. */
const BOX: Record<MenuSlot, { left: number; top: number; width: number; height: number }> = {
  call: { left: CENTRE - FACE, top: CENTRE - FACE, width: FACE, height: 174 },
  raise: { left: CENTRE, top: CENTRE - FACE, width: FACE, height: 174 },
  fold: { left: 22, top: 134, width: 200, height: 103 },
}

/** The outline of one third, drawn in its own box, with `inset` kept clear all round it. */
function third(slot: MenuSlot, inset: number): string {
  const box = BOX[slot]
  const at = (degrees: number, radius: number, towards: 1 | -1) => {
    const angle = (degrees * Math.PI) / 180 + towards * Math.asin(inset / radius)
    const x = CENTRE + radius * Math.sin(angle) - box.left
    const y = CENTRE - radius * Math.cos(angle) - box.top
    return `${x.toFixed(2)} ${y.toFixed(2)}`
  }
  const [from, to] = [FROM[slot], FROM[slot] + 120]
  const [out, inner] = [FACE - Math.max(0, inset - WIRE), HUB + Math.max(0, inset - WIRE)]
  return `M${at(from, out, 1)}A${out} ${out} 0 0 1 ${at(to, out, -1)}L${at(to, inner, -1)}A${inner} ${inner} 0 0 0 ${at(from, inner, 1)}Z`
}

const SHAPE: Record<MenuSlot, { box: CSSProperties; button: CSSProperties; focus: string }> = {
  call: shapeOf('call'),
  raise: shapeOf('raise'),
  fold: shapeOf('fold'),
}

function shapeOf(slot: MenuSlot) {
  const box = BOX[slot]
  return {
    box: box as CSSProperties,
    button: {
      clipPath: `path("${third(slot, WIRE)}")`,
      // The middle of the dial, seen from this box: the enamel is lit and filled from there.
      '--dial-x': `${CENTRE - box.left}px`,
      '--dial-y': `${CENTRE - box.top}px`,
      '--dial-from': `${FROM[slot]}deg`,
    } as CSSProperties,
    focus: third(slot, 5),
  }
}

export const dialShape = (slot: MenuSlot): CSSProperties => SHAPE[slot].button

/** One third of the dial, whatever is in it. */
export function DialSlot({ slot, children }: { slot: MenuSlot; children: ReactNode }) {
  return (
    <span className={`action-slot ${slot}`} style={SHAPE[slot].box}>
      {children}
    </span>
  )
}

/** What is engraved on a third: the picture, the word, and the figure where there is one. */
export function DialFace({
  slot,
  icon,
  word,
  figure,
  small,
}: {
  slot: MenuSlot
  icon: ReactNode
  word: string
  figure?: string | undefined
  small?: string | undefined
}) {
  return (
    <>
      <svg className="action-icon" viewBox="0 0 28 28" aria-hidden="true">
        {icon}
      </svg>
      <span className="action-caption" aria-hidden="true">
        <span>{word}</span>
        {figure === undefined ? null : (
          <b className={figure.length > 7 ? 'long' : undefined}>{figure}</b>
        )}
        {small === undefined ? null : <small>{small}</small>}
      </span>
      <svg className="action-focus" aria-hidden="true">
        <path d={SHAPE[slot].focus} />
      </svg>
    </>
  )
}

/** Sixty fine marks, the fives longer, as on the face of a watch; those on the ivory apart. */
const MARKS = [
  { name: 'fine', five: false, inked: false },
  { name: 'five', five: true, inked: false },
  { name: 'fine inked', five: false, inked: true },
  { name: 'five inked', five: true, inked: true },
].map(({ name, five, inked }) => ({
  name,
  path: Array.from({ length: 60 }, (_, minute) => minute)
    .filter((minute) => (minute % 5 === 0) === five && (minute > 40 && minute < 60) === inked)
    .map((minute) => {
      const angle = (minute * Math.PI) / 30
      const [x, y] = [Math.sin(angle), -Math.cos(angle)]
      const inner = five ? 107 : 109.5
      return `M${(CENTRE + 113 * x).toFixed(2)} ${(CENTRE + 113 * y).toFixed(2)}L${(CENTRE + inner * x).toFixed(2)} ${(CENTRE + inner * y).toFixed(2)}`
    })
    .join(''),
}))

/** The case: bezel, the channel the time runs in, the wires, the marks and the crystal. */
export function DialCase() {
  return (
    <>
      <span className="action-bezel" aria-hidden="true" />
      <div className="action-base">
        <span className="action-seams" />
      </div>
    </>
  )
}

/** Over the enamel, and out of the way of every press. */
export function DialCrystal({ children }: { children?: ReactNode }) {
  return (
    <span className="action-crystal" aria-hidden="true">
      <svg viewBox="0 0 244 244" aria-hidden="true">
        {MARKS.map(({ name, path }) => (
          <path key={name} className={name} d={path} />
        ))}
      </svg>
      <span className="action-hub">{children}</span>
    </span>
  )
}

/** The turn clock round your own dial: the brass runs out of its channel as the time does. */
export function TurnArc({
  remainingMs,
  budgetMs,
}: {
  remainingMs: number | null
  budgetMs: number | null
}) {
  const [elapsed] = useState(() =>
    remainingMs === null || budgetMs === null
      ? 0
      : Math.max(0, Math.min(budgetMs, budgetMs - remainingMs)),
  )
  if (remainingMs === null || budgetMs === null) return null
  return (
    <span
      className="action-timer"
      aria-hidden="true"
      style={
        { '--turn-budget': `${budgetMs}ms`, '--turn-elapsed': `-${elapsed}ms` } as CSSProperties
      }
    />
  )
}

/** In the last quarter the hub counts what is left of it. */
export function HubSeconds({
  remainingMs,
  budgetMs,
}: {
  remainingMs: number | null
  budgetMs: number | null
}) {
  const left = useSeconds(remainingMs)
  if (left === null || budgetMs === null || left > budgetMs / 4000) return null
  return <b>{left}</b>
}

/** Whole seconds of a turn, counted where they are shown and nowhere else. */
export function useSeconds(remainingMs: number | null): number | null {
  const over = useMemo(
    () => (remainingMs === null ? null : Date.now() + remainingMs),
    [remainingMs],
  )
  const read = () => (over === null ? null : Math.max(0, Math.ceil((over - Date.now()) / 1000)))
  const [, again] = useState<number | null>(null)
  useEffect(() => {
    if (over === null) return
    const timer = window.setInterval(() => again(Math.ceil((over - Date.now()) / 1000)), 200)
    return () => window.clearInterval(timer)
  }, [over])
  return read()
}

export function SecondsLeft({ remainingMs }: { remainingMs: number | null }) {
  return <>{useSeconds(remainingMs)}</>
}
