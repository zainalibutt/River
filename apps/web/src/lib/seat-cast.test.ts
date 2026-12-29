import { describe, expect, it } from 'vitest'
import { CAST_IDS } from '@/stylised/cast'
import { companyOf, emptyCast, type Seated, seatCast } from './seat-cast'

const REGULARS =
  'albie bernadette clem doyle edna frank gordo hyacinth irving jules kazimir lilah mickey'
const at = (ids: readonly (string | null)[]): Seated[] =>
  ids.map((playerId, seat) => ({ seat, playerId }))

describe('who sits in which chair', () => {
  it('gives every regular a face of their own, the same in every room', () => {
    const ids = REGULARS.split(' ').map((name) => `bot:${name}`)
    const faces = (room: string) => {
      const { seats } = seatCast(emptyCast(room), at(ids), ids.length)
      return ids.map((_, seat) => seats.get(seat)?.id)
    }
    expect(new Set(faces('one')).size).toBe(ids.length)
    expect(faces('one')).toEqual(faces('two'))
  })

  it('never puts one person in two chairs, whoever comes and goes', () => {
    const pool = [...REGULARS.split(' ').map((name) => `bot:${name}`), 'bot:nell', 'bot:midas']
    for (let i = 0; i < 12; i += 1) pool.push(`guest-${i}`)
    for (let room = 0; room < 40; room += 1) {
      const cast = emptyCast(`room-${room}`)
      const seats: (string | null)[] = Array(9).fill(null)
      for (let step = 0; step < 60; step += 1) {
        const seat = (step * 7 + room) % 9
        const next = pool[(step * 11 + room * 5) % pool.length] ?? null
        seats[seat] = step % 5 === 4 || seats.includes(next) ? null : next
        const before = seats.map((id, chair) => (id === null ? null : cast.seats.get(chair)))
        seatCast(cast, at(seats), 9)
        const here = seats.flatMap((id, chair) => (id === null ? [] : [cast.seats.get(chair)?.id]))
        expect(new Set(here).size).toBe(here.length)
        // And nobody who stayed where they were has changed.
        for (const [chair, was] of before.entries())
          if (was && was.playerId === seats[chair]) expect(cast.seats.get(chair)).toBe(was)
      }
    }
  })

  it('seats a stranger as the room has it, unless a regular is already them', () => {
    const company = companyOf('a room')
    const { seats } = seatCast(emptyCast('a room'), at([null, 'guest']), 6)
    expect(seats.get(1)?.id).toBe(company[1])
    expect([...company].sort()).toEqual([...CAST_IDS].sort())
  })
})
