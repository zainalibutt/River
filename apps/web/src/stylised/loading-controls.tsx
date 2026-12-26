import { type Card, showdownShow } from '@river/engine'
import type { RoomSeatView } from '@river/server'
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import { BETTING_ICON } from '@/components/betting-icons'
import { ShowdownStage } from '@/components/room-table/showdown-stage'
import { ActionPin, CardBack, PlayingCard, TurnWatch } from '@/components/table-pieces'
import { coachLine } from '@/lib/first-hand'
import type { ShowdownPlan } from '@/lib/showdown-plan'
import { journey } from './loading'
import styles from './loading.module.css'

/**
 * Everything the table puts over the room once a hand begins, painted here before it does.
 *
 * A browser works out how to paint a thing the first time it has to, and everything on the page,
 * the room with it, stands still meanwhile: for more than a second when the first cards were dealt.
 * So one of each is painted behind the curtain, too faint to be seen and out of everybody's reach.
 * None of it is anybody's: the cards are the same four always, and the words are nobody's hand.
 */
const CARDS = [
  { rank: 'A', suit: 's' },
  { rank: 'K', suit: 'h' },
  { rank: 'T', suit: 'd' },
  { rank: '7', suit: 'c' },
] as const satisfies readonly Card[]

const PLAN: ShowdownPlan = {
  show: showdownShow([0, 1]),
  cards: new Map([
    [0, CARDS.slice(0, 2)],
    [1, CARDS.slice(2)],
  ]),
  names: new Map([
    [0, 'Pair of aces'],
    [1, 'Pair of tens'],
  ]),
  awards: [{ seat: 0, amount: 1000 }],
  pot: 1000,
  tabled: false,
}
const NOBODY: readonly RoomSeatView[] = []
/** The menu's clock, part of the way round. */
const RING = { '--turn-budget': '20000ms', '--turn-elapsed': '-4000ms' } as CSSProperties
const SLOTS = ['call', 'raise', 'fold'] as const

/** The word going up, a hand named, the breath held before the last of them, and the pot won. */
const TOLD = [
  0,
  PLAN.show.steps[0]?.nameAtMs ?? 0,
  (PLAN.show.steps[1]?.revealAtMs ?? 1) - 1,
  PLAN.show.awardAtMs,
]

/** Each in a place of its own: what is off the page or behind something else is not painted. */
function At({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div className={styles.place} style={{ left: `${x}%`, top: `${y}%` }}>
      {children}
    </div>
  )
}

const PINS = ['CHECK', 'CALL', 'RAISE', 'ALL IN', 'FOLD'] as const

/** One of each, in the order they are painted. */
export const PIECES: readonly ReactNode[] = [
  <At key="backs" x={4} y={8}>
    <div className="hero-cards">
      <CardBack />
      <CardBack />
      <span className="hero-peek-hint">HOLD TO PEEK</span>
    </div>
  </At>,
  <At key="faces" x={4} y={26}>
    <div className="hero-cards">
      {CARDS.slice(0, 2).map((card) => (
        <PlayingCard key={card.suit} card={card} />
      ))}
    </div>
  </At>,
  <At key="board" x={24} y={8}>
    <div className="cluster-board">
      {CARDS.map((card, i) => (
        <div
          className="cluster-board-card"
          key={card.suit}
          style={{ animationDelay: `${i * 100}ms` }}
        >
          <PlayingCard card={card} />
        </div>
      ))}
    </div>
  </At>,
  <At key="shown" x={30} y={34}>
    <div className="seat-pin shown-hand">
      {CARDS.slice(0, 2).map((card) => (
        <PlayingCard key={card.suit} card={card} />
      ))}
    </div>
    <span className="seat-dealer">D</span>
  </At>,
  ...[20_000, 3_000].map((left, i) => (
    <At key={left} x={60 + i * 8} y={12}>
      <TurnWatch remainingMs={left} budgetMs={20_000} />
    </At>
  )),
  ...PINS.map((label, i) => (
    <At key={label} x={52 + i * 7} y={34}>
      <ActionPin flag={{ label, tone: 'quiet' }} amount={100} />
    </At>
  )),
  <At key="checking" x={24} y={74}>
    <Menu checking />
  </At>,
  <At key="calling" x={48} y={74}>
    <Menu checking={false} />
  </At>,
  <At key="ghosted" x={72} y={74}>
    <Menu checking={false} ghosted />
  </At>,
  ...TOLD.map((at, i) => (
    <div key={`told ${at}`} className={styles.told} style={{ left: `${i * 24 - 36}%` }}>
      <ShowdownStage plan={PLAN} atMs={at} seats={NOBODY} bigBlind={null} />
    </div>
  )),
]

/** The least each is given before the next one joins it, in milliseconds. */
const EACH = 50

/**
 * They come on as they do at the table, moving, and stay. One at a time, because the page stands still
 * for as long as it takes to paint whatever has come; and the room is not opened until all of them have.
 */
export function Controls({
  held,
}: {
  /** The graphics card is busy with the room, and whatever was painted now would wait for all of that. */
  held: boolean
}) {
  const [shown, setShown] = useState(1)
  useEffect(() => {
    journey.painted = false
    return () => {
      journey.painted = true
    }
  }, [])
  useEffect(() => {
    if (held) return
    let frame = 0
    const next = () => {
      if (shown < PIECES.length) setShown(shown + 1)
      else journey.painted = true
    }
    const wait = window.setTimeout(() => {
      // Two frames, the first of which may be the one it is painted in.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(next)
      })
    }, EACH)
    return () => {
      window.clearTimeout(wait)
      cancelAnimationFrame(frame)
    }
  }, [shown, held])
  return (
    <div className={styles.controls} aria-hidden="true" inert>
      {PIECES.slice(0, shown)}
    </div>
  )
}

function Menu({ checking, ghosted = false }: { checking: boolean; ghosted?: boolean }) {
  const said = checking ? 'CHECK' : 'CALL 100'
  const icons = {
    call: checking ? BETTING_ICON.check : BETTING_ICON.call,
    raise: BETTING_ICON.raise,
    fold: BETTING_ICON.fold,
  }
  return (
    <div className={`action-menu${ghosted ? ' ghosted' : ''}`}>
      {ghosted ? null : <span className="action-timer" style={RING} />}
      {ghosted ? null : <p className="action-coach">{coachLine(checking, 'Call 100')}</p>}
      <p className="action-keys">
        <kbd>C</kbd> {said}
      </p>
      <div className="action-base">
        <span className="action-seams" />
      </div>
      {SLOTS.map((slot) => (
        <span key={slot} className={`action-slot ${slot}`}>
          <button
            type="button"
            className={`action-button${slot === 'call' && checking ? ' check' : ''}`}
            tabIndex={-1}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {icons[slot]}
            </svg>
          </button>
          <span className="action-caption">{slot === 'call' ? said : slot.toUpperCase()}</span>
        </span>
      ))}
    </div>
  )
}
