import type { FormEvent } from 'react'

export type UpgradeState = 'idle' | 'editing' | 'sent' | 'expired' | 'error' | 'complete'

export function UpgradePanel({
  state,
  email,
  onEmail,
  onSubmit,
  onRetry,
  onClose,
}: {
  state: UpgradeState
  email: string
  onEmail: (value: string) => void
  onSubmit: (event: FormEvent) => void
  onRetry: () => void
  onClose: () => void
}) {
  if (state === 'sent')
    return (
      <aside className="upgrade-panel" aria-live="polite">
        <strong>Check your email.</strong>
        <span>You can keep playing while River saves your progress.</span>
        <button type="button" onClick={onClose}>
          <span className="cased">DONE</span>
        </button>
      </aside>
    )
  if (state === 'complete')
    return (
      <aside className="upgrade-panel positive" aria-live="polite">
        <strong>Progress saved.</strong>
        <span>Your seat, stack and history stayed put.</span>
        <button type="button" onClick={onClose}>
          <span className="cased">DONE</span>
        </button>
      </aside>
    )
  if (state === 'expired' || state === 'error')
    return (
      <aside className="upgrade-panel" aria-live="polite">
        <strong>
          {state === 'expired'
            ? 'That sign-in link has expired.'
            : 'River could not send that link.'}
        </strong>
        <span>You are still playing as a guest. Your chips are safe.</span>
        <button type="button" onClick={onRetry}>
          <span className="cased">SEND A FRESH LINK</span>
        </button>
      </aside>
    )
  return (
    <form className="upgrade-panel" onSubmit={onSubmit}>
      <label htmlFor="save-email">
        <span className="cased">SAVE YOUR PROGRESS</span>
      </label>
      <input
        id="save-email"
        type="email"
        value={email}
        onChange={(event) => onEmail(event.target.value)}
        placeholder="you@email.com"
        required
      />
      <button type="submit">
        <span className="cased">SEND MAGIC LINK</span>
      </button>
      <button type="button" onClick={onClose}>
        <span className="cased">NOT NOW</span>
      </button>
      {/* A new tab, so reading it never costs the seat. */}
      <a className="upgrade-privacy" href="/privacy" target="_blank" rel="noopener">
        How River uses your email
      </a>
    </form>
  )
}
