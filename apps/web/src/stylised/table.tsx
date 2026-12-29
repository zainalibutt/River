'use client'

import { useFrame } from '@react-three/fiber'
import {
  memo,
  type RefObject,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import * as THREE from 'three'
import { Ashes } from './ashes'
import { STYLISED_CAST } from './cast'
import { Cat } from './cat-shown'
import { Character, type Clock, type Grip } from './character'
import { type Coming, chairAt, type Door, doorAt, seatedAt, type Walk, walkOf } from './coming'
import { useCompany, useManners } from './coming-table'
import { dealerBeats } from './dealing'
import { deciding } from './director'
import { TableManners } from './emote-fan'
import { useTouches } from './keepsake-play'
import { keepsake, onKeep } from './keepsakes'
import { Keepsake } from './keepsakes-shown'
import type { TableState } from './live'
import { SeenIn } from './looks-seen'
import { Cards, Chips, CONDUCTOR, type Hands, pushAt } from './pieces'
import { CIGAR_AT, RailCigar, useSmoke } from './rail-cigar'
import { dealerSees, ghostLooks, salute } from './secret'
import { Secret } from './secret-train'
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
  tempo,
} from './stage'
import { Memory } from './told'
import { type Mood, Train } from './train'
import { deadMans, omenAt } from './tunnel'
import { Tunnel } from './tunnel-shown'
import { warmthOf } from './turn-light'
import { onWear, PLAIN, wardrobe } from './wardrobe'

function Player({
  place,
  state,
  clock,
  hands,
  secret,
  walks,
  fades,
  leaving,
}: {
  place: number
  /** Everybody's comings and goings. */
  walks: readonly Walk[]
  fades: boolean
  leaving: boolean
  secret: number | null
  state: TableState
  clock: RefObject<Clock>
  hands: Hands
}) {
  const worn = useSyncExternalStore(onWear, wardrobe, () => PLAIN)
  const own = useSyncExternalStore(onKeep, keepsake, () => null)
  const theirs = useContext(SeenIn).get(place)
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
  // Nothing on the felt waits for the hand of somebody who is not in their chair.
  useFrame(() => {
    const there = seatedAt(walks, place, clock.current.now)
    if (there !== hands.has(place)) {
      if (there) hands.set(place, hand)
      else hands.delete(place)
    }
  }, -1)
  const all = useMemo(() => {
    const all = [...state.past, ...state.hand]
    return [...all, ...banter(all)].sort((a, b) => a.at - b.at)
  }, [state.past, state.hand])
  const [memory] = useState(() => new Memory())
  const { acts, stands: up, greets, sees, cut } = useManners(place, walks, all)
  const touches = useTouches(
    place === HERO ? own : null,
    place,
    clock,
    acts,
    () => !leaving && seatedAt(walks, place, clock.current.now),
  )
  const { beats, stands } = useMemo(() => {
    const news = {
      beats: cut([...beatsFor(place, acts), ...greets].sort((a, b) => a.at - b.at)),
      stands: [...up, ...standsFor(place, acts)],
    }
    return memory.take(news, clock.current.now)
  }, [place, acts, greets, cut, up, clock, memory])
  const smoke = useSmoke(place, clock, acts, touches.ready, place === HERO && own === null)
  const looks = useMemo(() => {
    const theirs = sees(looksFor(place, acts))
    return secret === null ? theirs : ghostLooks(place, acts, theirs, secret)
  }, [place, acts, secret, sees])
  const push = useMemo(() => (t: number) => pushAt(acts, place, t), [acts, place])
  // Somebody who came as themselves keeps the time of the chair, which everything they do is timed by.
  const manner = useMemo(() => ({ ...STYLISED_CAST.avery.manner, seed: 10 + place, tempo: tempo(place) }), [place]) // biome-ignore format: one thing
  if (seat === undefined) return null
  const about = {
    position: [seat.x, 0, seat.z] as const,
    facing: seat.facing,
    clock,
    beats,
    looks,
    stands,
    hand,
    push,
    walks,
    seat: place,
    fades,
    leaving,
  }
  if (place !== HERO) {
    // Somebody new may have to be fetched, and nobody else at the table waits for them.
    const usual = (
      <Suspense fallback={null}>
        <Character id={seat.id} {...about} drinkAt={seat.drink} />
      </Suspense>
    )
    if (theirs === undefined) return usual
    // Until they can be drawn as themselves, whoever usually has the chair keeps it.
    return (
      <Suspense fallback={usual}>
        <Character
          key={theirs.build}
          id={theirs.build}
          {...about}
          drinkAt={null}
          worn={theirs}
          manner={manner}
        />
      </Suspense>
    )
  }
  const body = (
    <Character
      id={seat.id}
      {...about}
      beats={smoke.with(beats)}
      worn={worn}
      onPose={touches.onPose}
      cigar={own === null}
      drinkAt={own === null ? CIGAR_AT() : null}
    />
  )
  // The one player a mirror on the rail can show.
  return (
    <>
      <group key={seat.id} name="owner" ref={touches.owner}>
        {body}
      </group>
      {own === null ? (
        <RailCigar clock={clock} acts={acts} smoke={smoke} />
      ) : (
        <Keepsake key={own} id={own} seat={HERO} clock={clock} acts={acts} control={touches} />
      )}
    </>
  )
}

/** How long after it is called the other train is alongside. */
const SEEN_AFTER = 5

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

/** Put beside somebody who has to be fetched: says so once they are in their chair. */
function Seated({
  place,
  onSeated,
}: {
  place: number
  onSeated: (place: number) => (() => void) | undefined
}) {
  useEffect(() => onSeated(place), [place, onSeated])
  return null
}

/** The whole room with a hand in it, whoever is telling it what happened. */
export const NightTable = memo(function NightTable({
  state: told,
  clock,
  occupied = [...SEATS.map((seat) => seat.index), HERO],
  mood,
  secret: called = null,
  onSeated,
  watched = false,
  still = false,
  comings,
  tunnel = null,
}: {
  /** When there is a tunnel besides the ones on the line, for a bench. */
  tunnel?: number | null
  /** Whether anybody who takes a seat from now on is seen to come in, and still, whether they only appear. */
  watched?: boolean
  still?: boolean
  /** The same known beforehand, for a bench. */
  comings?: readonly Coming[] | undefined
  state: TableState
  clock: RefObject<Clock>
  /** Told of each place as whoever sits there arrives, the conductor's among them. */
  onSeated?: ((place: number) => void) | undefined
  occupied?: readonly number[]
  mood?: RefObject<Mood> | undefined
  /** When the other train comes, for a bench that wants to see it at a known time. */
  secret?: number | null
}) {
  const [secret, setSecret] = useState(called)
  const hands = useMemo<Hands>(() => new Map(), [])
  const { walks, present, fading, state, onBody } = useCompany(
    occupied,
    told,
    clock,
    watched && !still,
    comings,
    watched && still,
  )
  const say = useCallback((place: number) => void onSeated?.(place), [onSeated])
  // Only what the whole table has been shown brings it on, and only once it has been.
  const [omen, setOmen] = useState<number | null>(null)
  useEffect(() => {
    const shown = state.hand.find(
      (act) => act.kind === 'reveal' && deadMans(state.faces.shown[act.seat] ?? []),
    )
    // After the pot has gone, when the viewer is back in their own chair to see it.
    const won = state.hand.find((act) => act.kind === 'win')
    const at = shown === undefined || won === undefined ? null : omenAt(won.at)
    if (at !== null && at > clock.current.now) setOmen(at)
  }, [state.hand, state.faces, clock])
  const calm = useMemo(() => deciding([...state.past, ...state.hand]), [state.past, state.hand])
  const acts = useMemo(() => [...state.past, ...state.hand], [state.past, state.hand])
  /** How far each chair has been pushed back by somebody getting out of it. */
  const back = useMemo(
    () =>
      risenAt(
        [...state.past, ...state.hand].filter(
          (act) => !('seat' in act) || seatedAt(walks, act.seat, act.at),
        ),
      ),
    [state.past, state.hand, walks],
  )
  const drawn = useMemo(
    () => (place: number, t: number) => {
      const walk = walkOf(walks, place, t)
      return walk === undefined ? null : chairAt(walk, t)
    },
    [walks],
  )
  const warmth = useMemo(() => warmthOf(state.hand, present), [state.hand, present])
  const doors = useMemo(() => (door: Door, t: number) => doorAt(walks, door, t), [walks])
  return (
    <>
      <group name="carriage">
        <Train
          clock={clock}
          mood={mood}
          back={back}
          drawn={drawn}
          doors={doors}
          secret={secret}
          warmth={warmth}
        />
      </group>
      {present.includes(HERO) ? null : <Ashes clock={clock} />}
      <Cat acts={acts} now={clock} passing={secret === null ? null : secret + SEEN_AFTER} />
      <Tunnel clock={clock} mood={mood} calm={calm} called={tunnel ?? omen} quiet={secret} />
      <Secret clock={clock} mood={mood} start={secret} calm={calm} onCall={setSecret} />
      <TableManners clock={clock} acts={acts} places={present}>
        {present.map((place) =>
          place <= HERO ? (
            // Somebody still being fetched leaves an empty chair, not an empty room.
            <Suspense key={place} fallback={null}>
              <Player
                place={place}
                state={state}
                clock={clock}
                hands={hands}
                secret={secret}
                walks={walks}
                fades={still && watched}
                leaving={fading.includes(place)}
              />
              <Seated place={place} onSeated={onBody} />
              {onSeated ? <Seated place={place} onSeated={say} /> : null}
            </Suspense>
          ) : null,
        )}
      </TableManners>
      <Suspense fallback={null}>
        <Conductor state={state} clock={clock} hands={hands} secret={secret} />
        {onSeated ? <Seated place={CONDUCTOR} onSeated={say} /> : null}
      </Suspense>
      <Chips state={state} clock={clock} hands={hands} />
      <Cards state={state} clock={clock} hands={hands} />
    </>
  )
})
