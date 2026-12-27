'use client'

import { useRef, useState } from 'react'
import { MenuIcon } from '@/components/menu-icons'
import { useDialogFocus } from '@/lib/use-dialog-focus'
import { useReducedMotion } from '@/lib/use-reduced-motion'
import './daily-wheel.css'

/** How long the wheel turns before it settles on the server's segment. */
export const WHEEL_SPIN_MS = 3_600
/** Whole turns before it settles: enough to read as a spin, not so many it blurs. */
const TURNS = 5

/**
 * The rotation that brings `segment` under the pointer at the top, after whole turns.
 * Segment 0 starts at twelve o'clock and they run clockwise.
 */
export function wheelRotation(segment: number, count: number, turns = TURNS): number {
  const slice = 360 / count
  return turns * 360 - (segment * slice + slice / 2)
}

function short(amount: number): string {
  return amount >= 1_000 ? `${amount / 1_000}K` : String(amount)
}

/** One point on the rim, for the slice paths. */
function rim(angle: number, radius: number): [number, number] {
  const radians = ((angle - 90) * Math.PI) / 180
  return [100 + radius * Math.cos(radians), 100 + radius * Math.sin(radians)]
}

/** How far out the slices reach; the rest is the rim's. */
const FACE = 85
/** Studs round the rim, four to a slice. */
const STUDS = Array.from({ length: 20 }, (_, index) => index * 18)

/** The brass the wheel turns in, which itself stays still. */
function WheelRim() {
  return (
    <svg className="club-wheel-rim" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id="wheel-brass" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#f3dfae" />
          <stop offset="0.3" stopColor="#c5a365" />
          <stop offset="0.62" stopColor="#7c602f" />
          <stop offset="1" stopColor="#c9a769" />
        </linearGradient>
        <linearGradient id="wheel-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4d3020" />
          <stop offset="1" stopColor="#1e100a" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98.5" fill="url(#wheel-brass)" />
      <circle cx="100" cy="100" r="96" fill="url(#wheel-wood)" />
      <circle cx="100" cy="100" r="87.2" fill="url(#wheel-brass)" />
      {STUDS.map((angle) => {
        const [x, y] = rim(angle, 91.6)
        return <circle key={angle} cx={x} cy={y} r="1.5" fill="url(#wheel-brass)" />
      })}
    </svg>
  )
}

/** The boss at the middle and the pointer over the rim, in front of the turning face. */
function WheelHub() {
  return (
    <svg className="club-wheel-front" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="85" fill="none" stroke="rgb(0 0 0 / 45%)" strokeWidth="3" />
      <circle cx="100" cy="100" r="19" fill="url(#wheel-brass)" />
      <circle cx="100" cy="100" r="16.4" fill="#101416" />
      <image href="/brand/river-mark.svg" x="89" y="88.5" width="22" height="22" />
      <path
        d="M100 27 91.5 6.5a9.2 9.2 0 0 1 17 0Z"
        fill="url(#wheel-brass)"
        stroke="#2a1d0c"
        strokeWidth="0.8"
      />
      <circle cx="100" cy="9.6" r="2.4" fill="#101416" />
    </svg>
  )
}

/**
 * The daily wheel. It never chooses anything: the server has already decided the
 * segment from a keyed hash of the player and the day, and the wheel only turns to it.
 * The odds are on the face of it - every segment the same size - and in words below.
 */
export function DailyWheel({
  prizes,
  onSpin,
  onClose,
}: {
  prizes: readonly number[]
  /** Claims today's spin; resolves with the segment the server chose, or null if refused. */
  onSpin: () => Promise<{ segment: number; delta: number } | null>
  onClose: () => void
}) {
  const reduced = useReducedMotion()
  const dialog = useRef<HTMLElement | null>(null)
  useDialogFocus(dialog, onClose)
  const [state, setState] = useState<
    | { kind: 'idle' }
    | { kind: 'spinning'; rotation: number }
    | { kind: 'won'; rotation: number; delta: number }
    | { kind: 'failed' }
  >({ kind: 'idle' })

  const spin = async () => {
    if (state.kind !== 'idle') return
    // Turn at once so the press feels answered; settle where the server says.
    setState({ kind: 'spinning', rotation: 720 })
    const result = await onSpin()
    if (result === null) {
      setState({ kind: 'failed' })
      return
    }
    setState({ kind: 'spinning', rotation: wheelRotation(result.segment, prizes.length) })
    window.setTimeout(
      () =>
        setState({
          kind: 'won',
          rotation: wheelRotation(result.segment, prizes.length),
          delta: result.delta,
        }),
      reduced ? 0 : WHEEL_SPIN_MS,
    )
  }

  const rotation = state.kind === 'spinning' || state.kind === 'won' ? state.rotation : 0
  const slice = 360 / prizes.length

  return (
    <div className="modal-backdrop club-wheel-backdrop" role="presentation">
      <section
        ref={dialog}
        className="club-wheel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="club-wheel-title"
        tabIndex={-1}
      >
        <button
          type="button"
          className="rc-icon club-wheel-close"
          aria-label="Close"
          title="Close"
          onClick={onClose}
        >
          <MenuIcon name="close" />
        </button>
        <h2 id="club-wheel-title">Daily spin</h2>
        <div className="club-wheel-stage">
          <WheelRim />
          <svg
            className="club-wheel-face"
            viewBox="0 0 200 200"
            aria-hidden="true"
            style={{
              transform: `rotate(${rotation}deg)`,
              transitionDuration: reduced || rotation === 0 ? '0ms' : `${WHEEL_SPIN_MS}ms`,
            }}
          >
            {prizes.map((prize, index) => {
              const [x1, y1] = rim(index * slice, FACE)
              const [x2, y2] = rim((index + 1) * slice, FACE)
              const [tx, ty] = rim(index * slice + slice / 2, 56)
              return (
                <g key={prize}>
                  <path
                    d={`M100 100 L${x1} ${y1} A${FACE} ${FACE} 0 0 1 ${x2} ${y2} Z`}
                    className={`club-wheel-slice slice-${index % 2}`}
                  />
                  <text
                    x={tx}
                    y={ty}
                    className="club-wheel-label"
                    transform={`rotate(${index * slice + slice / 2} ${tx} ${ty})`}
                  >
                    {short(prize)}
                  </text>
                </g>
              )
            })}
          </svg>
          <WheelHub />
        </div>
        <p className="club-wheel-result" role="status">
          {state.kind === 'won'
            ? `+${state.delta.toLocaleString('en-GB')} chips`
            : state.kind === 'failed'
              ? 'The spin did not go through. Try again in a moment.'
              : state.kind === 'spinning'
                ? 'Spinning…'
                : 'One free spin a day.'}
        </p>
        {state.kind === 'won' ? (
          <button type="button" className="rc-main club-wheel-spin" onClick={onClose}>
            Collect
          </button>
        ) : (
          <button
            type="button"
            className="rc-main club-wheel-spin"
            disabled={state.kind === 'spinning'}
            onClick={() => (state.kind === 'failed' ? setState({ kind: 'idle' }) : void spin())}
          >
            {state.kind === 'failed' ? 'Back' : 'Spin'}
          </button>
        )}
        <p className="club-wheel-odds">
          Five equal segments, {short(prizes[0] ?? 0)} to {short(prizes.at(-1) ?? 0)}: each is a 1
          in {prizes.length} chance. Play chips only.
        </p>
      </section>
    </div>
  )
}
