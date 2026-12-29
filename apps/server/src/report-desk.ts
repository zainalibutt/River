import type { BanList } from './admin.js'
import type { TokenVerifier } from './auth.js'
import { type JsonAnswer, type JsonCall, jsonDoor, type Listener } from './json-door.js'
import type { ReportReason } from './player-reports.js'
import { readBody, sendBounded, serviceHeaders } from './supabase-rest.js'

// The reports players make, for whoever runs River to work through.
//
//   GET  /api/desk/reports              what is open, what was done lately, who is removed
//   POST /api/desk/reports/<id>         { outcome }  deal with one
//   POST /api/desk/players/<id>/return              let a removed player back in
//        Authorization: Bearer <a developer's access token>
//
// Anybody else is told there is nothing here, whichever of these they ask for.

const DESK_PREFIX = '/api/desk/'

/** The player is removed, only their name is, or there was nothing to act on. */
export const REPORT_OUTCOMES = ['removed', 'name', 'nothing'] as const
export type ReportOutcomeKind = (typeof REPORT_OUTCOMES)[number]

export interface DeskReport {
  id: number
  at: string
  reason: ReportReason
  note: string | null
  lines: { text: string; at: string }[]
  tableId: string
  /** Null for one of the house's players, or once whoever it is has been erased. */
  playerId: string | null
  name: string
  reporter: string | null
  outcome: ReportOutcomeKind | null
}

export interface DeskPage {
  open: DeskReport[]
  done: DeskReport[]
  removed: { playerId: string; name: string }[]
}

export interface ReportShelf {
  page(): Promise<DeskPage>
  find(id: number): Promise<DeskReport | null>
  settle(id: number, outcome: ReportOutcomeKind): Promise<void>
  takeName(playerId: string): Promise<void>
}

export interface ReportDesk {
  readonly shelf: ReportShelf
  readonly bans: BanList
  readonly verifyToken: TokenVerifier
  /** Puts a player out of whatever table they are at. */
  readonly remove: (playerId: string) => Promise<void>
  readonly onError?: (error: unknown) => void
}

export function withReportDesk(desk: ReportDesk, next: Listener): Listener {
  return jsonDoor(DESK_PREFIX, (call) => answer(desk, call), next, desk.onError)
}

const refuse = (status: number, error: string): JsonAnswer => ({ status, body: { error } })

async function answer(
  { shelf, bans, verifyToken, remove }: ReportDesk,
  { method, path, authorization, body }: JsonCall,
): Promise<JsonAnswer> {
  const token = /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
  const caller = token === undefined ? null : await verifyToken(token).catch(() => null)
  if (caller === null || !caller.admin) return refuse(404, 'There is nothing here.')

  if (method === 'GET' && path === '/reports') return { status: 200, body: await shelf.page() }

  const back = /^\/players\/([0-9a-f-]{36})\/return$/i.exec(path)?.[1]
  if (method === 'POST' && back !== undefined) {
    await bans.setBanned(back, false)
    return { status: 204 }
  }

  const id = /^\/reports\/(\d{1,15})$/.exec(path)?.[1]
  if (method !== 'POST' || id === undefined) return refuse(404, 'There is nothing here.')
  const outcome = (body as { outcome?: unknown } | null)?.outcome as ReportOutcomeKind
  if (!REPORT_OUTCOMES.includes(outcome)) return refuse(400, 'What was done?')
  const report = await shelf.find(Number(id))
  if (report === null) return refuse(404, 'There is no such report.')
  if (outcome !== 'nothing') {
    const { playerId } = report
    if (playerId === null) return refuse(422, 'That is one of the house’s players.')
    if (playerId === caller.playerId) return refuse(422, 'That is you.')
    // Done before it is written down, so a report never says something that did not happen.
    if (outcome === 'removed') {
      await bans.setBanned(playerId, true)
      await remove(playerId)
    } else await shelf.takeName(playerId)
  }
  await shelf.settle(report.id, outcome)
  return { status: 204 }
}

const FIELDS =
  'id,created_at,reason,note,lines,table_id,reported_player,reported_bot,outcome,' +
  'about:players!player_reports_reported_player_fkey(display_name),' +
  'by:players!player_reports_reporter_fkey(display_name)'
/** The oldest open ones first, because they have waited longest. */
const OPEN_ROWS = 100
const DONE_ROWS = 50

type Row = Record<string, unknown>

function reportFrom(row: Row): DeskReport {
  const nameOf = (one: unknown) => {
    const name = (one as { display_name?: unknown } | null)?.display_name
    return typeof name === 'string' ? name : null
  }
  const bot = typeof row.reported_bot === 'string' ? row.reported_bot : null
  return {
    id: Number(row.id),
    at: String(row.created_at),
    reason: row.reason as ReportReason,
    note: typeof row.note === 'string' ? row.note : null,
    lines: Array.isArray(row.lines) ? (row.lines as DeskReport['lines']) : [],
    tableId: String(row.table_id),
    playerId: typeof row.reported_player === 'string' ? row.reported_player : null,
    name: nameOf(row.about) ?? bot ?? 'A player',
    reporter: nameOf(row.by),
    outcome: (row.outcome as ReportOutcomeKind | null) ?? null,
  }
}

export class SupabaseReportShelf implements ReportShelf {
  private readonly rest: string

  constructor(
    private readonly options: {
      supabaseUrl: string
      serviceRoleKey: string
      bans: BanList
      fetch?: typeof fetch
    },
  ) {
    this.rest = `${options.supabaseUrl.replace(/\/$/, '')}/rest/v1/`
  }

  async page(): Promise<DeskPage> {
    const banned = await this.options.bans.list()
    const [open, done, names] = await Promise.all([
      this.rows('player_reports', {
        select: FIELDS,
        handled_at: 'is.null',
        order: 'created_at.asc',
        limit: String(OPEN_ROWS),
      }),
      this.rows('player_reports', {
        select: FIELDS,
        handled_at: 'not.is.null',
        order: 'handled_at.desc',
        limit: String(DONE_ROWS),
      }),
      banned.length === 0
        ? []
        : this.rows('players', { select: 'id,display_name', id: `in.(${banned.join(',')})` }),
    ])
    const known = new Map(names.map((row) => [String(row.id), String(row.display_name)]))
    // A child at risk is read before anything else.
    const urgent = (report: DeskReport) => (report.reason === 'child' ? 0 : 1)
    return {
      open: open.map(reportFrom).sort((a, b) => urgent(a) - urgent(b)),
      done: done.map(reportFrom),
      removed: banned.map((playerId) => ({ playerId, name: known.get(playerId) ?? 'A player' })),
    }
  }

  async find(id: number): Promise<DeskReport | null> {
    const [row] = await this.rows('player_reports', { select: FIELDS, id: `eq.${id}` })
    return row === undefined ? null : reportFrom(row)
  }

  async settle(id: number, outcome: ReportOutcomeKind): Promise<void> {
    await this.send('player_reports', { id: `eq.${id}` }, 'PATCH', {
      outcome,
      handled_at: new Date().toISOString(),
    })
  }

  async takeName(playerId: string): Promise<void> {
    await this.send('rpc/take_player_name', {}, 'POST', { p_player_id: playerId })
  }

  private async rows(table: string, query: Record<string, string>): Promise<Row[]> {
    const rows = await this.send(table, query, 'GET')
    if (!Array.isArray(rows)) throw new Error(`Supabase returned an invalid ${table} response`)
    return rows as Row[]
  }

  private async send(
    path: string,
    query: Record<string, string>,
    method: string,
    body?: object,
  ): Promise<unknown> {
    const { serviceRoleKey, fetch: request = fetch } = this.options
    const response = await sendBounded(
      request,
      `${this.rest}${path}?${new URLSearchParams(query)}`,
      { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
      {
        ...serviceHeaders(serviceRoleKey),
        ...(body === undefined ? {} : { prefer: 'return=minimal' }),
      },
      5_000,
    )
    return readBody(response)
  }
}
