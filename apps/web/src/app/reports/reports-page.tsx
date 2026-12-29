'use client'

import type { DeskPage, DeskReport, ReportOutcomeKind } from '@river/server'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { CarriagePicture } from '@/components/carriage-picture'
import { RiverWordmark } from '@/components/river-wordmark'
import { createRiverAuthClient, ensureRiverSession, loadBrowserAuthConfig } from '@/lib/auth'
import { REASONS } from '@/lib/report'
import { DONE, letBack, readReports, settleReport } from '@/lib/report-desk'
import './reports.css'

const token = async () =>
  (await ensureRiverSession(createRiverAuthClient(await loadBrowserAuthConfig()))).access_token

const when = (at: string) =>
  new Date(at).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

function Report({
  report,
  busy,
  onSettle,
}: {
  report: DeskReport
  busy: boolean
  onSettle?: (outcome: ReportOutcomeKind) => void
}) {
  // Removing somebody is asked twice, in the same place, because it puts them out at once.
  const [sure, setSure] = useState(false)
  return (
    <li className={report.reason === 'child' && report.outcome === null ? 'urgent' : ''}>
      <h3>
        {report.name}
        <time dateTime={report.at}>{when(report.at)}</time>
      </h3>
      <p className="desk-reason">
        {REASONS[report.reason]}. Reported by {report.reporter ?? 'a player since deleted'}.
      </p>
      {report.note === null ? null : <blockquote>{report.note}</blockquote>}
      {report.lines.length === 0 ? (
        <p className="desk-quiet">They had said nothing at the table.</p>
      ) : (
        <ol className="desk-lines" aria-label={`What ${report.name} said`}>
          {report.lines.map((line) => (
            <li key={`${line.at}${line.text}`}>
              <time dateTime={line.at}>{when(line.at).slice(-5)}</time>
              <span>{line.text}</span>
            </li>
          ))}
        </ol>
      )}
      {report.outcome !== null ? (
        <p className="desk-quiet">{DONE[report.outcome]}</p>
      ) : (
        <div className="desk-actions">
          {report.playerId === null ? null : (
            <>
              <button
                type="button"
                className="desk-remove"
                disabled={busy}
                onClick={() => (sure ? onSettle?.('removed') : setSure(true))}
                onBlur={() => setSure(false)}
              >
                {sure ? `Yes, remove ${report.name}` : 'Remove from River'}
              </button>
              <button type="button" disabled={busy} onClick={() => onSettle?.('name')}>
                Take their name away
              </button>
            </>
          )}
          <button type="button" disabled={busy} onClick={() => onSettle?.('nothing')}>
            Nothing to do
          </button>
        </div>
      )}
    </li>
  )
}

export function ReportsPage() {
  const [desk, setDesk] = useState<DeskPage | 'none' | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')

  const read = useCallback(async () => {
    try {
      setDesk((await readReports(token)) ?? 'none')
    } catch {
      setDesk('failed')
    }
  }, [])
  useEffect(() => void read(), [read])

  const act = async (work: () => Promise<void>, done: string) => {
    setBusy(true)
    setSaid('')
    try {
      await work()
      setSaid(done)
      await read()
    } catch (error) {
      setSaid(error instanceof Error ? error.message : 'That did not go through. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="club">
      <nav className="club-rail" aria-label="Reports">
        <RiverWordmark />
        <div className="club-nav">
          <Link href="/" className="club-nav-item privacy-nav-link">
            <span className="club-nav-mark" aria-hidden="true">
              &diams;
            </span>
            <span className="club-nav-label">Back</span>
          </Link>
        </div>
      </nav>
      <div className="club-stage">
        <CarriagePicture />
        <article className="club-folio club-scene record-folio desk-folio">
          {desk === null ? (
            <p className="club-folio-note">Reading the reports.</p>
          ) : desk === 'none' ? (
            <>
              <h1 className="club-folio-title">There is nothing here</h1>
              <p className="club-folio-note">Sign in with the account that runs River.</p>
            </>
          ) : desk === 'failed' ? (
            <p className="club-folio-note">The reports could not be read. Try again in a moment.</p>
          ) : (
            <>
              <header className="club-folio-head">
                <h1 className="club-folio-title">Reports</h1>
                <p className="club-folio-sub">
                  {desk.open.length === 0
                    ? 'Nothing is waiting'
                    : `${desk.open.length} waiting, oldest first`}
                </p>
              </header>
              <p className="desk-said" role="status">
                {said}
              </p>
              {desk.open.some((one) => one.reason === 'child') ? (
                <p className="desk-urgent">
                  A report about a child is waiting. If a child is in danger now, call 999. Sexual
                  content or contact involving a child has to be reported to the National Crime
                  Agency, so keep what the report says.
                </p>
              ) : null}
              <ul className="desk-reports">
                {desk.open.map((report) => (
                  <Report
                    key={report.id}
                    report={report}
                    busy={busy}
                    onSettle={(outcome) =>
                      void act(
                        () => settleReport(report.id, outcome, token),
                        `${report.name}: ${DONE[outcome].toLowerCase()}.`,
                      )
                    }
                  />
                ))}
              </ul>
              {desk.removed.length === 0 ? null : (
                <>
                  <h2 className="record-heading">Removed players</h2>
                  <ul className="desk-removed">
                    {desk.removed.map(({ playerId, name }) => (
                      <li key={playerId}>
                        <span>{name}</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act(() => letBack(playerId, token), `${name} can play again.`)
                          }
                        >
                          Let them back
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {desk.done.length === 0 ? null : (
                <>
                  <h2 className="record-heading">Dealt with</h2>
                  <ul className="desk-reports">
                    {desk.done.map((report) => (
                      <Report key={report.id} report={report} busy={busy} />
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </article>
      </div>
    </div>
  )
}
