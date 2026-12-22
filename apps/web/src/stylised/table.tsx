'use client'

import { type RefObject, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { STYLISED_CAST } from './cast'
import { Character, type Clock, type Grip, type Lit } from './character'
import { dealerBeats } from './dealing'
import { deciding } from './director'
import type { TableState } from './live'
import { breathedOut } from './motion'
import { Cards, Chips, CONDUCTOR, type Hands, pushAt } from './pieces'
import { dealerSees, ghostLooks, salute } from './secret'
import { Secret } from './secret-train'
import { HeldSmoke } from './smoke'
import {
  banter,
  beatsFor,
  DEALER,
  dealerLooks,
  HERO,
  HERO_AT,
  looksFor,
  risenAt,
  SEATS,
  standsFor,
} from './stage'
import { type Mood, Train } from './train'
import { onWear, PLAIN, wardrobe } from './wardrobe'

function Player({
  place,
  state,
  clock,
  hands,
  secret,
}: {
  place: number
  secret: number | null
  state: TableState
  clock: RefObject<Clock>
  hands: Hands
}) {
  const worn = useSyncExternalStore(onWear, wardrobe, () => PLAIN)
  const seat =
    place === HERO
      ? { id: worn.build, x: HERO_AT.x, z: HERO_AT.z, facing: HERO_AT.facing, drink: null }
      : SEATS[place]
  const hand = useMemo<Grip>(
    () => ({ at: new THREE.Vector3(), under: 0, pinch: new THREE.Vector3() }),
    [],
  )
  // Registered on mount, not while rendering: a remount must put the hand back after taking it out.
  useEffect(() => {
    hands.set(place, hand)
    return () => void hands.delete(place)
  }, [hands, place, hand])
  const acts = useMemo(() => {
    const all = [...state.past, ...state.hand]
    return [...all, ...banter(all)].sort((a, b) => a.at - b.at)
  }, [state.past, state.hand])
  const beats = useMemo(() => beatsFor(place, acts), [place, acts])
  const looks = useMemo(() => {
    const theirs = looksFor(place, acts)
    return secret === null ? theirs : ghostLooks(place, acts, theirs, secret)
  }, [place, acts, secret])
  const stands = useMemo(() => standsFor(place, acts), [place, acts])
  const push = useMemo(() => (t: number) => pushAt(state.hand, place, t), [state.hand, place])
  const manner = STYLISED_CAST[seat?.id ?? 'sato'].manner
  const smokes = place !== HERO && seat !== undefined && STYLISED_CAST[seat.id].drink === 'cigar'
  const lit = useMemo<Lit>(() => ({ at: new THREE.Vector3(), mouth: new THREE.Vector3() }), [])
  if (seat === undefined) return null
  const burning = smokes && seat.drink !== null
  return (
    <>
      <Character
        id={seat.id}
        position={[seat.x, 0, seat.z]}
        facing={seat.facing}
        clock={clock}
        beats={beats}
        looks={looks}
        stands={stands}
        hand={hand}
        push={push}
        drinkAt={seat.drink}
        worn={place === HERO ? worn : undefined}
        lit={burning ? lit : undefined}
      />
      {burning ? (
        <HeldSmoke
          lit={lit}
          clock={clock}
          facing={seat.facing + 0.5}
          since={(t) => breathedOut(manner, beats, stands, t)}
        />
      ) : null}
    </>
  )
}

function Conductor({
  state,
  clock,
  hands,
  secret,
}: {
  secret: number | null
  state: TableState
  clock: RefObject<Clock>
  hands: Hands
}) {
  const hand = useMemo<Grip>(
    () => ({
      at: new THREE.Vector3(),
      under: 0,
      pinch: new THREE.Vector3(),
      left: new THREE.Vector3(),
      holds: 0,
    }),
    [],
  )
  useEffect(() => {
    hands.set(CONDUCTOR, hand)
    return () => void hands.delete(CONDUCTOR)
  }, [hands, hand])
  const acts = useMemo(() => [...state.past, ...state.hand], [state.past, state.hand])
  const beats = useMemo(() => {
    const work = dealerBeats(acts)
    return secret === null ? work : salute(work, secret)
  }, [acts, secret])
  const looks = useMemo(() => {
    const work = dealerLooks(acts)
    return secret === null ? work : dealerSees(work, secret)
  }, [acts, secret])
  return (
    <Character
      id="albin"
      position={[DEALER.x, 0, DEALER.z]}
      facing={DEALER.facing}
      clock={clock}
      beats={beats}
      looks={looks}
      hand={hand}
    />
  )
}

/** The whole room with a hand in it, whoever is telling it what happened. */
export function NightTable({
  state,
  clock,
  occupied = [...SEATS.map((seat) => seat.index), HERO],
  mood,
  secret: called = null,
}: {
  state: TableState
  clock: RefObject<Clock>
  occupied?: readonly number[]
  mood?: RefObject<Mood> | undefined
  /** When the other train comes, for a bench that wants to see it at a known time. */
  secret?: number | null
}) {
  const [secret, setSecret] = useState(called)
  const hands = useMemo<Hands>(() => new Map(), [])
  const calm = useMemo(() => deciding([...state.past, ...state.hand]), [state.past, state.hand])
  /** How far each chair has been pushed back by somebody getting out of it. */
  const back = useMemo(() => risenAt([...state.past, ...state.hand]), [state.past, state.hand])
  return (
    <>
      <Train clock={clock} mood={mood} back={back} />
      <Secret clock={clock} mood={mood} start={secret} calm={calm} onCall={setSecret} />
      {occupied.map((place) =>
        place <= HERO ? (
          // Somebody still being fetched leaves an empty chair, not an empty room.
          <Suspense key={place} fallback={null}>
            <Player place={place} state={state} clock={clock} hands={hands} secret={secret} />
          </Suspense>
        ) : null,
      )}
      <Suspense fallback={null}>
        <Conductor state={state} clock={clock} hands={hands} secret={secret} />
      </Suspense>
      <Chips state={state} clock={clock} hands={hands} />
      <Cards state={state} clock={clock} hands={hands} />
    </>
  )
}
