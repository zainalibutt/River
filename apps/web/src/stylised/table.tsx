'use client'

import { type RefObject, Suspense, useMemo } from 'react'
import { Character, type Clock } from './character'
import type { TableState } from './live'
import { Cards, Chips } from './pieces'
import { banter, beatsFor, DEALER, dealerBeats, dealerLooks, HERO, looksFor, SEATS } from './stage'
import { type Mood, Train } from './train'

const EVERYBODY: readonly number[] = SEATS.map((seat) => seat.index)

function Player({
  place,
  state,
  clock,
}: {
  place: number
  state: TableState
  clock: RefObject<Clock>
}) {
  const seat = SEATS[place]
  const acts = useMemo(() => {
    const all = [...state.past, ...state.hand]
    return [...all, ...banter(all)].sort((a, b) => a.at - b.at)
  }, [state.past, state.hand])
  const beats = useMemo(() => beatsFor(place, acts), [place, acts])
  const looks = useMemo(() => looksFor(place, acts), [place, acts])
  if (seat === undefined) return null
  return (
    <Character
      id={seat.id}
      position={[seat.x, 0, seat.z]}
      facing={seat.facing}
      clock={clock}
      beats={beats}
      looks={looks}
    />
  )
}

function Conductor({ state, clock }: { state: TableState; clock: RefObject<Clock> }) {
  const acts = useMemo(() => [...state.past, ...state.hand], [state.past, state.hand])
  const beats = useMemo(() => dealerBeats(acts), [acts])
  const looks = useMemo(() => dealerLooks(acts), [acts])
  return (
    <Character
      id="albin"
      position={[DEALER.x, 0, DEALER.z]}
      facing={DEALER.facing}
      clock={clock}
      beats={beats}
      looks={looks}
    />
  )
}

/** The whole room with a hand in it, whoever is telling it what happened. */
export function NightTable({
  state,
  clock,
  occupied = EVERYBODY,
  mood,
}: {
  state: TableState
  clock: RefObject<Clock>
  occupied?: readonly number[]
  mood?: RefObject<Mood> | undefined
}) {
  return (
    <>
      <Train clock={clock} mood={mood} />
      {occupied.map((place) =>
        place < HERO ? (
          // Somebody still being fetched leaves an empty chair, not an empty room.
          <Suspense key={place} fallback={null}>
            <Player place={place} state={state} clock={clock} />
          </Suspense>
        ) : null,
      )}
      <Suspense fallback={null}>
        <Conductor state={state} clock={clock} />
      </Suspense>
      <Chips state={state} clock={clock} />
      <Cards state={state} clock={clock} />
    </>
  )
}
