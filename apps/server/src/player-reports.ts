/**
 * Reports one player makes of another, and what a table keeps so that one can be read.
 *
 * What was said comes from this server's own memory and never from whoever is
 * reporting, who could otherwise put words in somebody's mouth. Nobody at the
 * table is told that a report was made.
 */

export const REPORT_REASONS = ['abuse', 'threats', 'child', 'spam', 'cheating', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

export function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.includes(value as ReportReason)
}

export type ReportOutcome =
  | { kind: 'recorded' }
  | { kind: 'refused'; reason: 'self' | 'not-here' | 'too-many' | 'unavailable' }

/** One line as the table heard it. */
export interface SaidLine {
  text: string
  atMs: number
}

export interface PlayerReport {
  reporterId: string
  reportedId: string
  tableId: string
  reason: ReportReason
  note: string | null
  lines: readonly SaidLine[]
}

export interface PlayerReportStore {
  add(report: PlayerReport): Promise<void>
}

export const NOTE_LONGEST = 300

/**
 * Text the database will take. It refuses a null character or half a character
 * pair, so one of either in a line of chat would otherwise make whoever said it
 * impossible to report.
 */
export function storable(text: string): string {
  return text
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\p{Cs}/gu, '\uFFFD')
    .trim()
}

export const LINES_KEPT = 10
/** People a table remembers the words of, so a stream of passing guests cannot fill the memory. */
export const SPEAKERS_KEPT = 60

/** The last few things each player said at one table. It goes when the table does. */
export class TableTalk {
  private readonly said = new Map<string, SaidLine[]>()

  heard(playerId: string, text: string, atMs: number): void {
    const lines = [...(this.said.get(playerId) ?? []), { text: storable(text), atMs }]
    // Taken out and put back, so whoever has been quiet the longest is first to be forgotten.
    this.said.delete(playerId)
    this.said.set(playerId, lines.slice(-LINES_KEPT))
    for (const quietest of this.said.keys()) {
      if (this.said.size <= SPEAKERS_KEPT) break
      this.said.delete(quietest)
    }
  }

  has(playerId: string): boolean {
    return this.said.has(playerId)
  }

  lines(playerId: string): SaidLine[] {
    return (this.said.get(playerId) ?? []).map((line) => ({ ...line }))
  }
}

export const REPORTS_AN_HOUR = 5
const HOUR_MS = 60 * 60 * 1000

/** How many reports each player may still make, whichever table or connection they make them from. */
export class ReportAllowance {
  private readonly made = new Map<string, number[]>()

  /** Uses one up, or says there are none left. */
  take(playerId: string, nowMs: number): boolean {
    for (const [other, times] of this.made) {
      const recent = times.filter((at) => at > nowMs - HOUR_MS)
      if (recent.length === 0) this.made.delete(other)
      else this.made.set(other, recent)
    }
    const mine = this.made.get(playerId) ?? []
    if (mine.length >= REPORTS_AN_HOUR) return false
    this.made.set(playerId, [...mine, nowMs])
    return true
  }
}
