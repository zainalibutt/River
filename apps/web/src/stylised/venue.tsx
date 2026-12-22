'use client'

import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { Card } from '@river/engine'
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { HoleSeat, SeatChips } from '@/components/river-venue-scene'
import type { AnimationCue } from '@/lib/animation'
import type { ChipMoment } from '@/lib/chip-flow'
import { ArrivalShot, Arriving, firstArrival } from './arriving'
import { type Clock, fetchCast } from './character'
import { boardUp } from './dealing'
import { Dressing } from './dressing'
import { TableFeed } from './feed'
import { Filming, type View } from './lens'
import { PRINTED } from './light'
import { placeOf } from './live'
import { RISE } from './motion'
import { FELT } from './rig'
import { Soundtrack } from './soundtrack'
import { arrange, companyOf, HERO, HERO_AT, risenAt, SEATS } from './stage'
import { NightTable } from './table'
import type { Mood } from './train'

/** How far the dealing has got: the cards face up, and how long until the pot is paid. */
export interface FeltNews {
  board: number
  paysInMs: number | null
}

interface Props {
  seatIds: string[]
  seatRefs: RefObject<Map<string, HTMLElement>>
  cues?: readonly AnimationCue[] | undefined
  occupiedSeats?: readonly number[] | undefined
  holeSeats?: readonly HoleSeat[] | undefined
  handNumber?: number | undefined
  /** Seats holding their cards up to look at them, the viewer's own among them. */
  heldPeeks?: readonly number[] | undefined
  /** The viewer's own two, which only the viewer's client is ever sent. */
  own?: readonly Card[] | undefined
  /** Whether the table is waiting for the viewer. */
  turn?: boolean | undefined
  chipMoments?: readonly ChipMoment[] | undefined
  board?: readonly Card[] | undefined
  seatChips?: readonly SeatChips[] | undefined
  heroSeat?: number | null | undefined
  sittableSeats?: readonly number[] | undefined
  onSit?: ((seat: number) => void) | undefined
  onFelt?: ((felt: FeltNews) => void) | undefined
  /** Which table this is, which decides who has turned up at it. */
  room?: string | undefined
}

const NONE: readonly number[] = []
const code = (card: Card | undefined) => (card === undefined ? null : `${card.rank}${card.suit}`)

/** How far from the middle of the picture a name plate may stand, the edge being 1. */
const EDGE = 0.92
const PROJECTED = ['--seat-x', '--seat-y', '--chair-x', '--chair-y', '--stem']

/** Keeps the game's own name plates over the people they belong to. */
function Plates({
  seatIds,
  seatRefs,
  heroSeat,
  clock,
  up,
}: Pick<Props, 'seatIds' | 'seatRefs'> & {
  heroSeat: number | null
  clock: RefObject<Clock>
  up: (place: number, t: number) => number
}) {
  const camera = useThree((s) => s.camera)
  const point = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => {
    const refs = seatRefs.current
    return () => {
      for (const element of refs.values()) {
        element.style.removeProperty('visibility')
        for (const name of PROJECTED) element.style.removeProperty(name)
      }
    }
  }, [seatRefs])
  useFrame(() => {
    seatIds.forEach((id, seat) => {
      const element = seatRefs.current.get(id)
      if (element === undefined) return
      const place = placeOf(seat, heroSeat, seatIds.length)
      const at = place === HERO ? HERO_AT : SEATS[place ?? -1]
      if (place === null || at === undefined) {
        element.style.visibility = 'hidden'
        return
      }
      // The viewer's own plate lies on the felt, by their cards and clear of their sleeve.
      point
        .set(
          place === HERO ? at.x - 0.29 : at.x,
          // It goes up with somebody who stands.
          place === HERO ? FELT : 1.46 + up(place, clock.current.now) * RISE,
          place === HERO ? at.z - 0.52 : at.z,
        )
        .project(camera)
      // The end players sit half out of the picture, so their plates wait just inside its edge.
      // Somebody the camera has turned right away from has no plate at all.
      element.style.visibility = point.z > 1 || Math.abs(point.x) > 1.3 ? 'hidden' : 'visible'
      const across = Math.max(-EDGE, Math.min(EDGE, point.x))
      const [x, y] = [`${(across + 1) * 50}%`, `${(1 - point.y) * 50}%`]
      element.style.setProperty('--seat-x', x)
      element.style.setProperty('--seat-y', y)
      element.style.setProperty('--chair-x', x)
      element.style.setProperty('--chair-y', y)
      element.style.setProperty('--stem', '0')
    })
  })
  return null
}

function Room({
  seatIds,
  seatRefs,
  cues = [],
  occupiedSeats = [],
  holeSeats = [],
  handNumber = 0,
  heldPeeks = NONE,
  own,
  chipMoments = [],
  board = [],
  seatChips = [],
  heroSeat = null,
  sittableSeats = [],
  onSit,
  onFelt,
  still,
  view,
}: Props & { still: boolean; view: RefObject<View> }) {
  const clock = useRef<Clock>({ now: 0 })
  const [feed] = useState(() => new TableFeed())
  const [state, setState] = useState(feed.live.state)
  const seats = seatIds.length

  const looking = heroSeat !== null && heldPeeks.includes(heroSeat)
  const [first, second] = own ?? []
  const [left, right] = [code(first), code(second)]
  useEffect(() => {
    const changed = feed.tell(clock.current.now, {
      seats,
      heroSeat,
      handNumber,
      stacks: seatChips,
      holeSeats,
      moments: chipMoments,
      cues,
      board,
      own: left === null || right === null ? null : [left, right],
      looking,
    })
    if (changed) setState(feed.live.state)
  }, [
    feed,
    seats,
    heroSeat,
    handNumber,
    seatChips,
    holeSeats,
    chipMoments,
    cues,
    board,
    left,
    right,
    looking,
  ])

  // What the felt has got to, for whatever is drawn over it: it must not give away an ending the
  // dealer has still to turn over.
  const said = useRef('')
  useFrame(() => {
    const { now } = clock.current
    const up = boardUp(state.hand, now)
    const pays = state.hand.find((act) => act.kind === 'win')?.at ?? null
    const saying = `${up} ${pays}`
    if (said.current === saying) return
    said.current = saying
    onFelt?.({ board: up, paysInMs: pays === null ? null : Math.max(0, pays - now) * 1000 })
  })

  const mood = useRef<Mood>({ dim: 0 })
  useFrame((_, dt) => {
    // A tab that has been away comes back to the present, not to a burst of old motion.
    clock.current.now += Math.min(dt, 1)
  }, -2)

  const places = useMemo(
    () => occupiedSeats.flatMap((seat) => placeOf(seat, heroSeat, seats) ?? []),
    [occupiedSeats, heroSeat, seats],
  )
  const up = useMemo(() => risenAt([...state.past, ...state.hand]), [state.past, state.hand])
  return (
    <>
      <NightTable state={state} clock={clock} occupied={places} mood={mood} />
      <Filming hand={state.hand} clock={clock} still={still} mood={mood} view={view} />
      <Soundtrack hand={state.hand} clock={clock} mood={mood} />
      <Plates seatIds={seatIds} seatRefs={seatRefs} heroSeat={heroSeat} clock={clock} up={up} />
      {sittableSeats.map((seat) => {
        const at = SEATS[placeOf(seat, heroSeat, seats) ?? -1]
        if (at === undefined || onSit === undefined) return null
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: a mesh, not an element; the HUD has the button
          <mesh key={seat} position={[at.x, 0.7, at.z]} onClick={() => onSit(seat)}>
            <cylinderGeometry args={[0.32, 0.32, 0.7, 12]} />
            <meshBasicMaterial color="#e0b25c" transparent opacity={0.12} depthWrite={false} />
          </mesh>
        )
      })}
    </>
  )
}

/** The Night Train, given exactly what the game gives its other rooms. */
export function NightTrainVenue(props: Props) {
  const [still, setStill] = useState(false)
  const [turned, setTurned] = useState(false)
  // Somebody at the glass cannot see the table: it goes on, but is drawn no larger than it need be.
  const [away, setAway] = useState(false)
  const [way, setWay] = useState<'none' | 'loading' | 'in'>(() =>
    firstArrival() ? 'loading' : 'none',
  )
  const arrived = useCallback(() => setWay('none'), [])
  // Nobody misses a hand for a view: once they have cards, they are in their chair.
  const dealt = (props.own?.length ?? 0) > 0
  useEffect(() => {
    if (dealt) arrived()
  }, [dealt, arrived])
  const view = useRef<View>({ turned: false, home: () => {}, changed: setTurned })
  // The carriage is set for this many at the table, and built again if that changes.
  const others = Math.max(1, props.seatIds.length - 1)
  const room = props.room ?? ''
  const hero = props.heroSeat ?? null
  const who = useMemo(() => {
    const [company, seats] = [companyOf(room), others + 1]
    // The people are the seats', and the chairs count from the viewer's own.
    return Array.from(
      { length: others },
      (_, place) => company[hero === null ? place : (hero + 1 + place) % seats] ?? 'sato',
    )
  }, [room, hero, others])
  arrange(others, who)
  useEffect(() => fetchCast(who), [who])
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => setStill(query.matches)
    read()
    query.addEventListener('change', read)
    return () => query.removeEventListener('change', read)
  }, [])
  return (
    <>
      <Canvas
        className="river-venue over-shoulder"
        // The stage around it is scaled to the window; its own layout size is the one to fill.
        resize={{ offsetSize: true }}
        shadows
        dpr={away ? 0.1 : [1, 1.5]}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          ...PRINTED,
        }}
        onCreated={(state) => {
          if (process.env.NODE_ENV !== 'production') Object.assign(window, { riverScene: state })
        }}
      >
        <Suspense fallback={null}>
          <Room key={who.join()} {...props} still={still} view={view} />
          {way === 'none' ? null : <ArrivalShot onStart={() => setWay('in')} onDone={arrived} />}
        </Suspense>
      </Canvas>
      {way === 'none' ? (
        <Dressing
          turned={turned}
          onHome={() => view.current.home()}
          called={props.turn ?? false}
          onAway={setAway}
        />
      ) : (
        <Arriving started={way === 'in'} onDone={arrived} />
      )}
    </>
  )
}
