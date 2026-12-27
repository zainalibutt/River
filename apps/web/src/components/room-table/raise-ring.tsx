import { DEFAULT_STAKE } from '@river/engine'
import type { RoomView } from '@river/server'
import { type PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react'
import { HubSeconds, TurnArc } from '@/components/room-table/dial'
import { HoldAction } from '@/components/room-table/hold-action'
import { ACTION_ICON } from '@/components/room-table/icons'
import { TypedAmount } from '@/components/room-table/typed-amount'
import { sizingPresets } from '@/lib/betting'
import { formatAmount } from '@/lib/presentation'
import { tableSound } from '@/lib/table-sound'

const RING = { cx: 160, cy: 160, r: 131 }
/** How far round the thumb travels: from half past seven to half past four. */
const SWEEP = 270
/** Within this fraction of the ring, the thumb snaps to a pot size. */
const NOTCH_SNAP = 0.022
/** How hard the ring favours small raises; see RaiseRing. */
const RING_CURVE = 200
/** Notch labels closer than this, as a fraction of the ring, are staggered inward. */
const LABEL_CLEARANCE = 0.085
/** Nearer the middle than this, in the ring's own units, is the readout and not the ring. */
const INSIDE = 104

const point = (degrees: number, radius: number) => {
  const angle = (degrees * Math.PI) / 180
  return {
    x: Math.round((RING.cx + radius * Math.sin(angle)) * 100) / 100,
    y: Math.round((RING.cy - radius * Math.cos(angle)) * 100) / 100,
  }
}
const ringPoint = (fraction: number, radius = RING.r) => point((fraction - 0.5) * SWEEP, radius)
const [START, END] = [ringPoint(0), ringPoint(1)]
const TRACK = `M ${START.x} ${START.y} A ${RING.r} ${RING.r} 0 1 1 ${END.x} ${END.y}`
const TRACK_LENGTH = (RING.r * SWEEP * Math.PI) / 180
/** Fine marks along the inside of the channel, the tenths longer. */
const MARKS = Array.from({ length: 61 }, (_, mark) => {
  const [inner, outer] = [ringPoint(mark / 60, mark % 6 === 0 ? 105 : 108), ringPoint(mark / 60, 112)] // biome-ignore format: a pair
  return `M${inner.x} ${inner.y}L${outer.x} ${outer.y}`
}).join('')

/**
 * Raising: a larger ring where the dial was, from the minimum raise round to your stack.
 *
 * The ring is logarithmic. A stack is often forty times a pot-sized raise, and on a linear
 * one every sensible raise sat in the first few degrees. Half, three-quarter and full pot
 * are notches the thumb snaps to, and keys 1 to 4 jump to minimum, half, three-quarter and
 * pot. The amount in the middle can be typed. Turning it all the way never commits a stack:
 * going all in is always its own key, and always held.
 */
export function RaiseRing({
  view,
  legal,
  value,
  onValue,
  onRaise,
  onAllIn,
  onCancel,
  bigBlind,
  remainingMs,
  budgetMs,
}: {
  view: RoomView
  legal: NonNullable<RoomView['legal']>
  value: number
  onValue: (value: number) => void
  onRaise: () => void
  onAllIn: () => void
  onCancel: () => void
  /** Amounts in this many chips to the big blind, or in chips when null. */
  bigBlind: number | null
  remainingMs: number | null
  budgetMs: number | null
}) {
  const min = legal.raiseTo.min
  const max = legal.allIn.amount
  const step = DEFAULT_STAKE.bigBlind
  const atMax = value >= max
  // One notch per change of amount, however it was changed: turning the ring, its keys, the
  // mouse wheel, a preset or a figure typed in. An amount pinned at either end does not
  // change, so it does not tick.
  const ticked = useRef(value)
  useEffect(() => {
    if (value === ticked.current) return
    ticked.current = value
    tableSound.play('wheel_tick')
  }, [value])
  const sizes = sizingPresets({
    pot: view.pot,
    currentBet: view.currentBet,
    toCall: legal.call.amount,
    minRaiseTo: min,
    allInTo: max,
  })
  const chosen = sizes.findIndex((size) => size.amount === value)
  const span = Math.max(1, max - min)
  const fractionOf = (amount: number) =>
    Math.log1p(RING_CURVE * Math.min(1, Math.max(0, (amount - min) / span))) /
    Math.log1p(RING_CURVE)
  const amountAt = (fraction: number) =>
    min + (span * Math.expm1(fraction * Math.log1p(RING_CURVE))) / RING_CURVE
  const ring = useRef<HTMLDivElement | null>(null)
  const latest = useRef({ value, atMax, onValue, onRaise, sizes })
  latest.current = { value, atMax, onValue, onRaise, sizes }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return
      const current = latest.current
      if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
        event.preventDefault()
        current.onValue(current.value + step)
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
        event.preventDefault()
        current.onValue(current.value - step)
      } else if (event.key === 'Enter') {
        // Enter on a button is that button's. A whole stack is held, never entered.
        if (event.target instanceof HTMLButtonElement) return
        event.preventDefault()
        if (!event.repeat && !current.atMax) current.onRaise()
      } else if (/^[1-4]$/.test(event.key)) {
        const size = current.sizes[Number(event.key) - 1]
        if (size !== undefined) current.onValue(size.amount)
      }
    }
    // Bound here rather than through onWheel: React attaches wheel passively,
    // so preventDefault there is ignored and the page scrolls with the raise.
    const node = ring.current
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      latest.current.onValue(latest.current.value + (event.deltaY > 0 ? -step : step))
    }
    window.addEventListener('keydown', onKey)
    node?.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKey)
      node?.removeEventListener('wheel', onWheel)
    }
  }, [])

  /** Where on the ring a drag last was, so that it cannot jump the gap from one end to the other. */
  const dragged = useRef<number | null>(null)
  const place = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const scale = box.width / 320
    const x = (event.clientX - box.left) / scale - RING.cx
    const y = (event.clientY - box.top) / scale - RING.cy
    return { from: Math.hypot(x, y), fraction: (Math.atan2(x, -y) * 180) / Math.PI / SWEEP + 0.5 }
  }
  const pick = (at: number) => {
    let fraction = Math.min(1, Math.max(0, at))
    const last = dragged.current
    if (last !== null && Math.abs(fraction - last) > 0.6) fraction = last > 0.5 ? 1 : 0
    dragged.current = fraction
    const snapped = sizes
      .slice(1)
      .find((size) => Math.abs(fractionOf(size.amount) - fraction) < NOTCH_SNAP)
    if (snapped !== undefined) {
      onValue(snapped.amount)
      return
    }
    onValue(fraction >= 0.995 ? max : Math.round(amountAt(fraction) / step) * step)
  }

  const fraction = fractionOf(value)
  const knob = ringPoint(fraction)
  const checking = legal.check.enabled
  const said = formatAmount(value, false, bigBlind)
  return (
    <section className={`raise-layer${atMax ? ' at-max' : ''}`} aria-label="Raise">
      <fieldset className="raise-presets" aria-label="Bet sizes">
        {sizes.map((size, index) => (
          <button
            type="button"
            key={size.id}
            className="raise-preset"
            aria-pressed={index === chosen}
            onClick={() => onValue(size.amount)}
          >
            <span className="cased">{size.label}</span>
            <small>{formatAmount(size.amount, true, bigBlind)}</small>
          </button>
        ))}
      </fieldset>
      <div className="raise-ring" ref={ring}>
        <span className="raise-bezel" aria-hidden="true" />
        <TurnArc remainingMs={remainingMs} budgetMs={budgetMs} />
        <div
          className="raise-arc"
          role="slider"
          tabIndex={0}
          aria-label="Raise to"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={said}
          onPointerDown={(event) => {
            const at = place(event)
            if (event.button !== 0 || at.from < INSIDE) return
            event.currentTarget.setPointerCapture(event.pointerId)
            dragged.current = null
            pick(at.fraction)
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(place(event).fraction)
          }}
        >
          <svg viewBox="0 0 320 320" aria-hidden="true">
            <defs>
              <linearGradient id="raise-brass" x1="0" x2="1" y1="0" y2="1">
                <stop offset="0" stopColor="#f3e2b8" />
                <stop offset="0.5" stopColor="#c5a365" />
                <stop offset="1" stopColor="#7a5c2c" />
              </linearGradient>
              <radialGradient id="raise-thumb" cx="0.36" cy="0.28" r="0.85">
                <stop offset="0" stopColor="#fbeecb" />
                <stop offset="0.42" stopColor="#d0ad6c" />
                <stop offset="1" stopColor="#6f5225" />
              </radialGradient>
            </defs>
            <path className="raise-rim" d={TRACK} />
            <path className="raise-track" d={TRACK} />
            <path
              className="raise-fill"
              d={TRACK}
              strokeDasharray={`${fraction * TRACK_LENGTH} ${TRACK_LENGTH + 40}`}
            />
            <path className="raise-marks" d={MARKS} />
            {sizes.slice(1).map((size, index, all) => {
              if (size.amount <= min || size.amount >= max) return null
              const at = fractionOf(size.amount)
              const previous = all[index - 1]
              const crowded =
                previous !== undefined &&
                previous.amount > min &&
                Math.abs(fractionOf(previous.amount) - at) < LABEL_CLEARANCE &&
                index % 2 === 1
              const [inner, outer] = [ringPoint(at, 122), ringPoint(at, 140)]
              const label = ringPoint(at, crowded ? 78 : 94)
              return (
                <g key={size.id}>
                  <line
                    className="raise-notch"
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                  />
                  <text
                    className="raise-notch-label"
                    x={label.x}
                    y={label.y + 4}
                    textAnchor="middle"
                  >
                    {size.id === 'pot' ? 'Pot' : size.label}
                  </text>
                </g>
              )
            })}
            <g className="raise-knob" transform={`translate(${knob.x} ${knob.y})`}>
              <circle r="17" />
              <circle className="raise-knob-well" r="9.5" />
            </g>
          </svg>
        </div>
        <div className="raise-readout">
          <span>{atMax ? 'All in' : checking ? 'Bet' : 'Raise to'}</span>
          <TypedAmount
            className="raise-amount"
            value={value}
            min={min}
            max={max}
            onValue={onValue}
            bigBlind={bigBlind}
          >
            <strong
              aria-hidden="true"
              className={said.length > 9 ? 'longer' : said.length > 6 ? 'long' : undefined}
            >
              {said}
            </strong>
          </TypedAmount>
        </div>
        <div className="raise-steps">
          <button
            type="button"
            className="raise-step"
            aria-label="One big blind less"
            disabled={value <= min}
            onClick={() => onValue(value - step)}
          >
            <svg viewBox="0 0 28 28" aria-hidden="true">
              {ACTION_ICON.less}
            </svg>
          </button>
          <button
            type="button"
            className="raise-step"
            aria-label="One big blind more"
            disabled={atMax}
            onClick={() => onValue(value + step)}
          >
            <svg viewBox="0 0 28 28" aria-hidden="true">
              {ACTION_ICON.more}
            </svg>
          </button>
        </div>
        <span className="raise-seconds" aria-hidden="true">
          <HubSeconds remainingMs={remainingMs} budgetMs={budgetMs} />
        </span>
      </div>
      <div className="raise-actions">
        <button
          type="button"
          className="raise-action confirm"
          disabled={atMax}
          title={atMax ? 'Hold all in to put your whole stack in' : undefined}
          onClick={onRaise}
        >
          <span className="cased">{checking ? 'BET' : 'RAISE'}</span>
          <b aria-hidden="true">{atMax ? 'Hold all in' : said}</b>
        </button>
        <HoldAction
          className="raise-action all-in"
          duration={600}
          disabled={!legal.allIn.enabled}
          ariaLabel={`All in ${formatAmount(max, false, bigBlind)}, hold to confirm`}
          onComplete={onAllIn}
        >
          <span>All in</span>
          <b>{formatAmount(max, false, bigBlind)}</b>
          <small>Hold to confirm</small>
        </HoldAction>
        <button type="button" className="raise-action cancel" onClick={onCancel}>
          <span className="cased">CANCEL</span>
        </button>
      </div>
    </section>
  )
}
