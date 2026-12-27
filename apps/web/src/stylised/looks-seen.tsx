'use client'

import { createContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { RiverSocket } from '@/lib/socket'
import { placeOf } from './live'
import { HERO } from './stage'
import { onWear, PLAIN, readLook, type Wardrobe, wardrobe } from './wardrobe'

type Seen = ReadonlyMap<number, Wardrobe>
const Nobody: Seen = new Map()
/** What everybody else at the table has on, by the place they sit in. */
export const SeenIn = createContext<Seen>(Nobody)

/** Those of them who have a place in the picture, the viewer aside, who can see to their own. */
export function inPlaces(
  looks: ReadonlyMap<string, Wardrobe>,
  seatIds: readonly string[],
  heroSeat: number | null,
): Seen {
  const seen = new Map<number, Wardrobe>()
  seatIds.forEach((id, seat) => {
    const look = looks.get(id)
    const place = placeOf(seat, heroSeat, seatIds.length)
    if (look !== undefined && place !== null && place !== HERO) seen.set(place, look)
  })
  return seen
}

/**
 * Tells the table what the viewer has on, and hears what the others have.
 *
 * It is said on arriving, on every change, and once more to a server that has been lost and found. The
 * answer to it is what everybody already there is wearing.
 */
export function useSeen(
  socket: RiverSocket | null,
  room: string,
  seatIds: readonly string[],
  heroSeat: number | null,
): Seen {
  const worn = useSyncExternalStore(onWear, wardrobe, () => PLAIN)
  const [looks, setLooks] = useState<ReadonlyMap<string, Wardrobe>>(() => new Map())
  // biome-ignore lint/correctness/useExhaustiveDependencies: another table is other people
  useEffect(() => setLooks(new Map()), [socket, room])
  useEffect(
    () =>
      socket?.subscribe((message) => {
        if (message.kind !== 'social' || message.roomId !== room) return
        const { event } = message
        if (event.kind !== 'look') return
        setLooks((had) => new Map(had).set(event.playerId, readLook(event.look)))
      }),
    [socket, room],
  )
  useEffect(() => {
    if (socket === null) return
    let said = false
    const say = () => {
      if (said) return
      try {
        socket.social({ kind: 'look', look: worn })
        said = true
      } catch {
        // Not connected at the moment. The first word from the table will be the time.
      }
    }
    // A coat tried on and off again is not news.
    const timer = window.setTimeout(say, 400)
    const heard = socket.subscribe((message) => {
      if (message.kind === 'snapshot' && message.roomId === room) say()
    })
    const lost = socket.subscribeState((state) => {
      if (state === 'closed') said = false
    })
    return () => {
      window.clearTimeout(timer)
      heard()
      lost()
    }
  }, [socket, room, worn])
  return useMemo(() => inPlaces(looks, seatIds, heroSeat), [looks, seatIds, heroSeat])
}
