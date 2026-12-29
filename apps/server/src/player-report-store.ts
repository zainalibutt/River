import { isBotPlayer } from './bot-service.js'
import type { PlayerReport, PlayerReportStore } from './player-reports.js'
import { readBody, sendBounded, serviceHeaders } from './supabase-rest.js'

export interface SupabasePlayerReportsOptions {
  supabaseUrl: string
  serviceRoleKey: string
  fetch?: typeof fetch
  timeoutMs?: number
}

/**
 * Reports written to public.player_reports with the service role, the only one that can read them.
 *
 * It throws on anything but a written row, a database without the table included: whoever
 * reported is told that nothing was recorded, and the tables play on.
 */
export class SupabasePlayerReports implements PlayerReportStore {
  private readonly url: string
  private readonly serviceRoleKey: string
  private readonly request: typeof fetch
  private readonly timeoutMs: number

  constructor(options: SupabasePlayerReportsOptions) {
    this.url = `${options.supabaseUrl.replace(/\/$/, '')}/rest/v1/player_reports`
    this.serviceRoleKey = options.serviceRoleKey
    this.request = options.fetch ?? fetch
    this.timeoutMs = options.timeoutMs ?? 5_000
  }

  async add(report: PlayerReport): Promise<void> {
    // The house's players have no account for the row to point at.
    const house = isBotPlayer(report.reportedId)
    const response = await sendBounded(
      this.request,
      this.url,
      {
        method: 'POST',
        body: JSON.stringify({
          reporter: report.reporterId,
          reported_player: house ? null : report.reportedId,
          reported_bot: house ? report.reportedId : null,
          table_id: report.tableId,
          reason: report.reason,
          note: report.note,
          lines: report.lines.map((line) => ({
            text: line.text,
            at: new Date(line.atMs).toISOString(),
          })),
        }),
      },
      { ...serviceHeaders(this.serviceRoleKey), prefer: 'return=minimal' },
      this.timeoutMs,
    )
    await readBody(response)
  }
}
