import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { AuthenticatedPlayer } from './auth.js'
import { SupabasePlayerReports } from './player-report-store.js'
import {
  LINES_KEPT,
  NOTE_LONGEST,
  type PlayerReport,
  REPORT_REASONS,
  REPORTS_AN_HOUR,
  ReportAllowance,
  SPEAKERS_KEPT,
  storable,
  TableTalk,
} from './player-reports.js'
import { defaultRoomConfig, Room } from './room.js'
import { RoomHub } from './transport.js'
import { parseClientMessage, type ServerMessage } from './wire.js'

const ALICE = '323c30d2-9e36-4c4d-96c8-a315322b113d'
const BOB = '78047f44-a536-4861-9d8f-784d77bda917'
const STRANGER = 'c1f9a4de-1f0b-4d4a-8a2c-2b6f0e5a7d31'

describe('what a table remembers being said', () => {
  it('is each player’s last few lines, and no more of them than that', () => {
    const talk = new TableTalk()
    for (let n = 0; n < LINES_KEPT + 5; n += 1) talk.heard(ALICE, `line ${n}`, n)
    talk.heard(BOB, 'one', 1)
    expect(talk.lines(ALICE)).toHaveLength(LINES_KEPT)
    expect(talk.lines(ALICE).at(-1)?.text).toBe(`line ${LINES_KEPT + 4}`)
    expect(talk.lines(BOB)).toEqual([{ text: 'one', atMs: 1 }])
    expect(talk.lines(STRANGER)).toEqual([])
  })

  it('forgets whoever has been quiet the longest once many have passed through', () => {
    const talk = new TableTalk()
    talk.heard(ALICE, 'first', 0)
    talk.heard(BOB, 'second', 0)
    for (let n = 0; n < SPEAKERS_KEPT - 2; n += 1) talk.heard(`guest-${n}`, 'hi', n)
    talk.heard(ALICE, 'still here', 1)
    talk.heard('one-more', 'hi', 2)
    expect(talk.has(ALICE)).toBe(true)
    expect(talk.has(BOB)).toBe(false)
  })

  it('holds nothing the database would refuse, so nobody can put themselves out of reach', () => {
    expect(storable('a\u0000b')).toBe('a b')
    expect(storable('half \ud83d here')).toBe('half \ufffd here')
    expect(storable('whole \u{1F0A1}')).toBe('whole \u{1F0A1}')
  })
})

it('lets each player make a few reports an hour', () => {
  const allowance = new ReportAllowance()
  for (let n = 0; n < REPORTS_AN_HOUR; n += 1) expect(allowance.take(ALICE, n)).toBe(true)
  expect(allowance.take(ALICE, 10)).toBe(false)
  expect(allowance.take(BOB, 10)).toBe(true)
  expect(allowance.take(ALICE, 60 * 60 * 1000 + 10)).toBe(true)
})

describe('a report as it arrives', () => {
  const sent = (extra: object) =>
    parseClientMessage(
      JSON.stringify({
        kind: 'report',
        requestId: 'one',
        targetPlayerId: BOB,
        reason: 'abuse',
        ...extra,
      }),
    )

  it('has a known reason, and a note only if there is something in it', () => {
    expect(sent({ note: ' rude ' })).toMatchObject({ reason: 'abuse', note: 'rude' })
    expect(sent({ note: '  ' })).toMatchObject({ note: null })
    expect(sent({})).toMatchObject({ note: null })
    expect(sent({ reason: 'dislike' })).toBeNull()
    expect(sent({ note: 'x'.repeat(NOTE_LONGEST + 1) })).toBeNull()
    expect(sent({ targetPlayerId: '' })).toBeNull()
  })

  it('brings nothing it says the other player said', () => {
    expect(sent({ lines: ['made up'] })).not.toHaveProperty('lines')
  })
})

describe('reporting somebody at a table', () => {
  function table(add?: (report: PlayerReport) => Promise<void>) {
    const players: Record<string, AuthenticatedPlayer> = {
      alice: { playerId: ALICE, anonymous: true, admin: false },
      bob: { playerId: BOB, anonymous: false, admin: false },
    }
    const onError = vi.fn()
    const hub = new RoomHub({
      ledger: { balance: async () => 0, apply: async () => 0 },
      verifyToken: async (token) => {
        const player = players[token]
        if (player === undefined) throw new Error('invalid token')
        return player
      },
      onError,
      createRoom: (id) => new Room(id, defaultRoomConfig({ seed: id, inviteCode: 'RIVER2' })),
      ...(add === undefined ? {} : { reports: { add } }),
    })
    const arrive = async (token: string) => {
      const heard: ServerMessage[] = []
      const { receive } = hub.connect({
        send: (message) => heard.push(JSON.parse(message) as ServerMessage),
        close: () => {},
      })
      const say = (message: object) => receive(JSON.stringify(message))
      await say({ kind: 'authenticate', accessToken: token })
      await say({
        kind: 'enter',
        requestId: 'enter',
        roomId: 'river-one',
        name: token,
        inviteCode: 'RIVER2',
      })
      return {
        heard,
        chat: (text: string) =>
          say({ kind: 'social', requestId: 'chat', command: { kind: 'chat', text } }),
        report: async (targetPlayerId: string, extra: object = {}) => {
          await say({ kind: 'report', requestId: 'r', targetPlayerId, reason: 'abuse', ...extra })
          const answer = heard.findLast((message) => message.kind === 'report')
          return answer?.kind === 'report' ? answer.outcome : null
        },
      }
    }
    return { arrive, onError }
  }

  it('records it with the lines this server heard, and tells nobody else', async () => {
    const add = vi.fn(async (_: PlayerReport) => {})
    const { arrive } = table(add)
    const alice = await arrive('alice')
    const bob = await arrive('bob')
    await bob.chat('something foul')
    const before = bob.heard.length
    expect(await alice.report(BOB, { note: 'see this', lines: ['made up'] })).toEqual({
      kind: 'recorded',
    })
    expect(add).toHaveBeenCalledWith({
      reporterId: ALICE,
      reportedId: BOB,
      tableId: 'river-one',
      reason: 'abuse',
      note: 'see this',
      lines: [{ text: 'something foul', atMs: expect.any(Number) }],
    })
    expect(bob.heard).toHaveLength(before)
  })

  it('refuses a report of yourself, or of somebody this table has never had', async () => {
    const add = vi.fn(async () => {})
    const alice = await table(add).arrive('alice')
    await alice.chat('hello')
    expect(await alice.report(ALICE)).toEqual({ kind: 'refused', reason: 'self' })
    expect(await alice.report(STRANGER)).toEqual({ kind: 'refused', reason: 'not-here' })
    expect(add).not.toHaveBeenCalled()
  })

  it('refuses more than a few in an hour', async () => {
    const add = vi.fn(async () => {})
    const { arrive } = table(add)
    const alice = await arrive('alice')
    await (await arrive('bob')).chat('hi')
    for (let n = 0; n < REPORTS_AN_HOUR; n += 1) await alice.report(BOB)
    expect(await alice.report(BOB)).toEqual({ kind: 'refused', reason: 'too-many' })
    expect(add).toHaveBeenCalledTimes(REPORTS_AN_HOUR)
  })

  it('says so when it could not be recorded, and the table plays on', async () => {
    const { arrive, onError } = table(async () => {
      throw new Error('relation does not exist')
    })
    const alice = await arrive('alice')
    const bob = await arrive('bob')
    await bob.chat('hi')
    expect(await alice.report(BOB)).toEqual({ kind: 'refused', reason: 'unavailable' })
    expect(onError).toHaveBeenCalled()
    await bob.chat('still here')
    expect(alice.heard.at(-1)).toMatchObject({ kind: 'social', event: { text: 'still here' } })
  })
})

describe('the reports table', () => {
  const report: PlayerReport = {
    reporterId: ALICE,
    reportedId: BOB,
    tableId: 'river-one',
    reason: 'spam',
    note: null,
    lines: [{ text: 'buy now', atMs: 0 }],
  }

  it('is written with the service key, a house player by name and not as an account', async () => {
    const request = vi.fn(async (..._: Parameters<typeof fetch>) => new Response(null))
    const store = new SupabasePlayerReports({
      supabaseUrl: 'http://db.test/',
      serviceRoleKey: 'key',
      fetch: request,
    })
    await store.add(report)
    await store.add({ ...report, reportedId: 'bot:nyx' })
    const [person, house] = request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))
    expect(request.mock.calls[0]?.[0]).toBe('http://db.test/rest/v1/player_reports')
    expect(person).toMatchObject({
      reporter: ALICE,
      reported_player: BOB,
      reported_bot: null,
      lines: [{ text: 'buy now', at: '1970-01-01T00:00:00.000Z' }],
    })
    expect(house).toMatchObject({ reported_player: null, reported_bot: 'bot:nyx' })
  })

  it('counts anything but a written row as a failure', async () => {
    const store = new SupabasePlayerReports({
      supabaseUrl: 'http://db.test',
      serviceRoleKey: 'key',
      fetch: async () => new Response('{"message":"no such table"}', { status: 404 }),
    })
    await expect(store.add(report)).rejects.toThrow('no such table')
  })

  const migration = (name: string) =>
    readFileSync(new URL(`../../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')
      .replace(/--[^\n]*/g, '')
      .replace(/\s+/g, ' ')
  const sql = migration('20261229150000_player_reports')

  it('can be read with the service key and no other', () => {
    expect(sql).toContain('alter table public.player_reports enable row level security')
    expect(sql).toContain(
      'revoke all on table public.player_reports from public, anon, authenticated, service_role',
    )
    expect(sql.match(/grant [^;]+;/g)).toEqual([
      'grant select, insert, delete on table public.player_reports to service_role;',
      'grant execute on function public.erase_player(uuid) to service_role;',
    ])
    expect(sql).not.toContain('create policy')
  })

  it('takes every reason the server does, and as much', () => {
    const desk = migration('20261230090000_report_desk')
    expect(desk).toContain(
      `reason in (${REPORT_REASONS.map((reason) => `'${reason}'`).join(', ')})`,
    )
    expect(sql).toContain(`between 1 and ${NOTE_LONGEST}`)
    expect(sql).toContain(`jsonb_array_length(lines) <= ${LINES_KEPT}`)
  })

  it('is cleared by erasure, which still does everything it did', () => {
    const steps = (text: string) => {
      const from = text.indexOf('function public.erase_player(')
      return text.slice(from, text.indexOf('$$;', from)).split(';')
    }
    const before = steps(migration('20261110130000_player_erasure'))
    const after = steps(sql)
    expect(after.filter((step) => !before.includes(step))).toEqual([
      ' delete from public.player_reports where reported_player = p_player_id',
      ' update public.player_reports set reporter = null, note = null where reporter = p_player_id',
    ])
    expect(before.filter((step) => !after.includes(step))).toEqual([])
  })
})
