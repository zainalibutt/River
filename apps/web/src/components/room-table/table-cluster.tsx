import type { RoomView } from '@river/server'
import { useEffect, useState } from 'react'
import { RollingAmount } from '@/components/rolling-amount'
import { useRoomOffer } from '@/components/room-table/room-link'
import { initials } from '@/components/table-2d/table-2d'
import { CardBack, PlayingCard } from '@/components/table-pieces'
import { dressingSeen, rememberDressing } from '@/lib/dressing-seen'
import { readoutFor } from '@/lib/hand-readout'
import { formatAmount } from '@/lib/presentation'

const boardSlots = ['flop-one', 'flop-two', 'flop-three', 'turn', 'river'] as const
const streetOf = (cards: number) => (cards > 4 ? 'river' : cards > 3 ? 'turn' : 'flop')

/**
 * Everything about your own position, in one cluster at the lower left.
 *
 * Your two cards, your chips, the board and the pot used to be spread across
 * the screen: the board and pot sat in the middle of the table over the felt,
 * and the hand sat on its own in the corner. They now read top to bottom as one
 * column, and nothing sits over the table.
 *
 * Your cards stay face down until you press and hold them, or hold Space,
 * because in the room nobody reads their cards by leaving them face up. A folded
 * hand shows its faces greyed under a cross.
 */
export function TableCluster({
  view,
  peek,
  onPeek,
  compact,
  dealt,
  boardShown,
  showing,
  bigBlind,
  pot = 0,
}: {
  view: RoomView
  peek: boolean
  onPeek: (held: boolean) => void
  /** The 2D table carries the board and the pot on its felt, so the cluster keeps your hand. */
  compact: boolean
  /** Whether your cards have landed; the cluster shows them as they arrive, not before. */
  dealt: boolean
  /** Board cards the felt has turned face up, or null to read the whole board (3D). */
  boardShown: number | null
  /** Whether the showdown is telling your hand right now. */
  showing: boolean
  /** What is in the middle, where the table does not say it itself, or nought. */
  pot?: number
  /** Amounts in this many chips to the big blind, or in chips when null. */
  bigBlind: number | null
}) {
  const hero = view.seats.find((seat) => seat.playerId === view.selfId)
  const holding = hero?.hasHole && hero.hole !== null && dealt
  const showFaces = holding && (peek || hero?.folded === true)
  // Named against the board the felt has turned over, never the board the server has dealt:
  // the view runs ahead of the felt, and a pair named early is the river given away.
  const visibleBoard = boardShown === null ? view.board : view.board.slice(0, boardShown)
  const readout = holding && showFaces ? readoutFor(hero?.hole ?? [], visibleBoard) : null
  return (
    <section
      className={`table-cluster${compact ? ' compact' : ''}${showing ? ' showing' : ''}`}
      aria-label={compact ? 'Your hand and chips' : 'Your hand, chips and board'}
    >
      {/* From the bottom: you, your cards, the board. What comes and goes is on top, so that nothing
          under it ever moves. */}
      {compact || visibleBoard.length === 0 ? null : (
        <section
          className="cluster-board"
          aria-label={`${streetOf(visibleBoard.length)}, ${visibleBoard.length} community cards`}
        >
          {visibleBoard.map((card, index) => (
            // The flop arrives as three cards in one message; each lands a beat
            // after the last so it reads as dealt rather than appearing at once.
            <div
              className="cluster-board-card"
              key={boardSlots[index] ?? `${card.rank}${card.suit}`}
              style={{ animationDelay: index < 3 ? `${index * 280}ms` : '0ms' }}
            >
              <PlayingCard card={card} />
            </div>
          ))}
        </section>
      )}
      {pot > 0 ? (
        <p
          className="cluster-in-pot"
          role="status"
          aria-label={`Pot ${formatAmount(pot, false, bigBlind)}`}
        >
          <span>Pot</span> <RollingAmount value={pot} abbreviated={false} bigBlind={bigBlind} />
        </p>
      ) : null}
      {hero?.hasHole && dealt ? (
        <button
          type="button"
          className={`hero-cards${peek ? ' peeking' : ''}${hero.folded ? ' folded' : ''}`}
          aria-label={peek ? 'Your cards' : 'Press and hold to look at your cards'}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            onPeek(true)
          }}
          onPointerUp={() => onPeek(false)}
          onPointerCancel={() => onPeek(false)}
          onLostPointerCapture={() => onPeek(false)}
        >
          {showFaces && hero.hole !== null
            ? hero.hole.map((card) => <PlayingCard key={`${card.rank}${card.suit}`} card={card} />)
            : [<CardBack key="first" />, <CardBack key="second" />]}
          {hero.folded ? <span className="fold-stamp" aria-hidden="true" /> : null}
          {/* The phone says it under its cards; the desktop said nothing, and
              face-down cards read as a hand nobody can see. */}
          {peek || hero.folded ? null : (
            <span className="hero-peek-hint" aria-hidden="true">
              Hold to peek
            </span>
          )}
        </button>
      ) : null}
      {readout === null || hero?.folded ? null : <p className="cluster-readout">{readout.full}</p>}
      {hero === undefined ? null : (
        <div className="cluster-you">
          {/* An all-in is over for the server well before the table has told it: your cards are still there. */}
          <Portrait
            name={hero.name}
            busy={view.phase === 'hand' || (hero.hasHole && dealt) || visibleBoard.length > 0}
          />
          <span className="cluster-name">{hero.name}</span>
          <p className="cluster-chips">
            {compact ? <i aria-hidden="true" /> : null}
            <RollingAmount value={hero.stack} abbreviated={compact} bigBlind={bigBlind} />
          </p>
        </div>
      )}
    </section>
  )
}

/**
 * You, by your chips. Where the room has a dressing compartment this is the way to it: a
 * change of clothes belongs to the person, not to a row of buttons.
 */
function Portrait({ name, busy }: { name: string | null; busy: boolean }) {
  const room = useRoomOffer()
  const letters = <span aria-hidden="true">{initials(name)}</span>
  const [known, setKnown] = useState(true)
  useEffect(() => setKnown(dressingSeen()), [])
  const seen = () => {
    rememberDressing()
    setKnown(true)
  }
  if (room === null) return <span className="cluster-portrait">{letters}</span>
  const look = () => {
    seen()
    room.openLook()
  }
  const portrait = (
    <button
      type="button"
      className={`cluster-portrait${known ? '' : ' unseen'}`}
      aria-label="Your look"
      title="Dressing room"
      onClick={look}
    >
      {letters}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 8.4V7.2a2.2 2.2 0 1 0-2.2-2.2M12 8.4l8.6 6.6a1.3 1.3 0 0 1-.8 2.3H4.2a1.3 1.3 0 0 1-.8-2.3Z" />
      </svg>
    </button>
  )
  // Not over anybody while there is a hand to play: it keeps till the next pause.
  if (known || busy) return portrait
  return (
    <>
      {portrait}
      <button type="button" className="dressing-sign" onClick={look}>
        Dressing room
      </button>
    </>
  )
}
