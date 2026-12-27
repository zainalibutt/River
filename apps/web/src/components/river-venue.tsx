'use client'

import type { Card } from '@river/engine'
import dynamic from 'next/dynamic'
import type { RefObject } from 'react'
import type { AnimationCue } from '@/lib/animation'
import type { ChipMoment } from '@/lib/chip-flow'
import type { Shown } from '@/lib/seat-marks'
import { TRAIN_ROOM } from '@/lib/three-d'
import type { VenueId } from '@/lib/venue'
import type { HoleSeat, SeatChips } from './river-venue-scene'

const RiverScene = dynamic(
  () => import('./river-venue-scene').then((module) => module.RiverScene),
  {
    ssr: false,
  },
)

/**
 * The stylised room in place of the venues, wherever lib/three-d offers it. The check on
 * production stays beside the import, so that a build without the room does not carry its code.
 */
const NightTrain =
  (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_RIVER_3D_PUBLIC === 'on') &&
  TRAIN_ROOM
    ? dynamic(() => import('@/stylised/venue').then((module) => module.NightTrainVenue), {
        ssr: false,
      })
    : null

type RiverVenueProps = {
  seatIds: string[]
  seatRefs: RefObject<Map<string, HTMLElement>>
  venueId: VenueId
  cues?: readonly AnimationCue[] | undefined
  /** Seat indexes with somebody in them; the rest render as empty chairs. */
  occupiedSeats?: readonly number[] | undefined
  /** Each dealt-in seat's two cards: held, folded to the muck, or face up at a showdown. */
  holeSeats?: readonly HoleSeat[] | undefined
  /** The deal those cards belong to. */
  handNumber?: number | undefined
  /** Seats holding their cards up. */
  heldPeeks?: readonly number[] | undefined
  /** Chips on the move, one running entry per message. */
  chipMoments?: readonly ChipMoment[] | undefined
  /** The community cards dealt so far. */
  board?: readonly Card[] | undefined
  /** What each occupied seat has in front of it, for the chip stacks. */
  seatChips?: readonly SeatChips[] | undefined
  heroSeat?: number | null | undefined
  /** How many hands have finished; a player standing for an all-in sits down on a change. */
  handSerial?: number | undefined
  reviewSeat?: number | null | undefined
  /** The room, which is half of what decides who at this table is Gold - see lib/cast. */
  room?: string | undefined
  /** Who is in each seat. The stylised room only, for the two players of the house. */
  players?: readonly { seat: number; playerId: string | null }[] | undefined
  /** Empty seats the local player may take; hovering one lights its chair. */
  sittableSeats?: readonly number[] | undefined
  onSit?: ((seat: number) => void) | undefined
  /** Whether the table is waiting for the viewer. The stylised room only. */
  turn?: boolean | undefined
  /** Who the game is waiting for, by seat, and a new word each time that it asks. */
  asked?: string | null | undefined
  /** When their clock runs out, if only the house would be kept waiting. */
  until?: number | null | undefined
  /** The viewer's own two cards. Only the stylised room draws them, and only to the viewer. */
  own?: readonly Card[] | undefined
  /** How far the felt has got, so the HUD tells nobody the ending first. The stylised room only. */
  onFelt?: ((felt: { board: number; paysInMs: number | null } & Shown) => void) | undefined
}

export function RiverVenue({
  seatIds,
  seatRefs,
  venueId,
  cues,
  occupiedSeats,
  holeSeats,
  handNumber,
  heldPeeks,
  chipMoments,
  board,
  seatChips,
  heroSeat,
  handSerial,
  reviewSeat,
  room,
  players,
  sittableSeats,
  onSit,
  own,
  turn,
  asked,
  onFelt,
}: RiverVenueProps) {
  if (NightTrain !== null)
    return (
      <NightTrain
        seatIds={seatIds}
        seatRefs={seatRefs}
        cues={cues}
        occupiedSeats={occupiedSeats}
        holeSeats={holeSeats}
        handNumber={handNumber}
        heldPeeks={heldPeeks}
        own={own}
        turn={turn}
        asked={asked}
        room={room}
        players={players}
        onFelt={onFelt}
        chipMoments={chipMoments}
        board={board}
        seatChips={seatChips}
        heroSeat={heroSeat}
        sittableSeats={sittableSeats}
        onSit={onSit}
      />
    )
  return (
    <RiverScene
      seatIds={seatIds}
      seatRefs={seatRefs}
      venueId={venueId}
      cues={cues}
      occupiedSeats={occupiedSeats}
      holeSeats={holeSeats}
      handNumber={handNumber}
      heldPeeks={heldPeeks}
      chipMoments={chipMoments}
      board={board}
      seatChips={seatChips}
      heroSeat={heroSeat}
      handSerial={handSerial}
      reviewSeat={reviewSeat}
      room={room}
      sittableSeats={sittableSeats}
      onSit={onSit}
    />
  )
}
