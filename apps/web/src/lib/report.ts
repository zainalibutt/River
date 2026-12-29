import type { ReportOutcome, ReportReason } from '@river/server/wire'
import type { RiverSocket } from './socket'

/** Why somebody is reported, in the order it is offered. */
export const REASONS: Record<ReportReason, string> = {
  abuse: 'Abusive or hateful',
  threats: 'Threats or harassment',
  child: 'A child may be at risk',
  spam: 'Spam or advertising',
  cheating: 'Cheating or collusion',
  other: 'Something else',
}

/** The server takes no more. */
export const NOTE_LONGEST = 300

/** What became of a report: what the server said, or that it said nothing. */
export type ReportAnswer = ReportOutcome | { kind: 'unsent' } | { kind: 'unanswered' }

/** Longer than the server gives its database, so that its answer is the one that is heard. */
const ANSWER_MS = 12_000

export function sendReport(
  socket: Pick<RiverSocket, 'report' | 'subscribe' | 'subscribeState'> | null,
  playerId: string,
  reason: ReportReason,
  note: string,
  waitMs = ANSWER_MS,
): Promise<ReportAnswer> {
  if (socket === null) return Promise.resolve({ kind: 'unsent' })
  return new Promise((resolve) => {
    let requestId: string | null = null
    const done = (answer: ReportAnswer) => {
      clearTimeout(timer)
      stopHearing()
      stopWatching()
      resolve(answer)
    }
    const stopHearing = socket.subscribe((message) => {
      if (requestId === null) return
      if (message.kind === 'report' && message.requestId === requestId) done(message.outcome)
      if (message.kind === 'error' && message.requestId === requestId)
        done({ kind: 'refused', reason: 'unavailable' })
    })
    const stopWatching = socket.subscribeState((state) => {
      if (state === 'closed') done({ kind: 'unanswered' })
    })
    const timer = setTimeout(() => done({ kind: 'unanswered' }), waitMs)
    try {
      requestId = socket.report(playerId, reason, note)
    } catch {
      done({ kind: 'unsent' })
    }
  })
}

/** What happened, said plainly. Whoever was reported is muted either way. */
export function reportCopy(answer: ReportAnswer, name: string): string {
  const muted = `${name} is muted for you.`
  if (answer.kind === 'recorded')
    return `Your report was recorded, with the last things ${name} said here if they spoke. A person will read it within a week and may remove them. We do not write back about it. ${muted}`
  if (answer.kind === 'unanswered')
    return `No answer came back, so your report may not have been recorded. ${muted}`
  if (answer.kind === 'refused') {
    if (answer.reason === 'self') return 'You cannot report yourself.'
    if (answer.reason === 'too-many')
      return `Not recorded: you have sent several reports in the last hour. Try again later. ${muted}`
    if (answer.reason === 'not-here')
      return `Not recorded: ${name} is no longer at this table. ${muted}`
  }
  return `Your report could not be recorded, so nobody will see it. Try again in a moment. ${muted}`
}
