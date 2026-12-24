import { DEFAULT_STAKE, type TurnAction } from '@river/engine'
import type { RoomView } from '@river/server'
import { useEffect, useState } from 'react'
import {
  DialCase,
  DialCrystal,
  DialFace,
  DialSlot,
  dialShape,
  HubSeconds,
  type MenuSlot,
  TurnArc,
} from '@/components/room-table/dial'
import { HoldAction } from '@/components/room-table/hold-action'
import { ACTION_ICON } from '@/components/room-table/icons'
import { focusFirstAction, isKeyboardDriven } from '@/components/room-table/keyboard-focus'
import { RaiseRing } from '@/components/room-table/raise-ring'
import { coachLine, firstHandPlayed } from '@/lib/first-hand'
import { formatAmount } from '@/lib/presentation'
import { PRESET_LABELS, type PresetKind } from '@/lib/preset'
import type { SeatRequest } from '@/lib/seat-request'

/**
 * The action menu: a dial in three thirds, fixed at the lower centre of the screen.
 *
 * Call or check at the top left, bet or raise at the top right, fold at the
 * bottom, and the whole of each third is the button. The slots never move, so fold is in the same place whether or not a
 * raise is legal. Before your turn the same thirds arm presets, ghosted,
 * which keeps every action in one place instead of a second row of chips.
 * Raising opens a layer in the same spot rather than a second surface.
 */
export function ActionMenu({
  view,
  localTurn,
  raiseTo,
  onRaiseTo,
  onAction,
  onDeal,
  rebuyAmount,
  onRebuy,
  onStand,
  pendingSeat,
  balance,
  claimsEnabled,
  onClaimDaily,
  onClaimRescue,
  canDeal,
  seated,
  kicked,
  rejoinLabel,
  onRejoin,
  preset,
  onPreset,
  presetArmable,
  quiet = false,
  remainingMs,
  budgetMs,
  turnKey,
  bigBlind,
}: {
  view: RoomView
  localTurn: boolean
  raiseTo: number
  onRaiseTo: (value: number) => void
  onAction: (action: TurnAction) => void
  onDeal: () => void
  /** The rebuy the bankroll can cover, or null when it cannot cover the minimum. */
  rebuyAmount: number | null
  onRebuy: (amount: number) => void
  onStand: () => void
  pendingSeat: { kind: SeatRequest['kind']; waiting: boolean } | null
  balance: number
  claimsEnabled: boolean
  onClaimDaily: () => void
  onClaimRescue: () => void
  canDeal: boolean
  seated: boolean
  kicked: boolean
  /** What the way back says: PLAY HERE when another tab has the seat. */
  rejoinLabel: string
  onRejoin: () => void
  preset: PresetKind | null
  onPreset: (kind: PresetKind | null) => void
  presetArmable: boolean
  /** In the room the dial is there only on your own turn: before it, two words in a bar. */
  quiet?: boolean
  remainingMs: number | null
  budgetMs: number | null
  turnKey: string
  /** Amounts in this many chips to the big blind, or in chips when null. */
  bigBlind: number | null
}) {
  const [raising, setRaising] = useState(false)
  // Read per turn rather than once: the first hand ends between two turns.
  const [coaching, setCoaching] = useState(false)
  useEffect(() => {
    if (turnKey.length > 0) setCoaching(!firstHandPlayed())
  }, [turnKey])
  const legal = localTurn ? view.legal : null

  // A raise layer left open must not survive into the next decision.
  useEffect(() => {
    if (turnKey.length === 0) return
    setRaising(false)
  }, [turnKey])

  const hasTurn = legal !== null
  useEffect(() => {
    if (!hasTurn || turnKey.length === 0 || !isKeyboardDriven()) return
    const focused = document.activeElement
    if (focused === null || focused === document.body || !focused.isConnected) focusFirstAction()
  }, [hasTurn, turnKey])

  useEffect(() => {
    if (legal === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return
      // Ctrl+R is reload and Shift is held to read the table: neither raises.
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (!raising && key === 'r' && legal.raiseTo.enabled) {
        event.preventDefault()
        setRaising(true)
      } else if (raising && key === 'escape') {
        event.preventDefault()
        setRaising(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [legal, raising])

  if (kicked)
    return (
      <div className="ram ram-solo">
        <button type="button" onClick={onRejoin}>
          <span className="cased">{rejoinLabel}</span>
        </button>
      </div>
    )
  if (!seated)
    return (
      <div className={`ram ram-waiting${balance < DEFAULT_STAKE.minBuyIn ? ' recovery' : ''}`}>
        <span className="cased">
          {balance < DEFAULT_STAKE.minBuyIn
            ? `NEED ${formatAmount(DEFAULT_STAKE.minBuyIn, false, bigBlind)} TO SIT`
            : view.seats.some((seat) => seat.playerId === null)
              ? 'SITTING IN AFTER THIS HAND'
              : 'TABLE IS FULL'}
        </span>
        {balance < DEFAULT_STAKE.minBuyIn ? (
          <div className="recovery-actions">
            <button type="button" disabled={!claimsEnabled} onClick={onClaimDaily}>
              <span className="cased">DAILY CHIPS</span>
            </button>
            <button type="button" disabled={!claimsEnabled} onClick={onClaimRescue}>
              <span className="cased">BUST RESCUE</span>
            </button>
          </div>
        ) : null}
      </div>
    )
  if (legal === null) {
    if (view.phase === 'open' && canDeal)
      return (
        <div className="ram ram-solo">
          <button type="button" className="deal" onClick={onDeal}>
            <span className="cased">DEAL</span>
          </button>
        </div>
      )
    // Seated, with the table to yourself. There is nothing to press until
    // somebody else is in a seat, and saying so beats an empty rail.
    if (view.phase === 'open' && view.seats.filter((seat) => seat.playerId !== null).length < 2)
      return (
        <div className="ram ram-waiting">
          <span className="cased">WAITING FOR PLAYERS</span>
        </div>
      )
    // A busted player is not dealt in, so this stays up through the hands that
    // follow rather than only in the gap between them. It used to offer one
    // full rebuy the bankroll often could not cover, with no way out of the
    // seat - and the rescue is only for somebody out of one.
    if (view.seats.some((seat) => seat.playerId === view.selfId && seat.busted)) {
      const waitingFor = pendingSeat?.waiting === true ? pendingSeat.kind : null
      return (
        <div className="ram ram-waiting recovery">
          <span className="cased">
            {waitingFor === 'rebuy'
              ? 'REBUYING AFTER THIS HAND'
              : waitingFor === 'stand'
                ? 'STANDING AFTER THIS HAND'
                : rebuyAmount === null
                  ? `NEED ${formatAmount(DEFAULT_STAKE.minBuyIn, false, bigBlind)} TO REBUY`
                  : 'OUT OF CHIPS'}
          </span>
          <div className="recovery-actions">
            {rebuyAmount === null ? null : (
              <button
                type="button"
                className={pendingSeat?.kind === 'rebuy' ? 'queued' : undefined}
                aria-pressed={pendingSeat?.kind === 'rebuy'}
                onClick={() => onRebuy(rebuyAmount)}
              >
                <span className="cased">REBUY {formatAmount(rebuyAmount, false, bigBlind)}</span>
              </button>
            )}
            <button
              type="button"
              className={pendingSeat?.kind === 'stand' ? 'queued' : undefined}
              aria-pressed={pendingSeat?.kind === 'stand'}
              onClick={onStand}
            >
              <span className="cased">STAND UP</span>
            </button>
          </div>
        </div>
      )
    }
    if (presetArmable) {
      const arm = (kind: PresetKind) => onPreset(preset === kind ? null : kind)
      if (quiet)
        return (
          <section className="preset-bar" aria-label="Preset actions">
            {(['check-fold', 'call-any'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={preset === kind}
                aria-label={PRESET_LABELS[kind]}
                onClick={() => arm(kind)}
              >
                <span>{kind === 'check-fold' ? 'Check or fold' : 'Call any'}</span>
              </button>
            ))}
          </section>
        )
      const key = (slot: MenuSlot, kind: PresetKind, icon: React.ReactNode, word: string) => (
        <DialSlot slot={slot}>
          <button
            type="button"
            className={`action-button${preset === kind ? ' armed' : ''}`}
            style={dialShape(slot)}
            aria-pressed={preset === kind}
            aria-label={PRESET_LABELS[kind]}
            onClick={() => arm(kind)}
          >
            <DialFace slot={slot} icon={icon} word={word} />
          </button>
        </DialSlot>
      )
      return (
        <section className="action-menu ghosted" aria-label="Preset actions">
          <DialCase />
          {key('call', 'call-any', ACTION_ICON.call, 'Call any')}
          <DialSlot slot="raise">
            <span
              className="action-button placeholder"
              style={dialShape('raise')}
              aria-hidden="true"
            />
          </DialSlot>
          {key('fold', 'check-fold', ACTION_ICON.checkFold, 'Check / fold')}
          <DialCrystal />
        </section>
      )
    }
    if (quiet) return null
    return (
      <div className="ram ram-waiting">
        <span className="cased">WAITING</span>
      </div>
    )
  }

  const min = legal.raiseTo.min
  const max = legal.allIn.amount
  const clampRaise = (value: number) => Math.min(max, Math.max(min, Math.round(value)))
  const clamped = clampRaise(raiseTo)
  const checking = legal.check.enabled

  if (raising && legal.raiseTo.enabled) {
    return (
      <RaiseRing
        view={view}
        legal={legal}
        value={clamped}
        onValue={(value) => onRaiseTo(clampRaise(value))}
        onRaise={() => onAction({ kind: 'raiseTo', to: clamped })}
        onAllIn={() => onAction({ kind: 'allIn' })}
        onCancel={() => setRaising(false)}
        bigBlind={bigBlind}
        remainingMs={remainingMs}
        budgetMs={budgetMs}
      />
    )
  }

  const labels: Record<'call' | 'raise', string> = {
    call: checking ? 'CHECK' : `CALL ${formatAmount(legal.call.amount, false, bigBlind)}`,
    raise: legal.raiseTo.enabled
      ? checking
        ? 'BET'
        : 'RAISE'
      : `ALL IN ${formatAmount(max, false, bigBlind)}`,
  }
  return (
    <section className="action-menu" aria-label="Your action">
      <DialCase />
      <TurnArc key={turnKey} remainingMs={remainingMs} budgetMs={budgetMs} />
      <p className="visually-hidden">Your turn</p>
      {coaching ? (
        <p className="action-coach" role="note">
          {coachLine(
            checking,
            checking ? 'Check' : `Call ${formatAmount(legal.call.amount, false, bigBlind)}`,
          )}
        </p>
      ) : null}
      {/* Shown only once a keyboard is on the buttons: the keys that skip them. */}
      <p className="action-keys" aria-hidden="true">
        <kbd>C</kbd> {checking ? 'Check' : 'Call'}
        {legal.raiseTo.enabled ? (
          <>
            {' '}
            <kbd>R</kbd> {checking ? 'Bet' : 'Raise'}
          </>
        ) : null}
        {checking ? null : (
          <>
            {' '}
            <kbd>F</kbd> Fold
          </>
        )}
      </p>
      <DialSlot slot="call">
        <HoldAction
          className={`action-button${checking ? ' check' : ''}`}
          style={dialShape('call')}
          duration={0}
          disabled={!(checking || legal.call.enabled)}
          ariaLabel={labels.call}
          keyShortcut="C"
          onComplete={() => onAction(checking ? { kind: 'check' } : { kind: 'call' })}
        >
          <DialFace
            slot="call"
            icon={checking ? ACTION_ICON.check : ACTION_ICON.call}
            word={checking ? 'Check' : 'Call'}
            figure={checking ? undefined : formatAmount(legal.call.amount, false, bigBlind)}
          />
        </HoldAction>
      </DialSlot>
      <DialSlot slot="raise">
        {legal.raiseTo.enabled ? (
          <button
            type="button"
            className="action-button"
            style={dialShape('raise')}
            aria-label={labels.raise}
            aria-keyshortcuts="R"
            onClick={() => setRaising(true)}
          >
            <DialFace slot="raise" icon={ACTION_ICON.raise} word={checking ? 'Bet' : 'Raise'} />
          </button>
        ) : (
          <HoldAction
            className="action-button all-in"
            style={dialShape('raise')}
            duration={600}
            disabled={!legal.allIn.enabled}
            ariaLabel={labels.raise}
            onComplete={() => onAction({ kind: 'allIn' })}
          >
            <DialFace
              slot="raise"
              icon={ACTION_ICON.allIn}
              word="All in"
              figure={formatAmount(max, false, bigBlind)}
              small="Hold"
            />
          </HoldAction>
        )}
      </DialSlot>
      <DialSlot slot="fold">
        {/* Folding when checking is free is always a mistake, so it is the one
            ordinary action that asks for a short hold. Facing a bet it is a
            normal decision and takes a plain press. It says so, because a fold
            that wants a hold looked like a button that had not heard the click,
            and the second click landed on Check. */}
        <HoldAction
          className="action-button"
          style={dialShape('fold')}
          duration={checking ? 400 : 0}
          disabled={!legal.fold.enabled}
          ariaLabel={checking ? 'Fold, hold to confirm' : 'Fold'}
          keyShortcut={checking ? undefined : 'F'}
          onComplete={() => onAction({ kind: 'fold' })}
        >
          <DialFace
            slot="fold"
            icon={ACTION_ICON.fold}
            word="Fold"
            small={checking ? 'Hold' : undefined}
          />
        </HoldAction>
      </DialSlot>
      <DialCrystal>
        <HubSeconds remainingMs={remainingMs} budgetMs={budgetMs} />
      </DialCrystal>
    </section>
  )
}
