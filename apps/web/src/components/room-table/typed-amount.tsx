import { type ReactNode, useRef, useState } from 'react'
import { formatAmount } from '@/lib/presentation'
import { typedAmount } from '@/lib/typed-amount'

/**
 * An amount that is shown, and can also be typed. A figure takes effect as soon as it is a
 * legal one; a figure that is not is brought to the nearest legal one when it is entered or
 * left, and Escape puts back what was there. Entering it sets it, and does not raise: that is
 * still a press of its own.
 */
export function TypedAmount({
  className,
  value,
  min,
  max,
  onValue,
  bigBlind,
  children,
}: {
  className: string
  value: number
  min: number
  max: number
  onValue: (value: number) => void
  /** Amounts in this many chips to the big blind, or in chips when null. */
  bigBlind: number | null
  /** The amount as it is shown while nobody is typing. */
  children: ReactNode
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = formatAmount(value, false, bigBlind)
  /** What it was before anybody typed, to go back to. */
  const before = useRef(value)
  const dropped = useRef(false)
  const settle = () => {
    const amount = dropped.current
      ? before.current
      : draft === null || draft === shown
        ? null
        : typedAmount(draft, bigBlind)
    dropped.current = false
    setDraft(null)
    if (amount !== null) onValue(Math.min(max, Math.max(min, amount)))
  }
  return (
    <span className={`${className}${draft === null ? '' : ' typing'}`}>
      {children}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label="Type an amount"
        title="Type an amount"
        maxLength={12}
        value={draft ?? shown}
        onFocus={(event) => {
          before.current = value
          setDraft(shown)
          const input = event.currentTarget
          requestAnimationFrame(() => input.select())
        }}
        onChange={(event) => {
          setDraft(event.target.value)
          const amount = typedAmount(event.target.value, bigBlind)
          if (amount !== null && amount >= min && amount <= max) onValue(amount)
        }}
        onBlur={settle}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          dropped.current = event.key === 'Escape'
          event.currentTarget.blur()
        }}
      />
    </span>
  )
}
