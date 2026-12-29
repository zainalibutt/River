import type { ReportReason } from '@river/server/wire'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { BotTag } from '@/components/bot-tag'
import { ChatFace } from '@/components/room-table/chat-face'
import { enamelOf } from '@/components/room-table/enamel'
import { NOTE_LONGEST, REASONS, type ReportAnswer, reportCopy } from '@/lib/report'

export interface Person {
  playerId: string
  name: string
}

/** Everybody else at the table, by face, so that somebody who has said nothing can be opened too. */
export function Company({
  people,
  quiet,
  onPerson,
}: {
  people: readonly Person[]
  quiet: ReadonlySet<string>
  onPerson: (person: Person) => void
}) {
  if (people.length === 0) return null
  return (
    <ul className="chat-company" aria-label="At the table">
      {people.map((person) => (
        <li key={person.playerId}>
          <button
            type="button"
            className={quiet.has(person.playerId) ? 'muted' : undefined}
            aria-label={`${person.name}${quiet.has(person.playerId) ? ', muted' : ''}`}
            title={person.name}
            onClick={() => onPerson(person)}
          >
            <span className={`chat-face enamel-${enamelOf(person.playerId)}`} aria-hidden="true">
              <ChatFace playerId={person.playerId} name={person.name} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * One person at the table, and what can be done about them: mute, block and report. It takes the
 * place of the talk in the chat panel, clear of the cards and of the player's own controls.
 */
export function PersonCard({
  person,
  muted,
  blocked,
  canBlock,
  back,
  onBack,
  onMute,
  onBlock,
  onReport,
}: {
  person: Person
  muted: boolean
  blocked: boolean
  /** Only an account keeps a list of the blocked, and only another player can be on it. */
  canBlock: boolean
  /** Where the way out goes, in words. */
  back: string
  onBack: () => void
  onMute: (on: boolean) => void
  onBlock: (on: boolean) => Promise<boolean>
  onReport: (reason: ReportReason, note: string) => Promise<ReportAnswer>
}) {
  const { name } = person
  const card = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const id = useId()
  const [told, setTold] = useState('')
  const [busy, setBusy] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')

  // The keyboard comes in with the card, and goes back to whatever opened it.
  useEffect(() => {
    const opener = document.activeElement
    const panel = card.current?.parentElement
    title.current?.focus({ preventScroll: true })
    return () => {
      const still = opener instanceof HTMLElement && opener !== document.body && opener.isConnected
      const to = still ? opener : panel?.querySelector<HTMLElement>('[data-chat-talk]')
      to?.focus({ preventScroll: true })
    }
  }, [])

  const block = async (on: boolean) => {
    setBusy(true)
    const done = await onBlock(on)
    setBusy(false)
    if (!done) setTold('That did not go through. Try again in a moment.')
    else if (on) setTold(`${name} is blocked. You will not hear from them at any table.`)
    else setTold(`${name} is unblocked.${muted ? ' They are still muted for you.' : ''}`)
  }
  const report = async (event: FormEvent) => {
    event.preventDefault()
    if (reason === null || busy) return
    setBusy(true)
    setTold('Sending your report…')
    const answer = await onReport(reason, note.trim())
    setBusy(false)
    setTold(reportCopy(answer, name))
    // Kept as it was written, unless it has arrived.
    if (answer.kind !== 'recorded') return
    setReporting(false)
    setReason(null)
    setNote('')
    title.current?.focus({ preventScroll: true })
  }

  return (
    <section
      ref={card}
      className="person-card"
      aria-labelledby={`${id}-name`}
      onKeyDown={(event) => {
        // A letter pressed on one of these buttons must not fold the hand behind them. Tab goes
        // on, because the phone's sheet keeps the keyboard inside itself with it.
        if (event.key !== 'Tab') event.stopPropagation()
        if (event.key === 'Escape') onBack()
      }}
    >
      <button type="button" className="person-back" onClick={onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.5 6 8.5 12l6 6" />
        </svg>
        {back}
      </button>
      <header className="person-head">
        <span className={`chat-face enamel-${enamelOf(person.playerId)}`} aria-hidden="true">
          <ChatFace playerId={person.playerId} name={name} />
        </span>
        <div>
          <h3 ref={title} id={`${id}-name`} tabIndex={-1}>
            {name}
            <BotTag playerId={person.playerId} />
          </h3>
          <p>
            {blocked
              ? 'Blocked. Their chat and emotes are hidden at every table.'
              : muted
                ? 'Muted. Their chat and emotes are hidden in this browser.'
                : 'They are not told if you mute, block or report them.'}
          </p>
        </div>
      </header>
      <div className="person-acts">
        {blocked ? null : (
          <button
            type="button"
            className="person-act"
            onClick={() => {
              onMute(!muted)
              setTold(muted ? `${name} is no longer muted.` : `${name} is muted for you.`)
            }}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
        )}
        {canBlock ? (
          <button
            type="button"
            className="person-act"
            disabled={busy}
            onClick={() => void block(!blocked)}
          >
            {blocked ? 'Unblock' : 'Block'}
          </button>
        ) : null}
        <button
          type="button"
          className="person-act"
          aria-expanded={reporting}
          onClick={() => {
            setReporting(!reporting)
            setTold('')
          }}
        >
          Report
        </button>
      </div>
      {reporting ? (
        <form className="person-report" onSubmit={report}>
          <fieldset>
            <legend>What is wrong?</legend>
            {(Object.keys(REASONS) as ReportReason[]).map((key) => (
              <label key={key}>
                <input
                  type="radio"
                  name={`${id}-reason`}
                  checked={reason === key}
                  onChange={() => setReason(key)}
                />
                <span>{REASONS[key]}</span>
              </label>
            ))}
          </fieldset>
          <label htmlFor={`${id}-note`}>Anything to add, if you like</label>
          <textarea
            id={`${id}-note`}
            rows={2}
            maxLength={NOTE_LONGEST}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <p>
            The last few things they said at this table go with it. {name} is never told about it,
            or who sent it. See the{' '}
            <a href="/rules" target="_blank" rel="noreferrer">
              rules
            </a>
            .
          </p>
          <button type="submit" className="person-send" disabled={reason === null || busy}>
            Send report
          </button>
        </form>
      ) : null}
      <p className="person-told" role="status">
        {told}
      </p>
    </section>
  )
}
