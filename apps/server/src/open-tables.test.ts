import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isBotPlayer } from './bot-service.js'
import type { Ledger, LedgerEntry } from './ledger.js'
import { openTableRoute } from './open-table-route.js'
import { playerHandRows } from './player-hand-store.js'
import { type ClientPeer, RoomHub, type RoomHubOptions } from './transport.js'
import type { ServerMessage } from './wire.js'

class Book implements Ledger {
  readonly entries: LedgerEntry[] = []
  readonly balances = new Map<string, number>()
  async balance(playerId: string) {
    return this.balances.get(playerId) ?? 200_000
  }
  async apply(entry: LedgerEntry) {
    this.entries.push(entry)
    const next = (await this.balance(entry.playerId)) + entry.delta
    this.balances.set(entry.playerId, next)
    return next
  }
}

class Peer implements ClientPeer {
  readonly messages: ServerMessage[] = []
  send(message: string) {
    this.messages.push(JSON.parse(message) as ServerMessage)
  }
  close() {}
  get view() {
    const snapshot = this.messages.findLast((message) => message.kind === 'snapshot')
    if (snapshot?.kind !== 'snapshot') throw new Error('no snapshot')
    return snapshot.view
  }
  get error() {
    const error = this.messages.findLast((message) => message.kind === 'error')
    return error?.kind === 'error' ? error : null
  }
}

let ledger: Book
let hub: RoomHub
let requests = 0

function open(options: Partial<RoomHubOptions> = {}) {
  ledger = new Book()
  hub = new RoomHub({
    ledger,
    botSeats: 'random',
    botRng: () => 0.42,
    verifyToken: async (token) => ({ playerId: `person-${token}`, anonymous: true, admin: false }),
    ...options,
  })
}

async function arrive(who: string) {
  const peer = new Peer()
  const connection = hub.connect(peer)
  const say = (message: object) =>
    connection.receive(JSON.stringify({ requestId: `r${++requests}`, ...message }))
  await say({ kind: 'authenticate', accessToken: who })
  return {
    peer,
    id: `person-${who}`,
    say,
    drop: () => connection.close(),
    enter: (roomId: string, more: object = {}) =>
      say({ kind: 'enter', roomId, name: who, open: true, ...more }),
    command: (command: object) => say({ kind: 'command', command }),
    async sit() {
      const seat = peer.view.seats.find((entry) => entry.playerId === null)
      await say({ kind: 'command', command: { kind: 'sit', seat: seat?.seat, buyIn: 100_000 } })
    },
    get seated() {
      return peer.view.seats.some((entry) => entry.playerId === `person-${who}`)
    },
  }
}

const people = (peer: Peer) =>
  peer.view.seats.filter((seat) => seat.playerId !== null && !isBotPlayer(seat.playerId)).length

beforeEach(() => {
  vi.useFakeTimers()
  open()
})
afterEach(async () => {
  await hub.settleAllTables()
  vi.useRealTimers()
})

describe('open tables', () => {
  it('sends strangers to the same table, with no code between them', async () => {
    const first = hub.openTable()
    expect(hub.openTable().roomId).toBe(first.roomId)
    const ann = await arrive('ann')
    await ann.enter(first.roomId)
    await ann.sit()
    expect(hub.openTable()).toEqual({ roomId: first.roomId, people: 1 })
    const ben = await arrive('ben')
    await ben.enter(hub.openTable().roomId)
    await ben.sit()
    expect(ben.peer.error).toBeNull()
    expect(people(ann.peer)).toBe(2)
    expect(ann.peer.view.open).toBe(true)
  })

  it('sends nobody to a table whose only person has gone, though their seat is kept', async () => {
    const ann = await arrive('ann')
    const { roomId } = hub.openTable()
    await ann.enter(roomId)
    await ann.sit()
    expect(hub.peoplePlaying()).toBe(1)
    await ann.drop()
    expect(hub.peoplePlaying()).toBe(0)
    expect(hub.openTable().roomId).not.toBe(roomId)
  })

  it('sends nobody to a table with somebody they are kept apart from', async () => {
    const ann = await arrive('ann')
    const { roomId } = hub.openTable()
    await ann.enter(roomId)
    await ann.sit()
    expect(hub.openTable(new Set(['person-ann'])).roomId).not.toBe(roomId)
    expect(hub.openTable(new Set(['person-ben'])).roomId).toBe(roomId)
  })

  it('stops a line with a way to reach somebody in it, and only at an open table', async () => {
    const ann = await arrive('ann')
    const ben = await arrive('ben')
    const { roomId } = hub.openTable()
    await ann.enter(roomId)
    await ben.enter(roomId)
    const talk = (peer: Peer) =>
      peer.messages.flatMap((one) =>
        one.kind === 'social' && one.event.kind === 'chat' ? [one.event.text] : [],
      )
    const chat = (text: string) => ({ kind: 'social', command: { kind: 'chat', text } })
    await ann.say(chat('text me on 07700 900123'))
    expect(ann.peer.error?.message).toContain('cannot be sent at an open table')
    await ann.say(chat('nice hand'))
    expect(talk(ben.peer)).toEqual(['nice hand'])
    const cat = await arrive('cat')
    await cat.enter('friends-only', { open: false })
    await cat.say(chat('text me on 07700 900123'))
    expect(talk(cat.peer)).toEqual(['text me on 07700 900123'])
  })

  it('offers a new table once the last one it named is in use and full', async () => {
    const { roomId } = hub.openTable()
    for (let n = 0; n < 9; n += 1) {
      const someone = await arrive(`p${n}`)
      await someone.enter(roomId)
      await someone.sit()
      expect(someone.seated).toBe(true)
    }
    const next = hub.openTable()
    expect(next.roomId).not.toBe(roomId)
    expect(next.people).toBe(0)
    const late = await arrive('late')
    await late.enter(roomId)
    expect(late.peer.error?.message).toBe('That table is full.')
  })

  it('lets anybody seated deal the first hand, and keeps a chair free for the next person', async () => {
    const { roomId } = hub.openTable()
    const [ann, ben] = [await arrive('ann'), await arrive('ben')]
    await ann.enter(roomId)
    await ben.enter(roomId)
    await ann.sit()
    await ben.sit()
    await ben.command({ kind: 'startHand' })
    await vi.advanceTimersByTimeAsync(3_000)
    expect(ben.peer.view.handNumber).toBe(1)
    const taken = ben.peer.view.seats.filter((seat) => seat.playerId !== null).length
    expect(taken).toBeGreaterThan(2)
    expect(taken).toBeLessThan(9)
  })

  it('lists open tables with people at them, and never a private one', async () => {
    const [ann, ben] = [await arrive('ann'), await arrive('ben')]
    await ann.say({ kind: 'enter', roomId: 'just-friends', name: 'ann' })
    await ben.enter('open-one')
    await ben.sit()
    await ben.say({ kind: 'listTables' })
    const listed = ben.peer.messages.findLast((message) => message.kind === 'tables')
    expect(listed).toMatchObject({ tables: [{ roomId: 'open-one', people: 1, status: 'open' }] })
    expect(JSON.stringify(listed)).not.toContain('just-friends')
    expect(ann.peer.view.open).toBeUndefined()
    const answer = await openTableRoute(hub).handle(new Request('http://x/api/tables/open'))
    expect(await answer.json()).toEqual({ roomId: 'open-one', people: 1, playing: 1 })
  })

  it('still wants the code at a private table', async () => {
    const [ann, ben] = [await arrive('ann'), await arrive('ben')]
    await ann.say({ kind: 'enter', roomId: 'just-friends', name: 'ann' })
    await ben.enter('just-friends')
    expect(ben.peer.error?.message).toBe('That code does not match a table.')
  })

  it('lets nobody remove anybody', async () => {
    const [ann, ben] = [await arrive('ann'), await arrive('ben')]
    await ann.enter('open-one')
    await ben.enter('open-one')
    await ann.sit()
    await ben.sit()
    await ann.command({ kind: 'kick', targetPlayerId: ben.id, reason: 'host' })
    expect(ann.peer.error?.message).toMatch(/nobody can be removed/)
    expect(ben.seated).toBe(true)
  })

  it('ignores a size, a strength or a number of bots asked of an open table', async () => {
    const ann = await arrive('ann')
    await ann.enter('open-one', { maxSeats: 6, botSeats: 0, botPreset: 'tough' })
    expect(ann.peer.view.seats).toHaveLength(9)
    expect(ann.peer.messages.findLast((m) => m.kind === 'snapshot')).toMatchObject({
      botPreset: 'random',
    })
  })

  it('gives the chair of somebody who has stopped playing to the next person, and pays them back', async () => {
    const ann = await arrive('ann')
    await ann.enter('open-one')
    await ann.sit()
    await ann.command({ kind: 'startHand' })
    for (let n = 0; n < 200 && ann.seated; n += 1) await vi.advanceTimersByTimeAsync(5_000)
    expect(ann.seated).toBe(false)
    expect(
      ann.peer.messages.some(
        (message) =>
          message.kind === 'snapshot' &&
          message.events.some((event) => event.kind === 'kicked' && event.reason === 'idle'),
      ),
    ).toBe(true)
    await vi.advanceTimersByTimeAsync(1_000)
    const paid = ledger.entries.filter((entry) => entry.reason === 'table_idle_cash_out')
    expect(paid).toHaveLength(1)
    expect(paid[0]?.delta).toBeGreaterThan(0)
  })

  it('has the house get up when people need the chairs', async () => {
    const ann = await arrive('ann')
    await ann.enter('open-one')
    await ann.sit()
    await ann.command({ kind: 'startHand' })
    await vi.advanceTimersByTimeAsync(3_000)
    const crowd = []
    for (let n = 0; n < 6; n += 1) {
      const someone = await arrive(`p${n}`)
      await someone.enter('open-one')
      expect(someone.peer.error).toBeNull()
      crowd.push(someone)
    }
    for (let n = 0; n < 400 && crowd.some((one) => !one.seated); n += 1) {
      await vi.advanceTimersByTimeAsync(300)
      const { view } = crowd[0]?.peer ?? ann.peer
      if (view.currentActor?.playerId === ann.id) {
        await ann.command({ kind: 'act', action: { kind: 'fold' } })
      }
      if (view.phase === 'between') for (const one of crowd) if (!one.seated) await one.sit()
    }
    expect(crowd.map((one) => one.seated)).toEqual(crowd.map(() => true))
  })
})

it('says of a saved hand that it was at an open table', () => {
  const [row] = playerHandRows({
    roomId: 'open-one',
    playedAtMs: 1,
    roomKind: 'open',
    isBot: isBotPlayer,
    nameOf: () => 'x',
    ownHoleOf: () => null,
    shownOf: () => null,
    record: {
      handNumber: 1,
      startedAtMs: 1,
      stake: { smallBlind: 1, bigBlind: 2 },
      seats: [{ seat: 0, playerId: 'person', startingStack: 10 }],
      actions: [],
      board: [],
      potSize: 0,
      results: [],
      commit: 'c',
      revealedSeed: null,
    },
  })
  expect(row?.roomKind).toBe('open')
})
