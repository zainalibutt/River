import { describe, expect, it, vi } from 'vitest'
import { type HouseBoardBot, houseBoardRoute, SupabaseHouseBoards } from './house-board.js'

const midas: HouseBoardBot = {
  bot: 'midas',
  people: 3,
  hands: 900,
  net: 41.5,
  rows: [{ name: 'Ann', hands: 300, net: 12 }],
}
const ask = new Request('http://river.local/api/house-board')

describe('the board against the house', () => {
  it('reads once for everybody who looks in the same half minute', async () => {
    let at = 0
    const read = vi.fn(async () => [midas])
    const route = houseBoardRoute({ read }, () => at)
    const [first] = await Promise.all([route.handle(ask), route.handle(ask), route.handle(ask)])
    expect(await first?.json()).toEqual({ leastHands: 25, bots: [midas] })
    expect(read).toHaveBeenCalledTimes(1)
    at = 30_000
    await route.handle(ask)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('gives the last board it had when a new one cannot be read', async () => {
    let at = 0
    const read = vi.fn(async () => [midas])
    const route = houseBoardRoute({ read }, () => at)
    await route.handle(ask)
    at = 60_000
    read.mockRejectedValueOnce(new Error('down'))
    expect((await route.handle(ask)).status).toBe(200)
  })

  it('says so when there has never been one', async () => {
    const route = houseBoardRoute({ read: () => Promise.reject(new Error('down')) })
    expect((await route.handle(ask)).status).toBe(503)
  })

  it('passes on a name, the hands and the result, and nothing else a row may hold', async () => {
    const boards = new SupabaseHouseBoards({
      supabaseUrl: 'http://db.local/',
      serviceRoleKey: 'key',
      fetch: async () =>
        Response.json([
          { ...midas, rows: [{ name: 'Ann', hands: 300, net: 12, player_id: 'secret' }] },
        ]),
    })
    expect(await boards.read()).toEqual([midas])
  })
})
