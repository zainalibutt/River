import { DEFAULT_STAKE, type TurnAction } from '@river/engine'
import type { RoomView } from '@river/server'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useSeconds } from '@/components/room-table/dial'
import styles from '@/components/room-table/dressing-hand.module.css'
import { useRoomOffer } from '@/components/room-table/room-link'
import { PlayingCard } from '@/components/table-pieces'
import { formatAmount } from '@/lib/presentation'

/** What there is to answer, in as few words as will do. */
export function standing(view: RoomView, bigBlind: number | null): string {
  const hero = view.seats.find((seat) => seat.playerId === view.selfId)
  const out = Math.max(0, ...view.seats.map((seat) => seat.betStreet))
  const owed = Math.max(0, out - (hero?.betStreet ?? 0))
  const raised = view.board.length === 0 ? out > DEFAULT_STAKE.bigBlind : out > 0
  if (!raised) return view.board.length === 0 ? 'Not raised' : 'No bet'
  const to = formatAmount(out, true, bigBlind)
  return `${view.board.length === 0 ? 'Raised to' : 'Bet'} ${to}${owed === 0 ? ', matched' : ''}`
}

/**
 * The hand, kept by the looking-glass. Somebody trying on a coat still has cards: they stay where
 * they are when it is their turn, and can check, call or fold from here. A raise is worth going
 * back to the table for.
 */
export function DressingHand({
  view,
  boardShown,
  localTurn,
  remainingMs,
  budgetMs,
  bigBlind,
  onAction,
}: {
  view: RoomView
  /** Board cards the felt has turned face up, or null when it has turned them all. */
  boardShown: number | null
  localTurn: boolean
  remainingMs: number | null
  budgetMs: number | null
  bigBlind: number | null
  onAction: (action: TurnAction) => void
}) {
  const room = useRoomOffer()
  const slot = room?.handSlot ?? null
  const seconds = useSeconds(slot === null ? null : remainingMs)
  const legal = localTurn ? view.legal : null
  const checking = legal?.check.enabled === true
  // The dressing room keeps the table's keys from the table; these three it lets through.
  useEffect(() => {
    if (slot === null || legal === null) return
    const press = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'c' && checking) onAction({ kind: 'check' })
      else if (key === 'c' && legal.call.enabled) onAction({ kind: 'call' })
      else if (key === 'f' && !checking && legal.fold.enabled) onAction({ kind: 'fold' })
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [slot, legal, checking, onAction])

  if (slot === null || room === null) return null
  const hero = view.seats.find((seat) => seat.playerId === view.selfId)
  const board = boardShown === null ? view.board : view.board.slice(0, boardShown)
  const actor = view.seats.find((seat) => seat.playerId === view.currentActor?.playerId)
  const live = view.phase === 'hand' && hero?.hasHole === true
  const left = localTurn && remainingMs !== null && budgetMs !== null ? remainingMs / budgetMs : 1
  return createPortal(
    <section className={styles.hand} data-turn={localTurn ? '' : undefined} aria-label="Your hand">
      {live && hero.hole !== null ? (
        <div className={styles.cards}>
          <span className={styles.hole} data-folded={hero.folded ? '' : undefined}>
            {hero.hole.map((card) => (
              <PlayingCard key={`${card.rank}${card.suit}`} card={card} />
            ))}
          </span>
          <span className={styles.board}>
            {board.map((card) => (
              <PlayingCard key={`${card.rank}${card.suit}`} card={card} />
            ))}
          </span>
          {/* They stand on a brass tube, and on your turn it runs out as the clock does. */}
          <i className={styles.tube} aria-hidden="true">
            {localTurn ? (
              <b
                key={`${view.handNumber}:${view.street}:${view.turnDeadlineMs}`}
                style={{
                  animationDuration: `${Math.max(0, remainingMs ?? 0)}ms`,
                  ['--left' as string]: left,
                }}
              />
            ) : null}
          </i>
          <p className={styles.line} role="status">
            <span>
              {localTurn
                ? `Your turn. ${standing(view, bigBlind)}`
                : hero.folded
                  ? 'You folded'
                  : actor?.name
                    ? `${actor.name} to act`
                    : 'Dealing'}
            </span>
            <small>Pot {formatAmount(view.pot, false, bigBlind)}</small>
            {localTurn && seconds !== null ? (
              <time data-late={seconds <= 5 ? '' : undefined}>{seconds}</time>
            ) : null}
          </p>
        </div>
      ) : null}
      <div className={styles.keys}>
        {legal === null ? null : (
          <>
            <button
              type="button"
              className={styles.main}
              disabled={!checking && !legal.call.enabled}
              onClick={() => onAction(checking ? { kind: 'check' } : { kind: 'call' })}
            >
              {checking ? 'Check' : `Call ${formatAmount(legal.call.amount, false, bigBlind)}`}
            </button>
            {checking ? null : (
              <button
                type="button"
                className={styles.leather}
                disabled={!legal.fold.enabled}
                onClick={() => onAction({ kind: 'fold' })}
              >
                Fold
              </button>
            )}
          </>
        )}
        <button type="button" className={styles.back} onClick={room.closeLook}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
          </svg>
          {legal === null ? 'Back to the table' : 'Raise at the table'}
        </button>
      </div>
    </section>,
    slot,
  )
}
