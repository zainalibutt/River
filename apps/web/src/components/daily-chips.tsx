'use client'

import type { EconomyStatus } from '@river/engine'
import { useCallback, useEffect, useState } from 'react'
import { DailyWheel, WHEEL_SPIN_MS } from '@/components/daily-wheel'

/**
 * Daily chips, where a player can see them: on the menu's player capsule.
 *
 * The rules and the grant are the server's (see app/api/daily). This only shows what the
 * server says can be claimed, claims it with one press, and says when the next one opens.
 * Nothing pops up and nothing stands between a player and their first hand.
 */

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; status: EconomyStatus }
  | { kind: 'claiming'; status: EconomyStatus }
  | { kind: 'claimed'; delta: number; status: EconomyStatus }
  | { kind: 'unavailable' }

/** A wrapped present in the menu's brass line: the box, its lid, the ribbon and the bow. */
/** The day's chip: brass and oxblood, eight marks round its edge. */
function DayChip() {
  return (
    <svg className="club-daily-chip" viewBox="0 0 48 48" aria-hidden="true">
      <circle className="edge" cx="24" cy="24" r="23" />
      <circle className="marks" cx="24" cy="24" r="19.500" pathLength="80" />
      <circle className="face" cx="24" cy="24" r="15.500" />
      <circle className="ring" cx="24" cy="24" r="12.500" />
      <path
        className="spade"
        d="M24 15.500c2.600 3.600 7 5.400 7 9.200a3.500 3.500 0 0 1-5.900 2.500c.1 1.900.8 3.300 2 4.300h-6.200c1.200-1 1.900-2.400 2-4.300a3.500 3.500 0 0 1-5.900-2.500c0-3.800 4.400-5.600 7-9.200Z"
      />
    </svg>
  )
}

function untilText(atMs: number, nowMs: number): string {
  const minutes = Math.max(1, Math.round((atMs - nowMs) / 60_000))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
}

export function DailyChips({
  accessToken,
  onBalance,
}: {
  /** A fresh token for the signed-in or guest player. */
  accessToken: () => Promise<string>
  /** The new bankroll after a claim, for the capsule's count. */
  onBalance: (balance: number) => void
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [wheelOpen, setWheelOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const call = useCallback(
    async (method: 'GET' | 'POST') => {
      const response = await fetch('/api/daily', {
        method,
        headers: { authorization: `Bearer ${await accessToken()}` },
        cache: 'no-store',
      })
      if (!response.ok) throw new Error(`daily chips ${response.status}`)
      return response.json() as Promise<
        | { status: EconomyStatus }
        | {
            kind: 'granted'
            delta: number
            segment: number
            balance: number
            status: EconomyStatus
          }
        | { kind: 'already-claimed'; status: EconomyStatus }
      >
    },
    [accessToken],
  )

  useEffect(() => {
    let cancelled = false
    call('GET')
      .then((body) => {
        if (!cancelled && 'status' in body) setPhase({ kind: 'ready', status: body.status })
      })
      .catch(() => {
        if (!cancelled) setPhase({ kind: 'unavailable' })
      })
    return () => {
      cancelled = true
    }
  }, [call])

  // The countdown to the next claim, a minute at a time.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  if (phase.kind === 'loading' || phase.kind === 'unavailable') return null
  const status = phase.status
  // The wheel claims, then turns to what the server granted. The balance and the
  // capsule change only once it has settled, so the count does not give the prize away.
  const spin = async (): Promise<{ segment: number; delta: number } | null> => {
    if (phase.kind !== 'ready') return null
    setPhase({ kind: 'claiming', status })
    try {
      const body = await call('POST')
      if ('kind' in body && body.kind === 'granted') {
        const granted = body
        window.setTimeout(() => {
          onBalance(granted.balance)
          setPhase({ kind: 'claimed', delta: granted.delta, status: granted.status })
        }, WHEEL_SPIN_MS)
        return { segment: granted.segment, delta: granted.delta }
      }
      setPhase({ kind: 'ready', status: body.status })
      return null
    } catch {
      setPhase({ kind: 'ready', status })
      return null
    }
  }

  return (
    <div className="club-daily" aria-live="polite">
      {wheelOpen ? (
        <DailyWheel
          prizes={status.daily.prizes}
          onSpin={spin}
          onClose={() => setWheelOpen(false)}
        />
      ) : null}
      <div className="club-capsule-label">Daily chips</div>
      {phase.kind === 'claimed' ? (
        <div className="club-daily-line">
          <strong>+{phase.delta.toLocaleString('en-GB')}</strong>
          <span className="club-capsule-sub">
            Next spin in {untilText(status.daily.nextAtMs, now)}
          </span>
        </div>
      ) : status.daily.claimable ? (
        <div className="club-daily-line">
          {/* The chip opens the day's spin: what it pays is the wheel's, not a sum. */}
          <button
            type="button"
            className="club-daily-claim"
            aria-label="Spin the daily wheel"
            title="Spin the daily wheel"
            disabled={phase.kind === 'claiming'}
            onClick={() => setWheelOpen(true)}
          >
            <DayChip />
          </button>
          <span className="club-capsule-sub">Free spin ready</span>
        </div>
      ) : (
        <div className="club-daily-line">
          <span className="club-daily-waiting">
            <DayChip />
          </span>
          <span className="club-capsule-sub">Next in {untilText(status.daily.nextAtMs, now)}</span>
        </div>
      )}
    </div>
  )
}
