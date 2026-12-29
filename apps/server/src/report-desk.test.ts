import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryBanList } from './admin.js'
import { type DeskReport, type ReportShelf, withReportDesk } from './report-desk.js'

const BOB = '78047f44-a536-4861-9d8f-784d77bda917'
const OWNER = '323c30d2-9e36-4c4d-96c8-a315322b113d'
const report = (id: number, playerId: string | null): DeskReport => ({
  id,
  at: '2026-12-30T09:00:00Z',
  reason: 'abuse',
  note: null,
  lines: [],
  tableId: 'open-1',
  playerId,
  name: 'Bob',
  reporter: 'Ann',
  outcome: null,
})

let server: Server | undefined
afterEach(() => server?.close())

async function desk() {
  const all = [report(1, BOB), report(2, null), report(3, OWNER)]
  const shelf = {
    page: vi.fn(async () => ({ open: all, done: [], removed: [] })),
    find: vi.fn(async (id: number) => all.find((one) => one.id === id) ?? null),
    settle: vi.fn(async () => {}),
    takeName: vi.fn(async () => {}),
  } satisfies ReportShelf
  const bans = new MemoryBanList()
  const remove = vi.fn(async () => {})
  const door = withReportDesk(
    {
      shelf,
      bans,
      remove,
      verifyToken: async (token) => {
        if (token !== 'owner' && token !== 'player') throw new Error('invalid token')
        return { playerId: OWNER, anonymous: false, admin: token === 'owner' }
      },
    },
    (_, response) => response.end('next'),
  )
  server = createServer(door)
  await new Promise<void>((ready) => server?.listen(0, '127.0.0.1', ready))
  const { port } = server.address() as AddressInfo
  const call = (method: string, path: string, who: string | null = 'owner', body?: object) =>
    fetch(`http://127.0.0.1:${port}/api/desk/${path}`, {
      method,
      headers: who === null ? {} : { authorization: `Bearer ${who}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  return { call, shelf, bans, remove }
}

describe('the report desk', () => {
  it('is not there for anybody but a developer, whatever they ask for', async () => {
    const { call, shelf, bans } = await desk()
    for (const who of [null, 'forged', 'player']) {
      expect((await call('GET', 'reports', who)).status).toBe(404)
      expect((await call('POST', 'reports/1', who, { outcome: 'removed' })).status).toBe(404)
      expect((await call('POST', `players/${BOB}/return`, who)).status).toBe(404)
    }
    expect(shelf.page).not.toHaveBeenCalled()
    expect(shelf.find).not.toHaveBeenCalled()
    expect(await bans.list()).toEqual([])
  })

  it('removes a player for good and from their table at once, and lets them back', async () => {
    const { call, shelf, bans, remove } = await desk()
    expect((await call('POST', 'reports/1', 'owner', { outcome: 'removed' })).status).toBe(204)
    expect(await bans.isBanned(BOB)).toBe(true)
    expect(remove).toHaveBeenCalledWith(BOB)
    expect(shelf.settle).toHaveBeenCalledWith(1, 'removed')
    expect((await call('POST', `players/${BOB}/return`)).status).toBe(204)
    expect(await bans.isBanned(BOB)).toBe(false)
  })

  it('takes only a name, or does nothing, when that is what is asked', async () => {
    const { call, shelf, bans } = await desk()
    await call('POST', 'reports/1', 'owner', { outcome: 'nothing' })
    expect(shelf.takeName).not.toHaveBeenCalled()
    await call('POST', 'reports/1', 'owner', { outcome: 'name' })
    expect(shelf.takeName).toHaveBeenCalledWith(BOB)
    expect(await bans.list()).toEqual([])
  })

  it('never says something was done that was not', async () => {
    const { call, shelf } = await desk()
    expect((await call('POST', 'reports/2', 'owner', { outcome: 'removed' })).status).toBe(422)
    expect((await call('POST', 'reports/3', 'owner', { outcome: 'removed' })).status).toBe(422)
    expect((await call('POST', 'reports/9', 'owner', { outcome: 'nothing' })).status).toBe(404)
    expect((await call('POST', 'reports/1', 'owner', { outcome: 'shot' })).status).toBe(400)
    shelf.takeName.mockRejectedValueOnce(new Error('down'))
    expect((await call('POST', 'reports/1', 'owner', { outcome: 'name' })).status).toBe(500)
    expect(shelf.settle).not.toHaveBeenCalled()
  })
})
