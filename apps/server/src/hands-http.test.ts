import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Card, HandRecord } from '@river/engine'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HandReview } from './hand-review.js'
import { type HandShelf, withHandCalls } from './hands-http.js'
import type { SavedHand, SharedHand } from './shared-hand.js'

const card = (rank: string, suit: string) => ({ rank, suit }) as Card
const own = [card('A', 's'), card('K', 'd')]
const benShowed = [card('Q', 's'), card('Q', 'd')]
const carMucked = [card('2', 's'), card('3', 'd')]
const record: HandRecord = {
  handNumber: 3,
  startedAtMs: 0,
  stake: { smallBlind: 250, bigBlind: 500 },
  seats: [
    { seat: 0, playerId: 'ann-id', startingStack: 9 },
    { seat: 1, playerId: 'ben-id', startingStack: 9 },
    { seat: 2, playerId: 'car-id', startingStack: 9 },
    { seat: 3, playerId: 'bot:nell', startingStack: 9 },
  ],
  actions: [],
  board: [],
  potSize: 0,
  results: [
    { seat: 0, delta: 5, showed: true },
    { seat: 1, delta: -5, showed: true },
    { seat: 2, delta: 0, showed: false },
  ],
  commit: 'the-commit',
  revealedSeed: 'the-seed',
}
const review: HandReview = { version: 1, decisions: [] }
const id = 'a'.repeat(20)

let server: Server | undefined
afterEach(() => server?.close())

async function open(overrides: Partial<SavedHand> = {}, solve = async () => review as never) {
  const saved: SavedHand = {
    playedAtMs: 1,
    record,
    ownHole: own,
    // A seat that did not show has no business here, and is left out even if it gets in.
    shown: { '1': benShowed, '2': carMucked },
    opponents: ['Ben', 'Car', 'Nyx'],
    review: null,
    ...overrides,
  }
  const links = new Map<string, { owner: string; hand: SharedHand; people: readonly string[] }>()
  const shelf: HandShelf = {
    find: async (player, hand) => (player === 'ann-id' && hand === 'h1' ? saved : null),
    keepReview: vi.fn(async (_player, _hand, answer) => {
      saved.review = answer
    }),
    nameOf: async () => 'Ann',
    share: async (owner, _hand, hand, people) => {
      links.set(id, { owner, hand, people })
      return id
    },
    unshare: async (owner, link) => links.get(link)?.owner === owner && links.delete(link),
    shared: async (link) => links.get(link)?.hand ?? null,
  }
  const reviewer = { review: vi.fn(solve), close: async () => undefined }
  const verifyToken = async (token: string) => {
    if (token === 'bad') throw new Error('bad token')
    return { playerId: `${token}-id`, anonymous: true, admin: false }
  }
  server = createServer(
    withHandCalls({ shelf, reviewer, verifyToken }, (_request, response) => {
      response.end('next')
    }),
  )
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const call = (method: string, path: string, token?: string, body?: object) =>
    fetch(`${base}${path}`, {
      method,
      ...(token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  return { call, reviewer, shelf, links }
}

describe('a player’s own hands', () => {
  it('works a hand out once and keeps the answer', async () => {
    const { call, reviewer } = await open()
    for (let n = 0; n < 2; n += 1) {
      const answer = await call('POST', '/api/hands/review', 'ann', { handId: 'h1' })
      expect(await answer.json()).toEqual(review)
    }
    expect(reviewer.review).toHaveBeenCalledTimes(1)
  })

  it('gives nobody a hand that is not theirs, and nothing without a token', async () => {
    const { call, reviewer } = await open()
    for (const path of ['/api/hands/review', '/api/hands/share']) {
      expect((await call('POST', path, 'ben', { handId: 'h1' })).status).toBe(404)
      expect((await call('POST', path, undefined, { handId: 'h1' })).status).toBe(401)
      expect((await call('POST', path, 'bad', { handId: 'h1' })).status).toBe(401)
      expect((await call('POST', path, 'ann')).status).toBe(400)
    }
    expect(reviewer.review).not.toHaveBeenCalled()
  })

  it('takes one hand at a time from each player', async () => {
    let finish: (value: never) => void = () => undefined
    const { call } = await open({}, () => new Promise((resolve) => (finish = resolve)))
    const first = call('POST', '/api/hands/review', 'ann', { handId: 'h1' })
    await vi.waitFor(async () =>
      expect((await call('POST', '/api/hands/review', 'ann', { handId: 'h1' })).status).toBe(429),
    )
    finish(review as never)
    expect((await first).status).toBe(200)
  })

  it('says when the solver is busy, and when it has no answer', async () => {
    const busy = await open({}, async () => 'busy' as never)
    expect((await busy.call('POST', '/api/hands/review', 'ann', { handId: 'h1' })).status).toBe(503)
    server?.close()
    const none = await open({}, async () => null as never)
    expect((await none.call('POST', '/api/hands/review', 'ann', { handId: 'h1' })).status).toBe(422)
  })

  it('shares the names and the cards that were shown, and no id, seed or mucked card', async () => {
    const { call, links } = await open()
    const made = await call('POST', '/api/hands/share', 'ann', { handId: 'h1' })
    expect(await made.json()).toEqual({ id })
    const seen = await call('GET', `/api/hands/shared/${id}`)
    const text = await seen.text()
    const hand = JSON.parse(text) as SharedHand
    expect(hand.seats.map(({ name, bot, cards }) => [name, bot, cards])).toEqual([
      ['Ann', false, own],
      ['Ben', false, benShowed],
      ['Car', false, null],
      ['Nyx', true, null],
    ])
    for (const secret of ['-id', 'bot:', 'the-seed', 'the-commit'])
      expect(text).not.toContain(secret)
    expect(links.get(id)?.people).toEqual(['ann-id', 'ben-id', 'car-id'])
  })

  it('lets only whoever made a link take it down', async () => {
    const { call } = await open()
    await call('POST', '/api/hands/share', 'ann', { handId: 'h1' })
    expect((await call('DELETE', `/api/hands/share/${id}`, 'ben')).status).toBe(404)
    expect((await call('DELETE', `/api/hands/share/${id}`, 'ann')).status).toBe(204)
    expect((await call('GET', `/api/hands/shared/${id}`)).status).toBe(404)
    expect((await call('GET', '/api/hands/shared/nonsense')).status).toBe(404)
  })

  it('leaves every other address alone', async () => {
    const { call } = await open()
    expect(await (await call('GET', '/play')).text()).toBe('next')
  })
})
