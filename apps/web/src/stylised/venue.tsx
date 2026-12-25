'use client'

import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { Card } from '@river/engine'
import {
  memo,
  type RefObject,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import * as THREE from 'three'
import type { HoleSeat, SeatChips } from '@/components/river-venue-scene'
import type { AnimationCue } from '@/lib/animation'
import type { ChipMoment } from '@/lib/chip-flow'
import { ArrivalShot, firstArrival } from './arriving'
import { HOUSE_IDS } from './cast'
import { type Clock, fetchCast } from './character'
import { boardUp } from './dealing'
import { Dressing } from './dressing'
import { TableFeed } from './feed'
import { Frames } from './frames'
import { heads } from './heads'
import { type HouseId, houseOf, rareIn, spin } from './house'
import { Filming, type View } from './lens'
import { PRINTED } from './light'
import { acting, placeOf, unseen } from './live'
import { calls, FILM, filmed, journey } from './loading'
import { Warming } from './loading-room'
import { CONDUCTOR } from './pieces'
import { FELT } from './rig'
import { Soundtrack } from './soundtrack'
import { arrange, BOARD_PITCH, companyOf, HERO, HERO_AT, SEATS } from './stage'
import { NightTable } from './table'
import type { Mood } from './train'
import { useTrainParts } from './train-outside'

/** How far the dealing has got: the cards face up, and how long until the pot is paid. */
export interface FeltNews {
  board: number
  paysInMs: number | null
  /** Seats that have still to be seen doing what the game says they did. */
  pending: readonly number[]
  /** Whether anything is still on its way: a bet, a card, the chips going in. */
  behind: boolean
  /** Whether the last thing anybody did has only just been done. */
  fresh: boolean
  /** The seat that everybody can see is the one to act. */
  acting: number | null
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
  /** Who the game is waiting for, by seat, and a new word each time that it asks. */
  asked?: string | null | undefined
  /** When the viewer's clock runs out, if they are the only one at the table who is not of the house. */
  until?: number | null | undefined
  chipMoments?: readonly ChipMoment[] | undefined
  board?: readonly Card[] | undefined
  seatChips?: readonly SeatChips[] | undefined
  heroSeat?: number | null | undefined
  sittableSeats?: readonly number[] | undefined
  onSit?: ((seat: number) => void) | undefined
  onFelt?: ((felt: FeltNews) => void) | undefined
  /** Which table this is, which decides who has turned up at it. */
  room?: string | undefined
  /** Who the table says is in each seat, for the two players of the house, who come as themselves. */
  players?: readonly { seat: number; playerId: string | null }[] | undefined
}

const NONE: readonly number[] = []
/** How long the dark takes to close over a film that is being left, in milliseconds. */
const DIP = 220
const code = (card: Card | undefined) => (card === undefined ? null : `${card.rank}${card.suit}`)

const PROJECTED = ['--seat-x', '--seat-y', '--chair-x', '--chair-y', '--stem', 'transform']
/** From the joint of a head to clear of the hair, and of a hat. */
const CLEAR = { hair: 0.27, hat: 0.34 }

/** Keeps the game's own name plates over the people they belong to. */
function Plates({
  seatIds,
  seatRefs,
  heroSeat,
}: Pick<Props, 'seatIds' | 'seatRefs'> & {
  heroSeat: number | null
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
  // After everybody has moved and the camera with them, and before the picture is drawn: what is
  // written over a head is in the same picture as the head.
  useFrame(({ size }) => {
    camera.updateMatrixWorld()
    const pot = seatRefs.current.get('pot')
    if (pot !== undefined) {
      // Under the lowest corner that the five cards have in the picture, so that it is never on them.
      let [low, across, seen] = [1, 0, true]
      for (const [x, z] of BOARD_ENDS) {
        point.set(x, FELT, z).project(camera)
        low = Math.min(low, point.y)
        across += point.x / BOARD_ENDS.length
        seen &&= point.z < 1
      }
      pot.style.visibility = seen && Math.abs(across) < 0.95 ? 'visible' : 'hidden'
      pot.style.setProperty('--seat-x', `${(across + 1) * 50}%`)
      pot.style.setProperty('--seat-y', `calc(${(1 - low) * 50}% + 10px)`)
    }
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
      const head = place === HERO ? undefined : heads.get(place)
      if (head !== undefined) {
        head.updateWorldMatrix(true, false)
        point.setFromMatrixPosition(head.matrixWorld)
        const hat = head.children.some((node) => node.userData.fitted)
        point.y += hat ? CLEAR.hat : CLEAR.hair
      } else if (place === HERO) point.set(at.x - 0.29, FELT, at.z - 0.52)
      else point.set(at.x, 1.46, at.z)
      point.project(camera)
      // It goes out of the picture with whoever it belongs to: held at the edge, it would slide off them.
      element.style.visibility = point.z > 1 || Math.abs(point.x) > 1.3 ? 'hidden' : 'visible'
      const across = point.x
      const [x, y] = [`${(across + 1) * 50}%`, `${(1 - point.y) * 50}%`]
      element.style.setProperty('--seat-x', x)
      element.style.setProperty('--seat-y', y)
      element.style.setProperty('--chair-x', x)
      element.style.setProperty('--chair-y', y)
      element.style.setProperty('--stem', '0')
      // Moved, not laid out again: a place in the page is a whole number of dots, and lettering that
      // went from one to the next would shake over a head that does not.
      if (element.classList.contains('seat-anchor'))
        element.style.transform = `translate3d(${((across + 1) * size.width) / 2}px,${((1 - point.y) * size.height) / 2}px,0)`
    })
  }, 0.5)
  return null
}

/** The four corners of where the five cards lie, dealt or not, and the name of the train under them. */
const BOARD_ENDS = [-1, 1].flatMap((side) =>
  [-0.07, 0.185].map((z) => [side * (2 * BOARD_PITCH + 0.05), 0.02 + z] as const),
)

/** Keeps a room nobody can see going, a few times a second: the hand is played on, and can be heard. */
function Ticking() {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const timer = window.setInterval(() => invalidate(), 80)
    return () => window.clearInterval(timer)
  }, [invalidate])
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
  turn = false,
  asked,
  still,
  view,
  open,
  outside,
  onOpen,
  onFail,
}: Props & {
  /** Whether all there is to be seen of the train on the way in has come, or is not wanted. */
  outside: boolean
  still: boolean
  view: RefObject<View>
  /** Whether it is being drawn yet. */
  open: boolean
  onOpen: () => void
  onFail: (why: Error) => void
}) {
  const clock = useRef<Clock>({ now: 0 })
  // The hand goes on while the room is being built, so that nobody walks in on the past.
  useEffect(() => {
    if (open) return
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      clock.current.now += (now - last) / 1000
      last = now
    }, 50)
    return () => window.clearInterval(timer)
  }, [open])
  const [feed] = useState(() => new TableFeed())
  const [state, setState] = useState(feed.live.state)
  useEffect(() => {
    // For whoever is measuring what is filmed at a real table.
    if (process.env.NODE_ENV !== 'production')
      Object.assign(window, { riverTable: { live: feed.live, clock: clock.current } })
  }, [feed])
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
      turn,
      asked,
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
    turn,
    asked,
  ])

  // What the felt has got to, for whatever is drawn over it: it must not give away an ending the
  // dealer has still to turn over.
  const said = useRef('')
  useFrame(() => {
    const { now } = clock.current
    const up = boardUp(state.hand, now)
    const pays = state.hand.find((act) => act.kind === 'win')?.at ?? null
    const { places: late, behind, fresh } = unseen(state.hand, now)
    const turning = acting(state.hand, now)?.seat ?? null
    const saying = `${up} ${pays} ${late.join()} ${behind} ${fresh} ${turning}`
    if (said.current === saying) return
    said.current = saying
    onFelt?.({
      board: up,
      paysInMs: pays === null ? null : Math.max(0, pays - now) * 1000,
      pending: occupiedSeats.filter((seat) => late.includes(placeOf(seat, heroSeat, seats) ?? -1)),
      behind,
      fresh,
      acting:
        occupiedSeats.find((seat) => placeOf(seat, heroSeat, seats) === (turning ?? -1)) ?? null,
    })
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
  const film = useMemo(() => [...(state.last ?? []), ...state.hand], [state.last, state.hand])

  const [here, setHere] = useState<ReadonlySet<number>>(() => new Set())
  const onSeated = useCallback((place: number) => setHere((was) => new Set(was).add(place)), [])
  const expected = useMemo(
    () => [CONDUCTOR, ...places.filter((place) => place === HERO || SEATS[place] !== undefined)],
    [places],
  )
  const arrived = expected.filter((place) => here.has(place)).length
  useEffect(() => journey.tell('people', arrived, expected.length), [arrived, expected])
  // Once it has opened it stays open: whoever sits down later is waited for in an empty chair.
  const all = useRef(false)
  all.current ||= arrived >= expected.length
  return (
    <>
      <NightTable
        state={state}
        clock={clock}
        occupied={places}
        watched={open}
        still={still}
        mood={mood}
        onSeated={open ? undefined : onSeated}
      />
      {open ? null : <Warming seated={all.current && outside} onWarm={onOpen} onFail={onFail} />}
      <Filming hand={film} clock={clock} still={still} mood={mood} view={view} />
      <Soundtrack hand={state.hand} clock={clock} mood={mood} />
      <Plates seatIds={seatIds} seatRefs={seatRefs} heroSeat={heroSeat} />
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

/** Points drawn to each of the screen's, across, while the way in is filmed. */
const FINE = 1.4

/**
 * The Night Train, given exactly what the game gives its other rooms. Kept from being drawn again
 * with the controls, which count somebody's clock down ten times a second.
 */
export const NightTrainVenue = memo(function NightTrainVenue(props: Props) {
  const [still, setStill] = useState(false)
  const [turned, setTurned] = useState(false)
  // Somebody at the glass cannot see the table: it goes on, but is drawn no larger than it need be.
  const [away, setAway] = useState(false)
  /** Whether everything has been built, and there are pictures to be had. */
  const [open, setOpen] = useState(false)
  /** Whether the way in is still to be filmed, or is being. */
  const [owed, setOwed] = useState(firstArrival)
  const train = useTrainParts(owed)
  // Without a train to come in by, they are simply there.
  useEffect(() => {
    if (train === false) setOwed(false)
  }, [train])
  // The film is drawn finer than the screen it is shown on, wherever the machine can manage it.
  const [grand, setGrand] = useState(true)
  const heavy = useCallback(() => setGrand(false), [])
  const turn = props.turn ?? false
  const until = props.until ?? null
  // Asked once a turn: what is let finish is not cut short a moment later.
  const called = useMemo(() => calls(turn, until, Date.now(), journey.left(FILM)), [turn, until])
  const wanted = useRef(called)
  wanted.current = called
  const onOpen = useCallback(() => {
    setOpen(true)
    journey.enter('ready')
    // The table comes before the view. The film keeps for the next time the room is opened.
    if (!filmed(true, wanted.current)) setOwed(false)
  }, [])
  const film = useCallback(() => journey.enter('film'), [])
  const arrived = useCallback(() => {
    journey.enter('home')
    setOwed(false)
  }, [])
  /** Out of the film and into the chair, by way of the dark rather than across half the valley. */
  const leave = useCallback(() => {
    if (journey.progress.phase === 'film') journey.enter('dip')
  }, [])
  useEffect(() => {
    journey.tell('code', 1, 1)
    journey.skip = leave
    const stop = journey.subscribe(() => {
      if (journey.progress.phase === 'dip') window.setTimeout(() => setOwed(false), DIP)
    })
    return () => {
      stop()
      journey.skip = () => {}
    }
  }, [leave])
  useEffect(() => {
    if (called) leave()
  }, [called, leave])
  // The first picture from the chair has been drawn by the time the dark begins to lift.
  useEffect(() => {
    if (!open || owed || journey.progress.phase === 'home') return
    let frames = 0
    let timer = requestAnimationFrame(function look() {
      if (++frames > 3) journey.enter('in')
      else timer = requestAnimationFrame(look)
    })
    return () => cancelAnimationFrame(timer)
  }, [open, owed])
  // Thrown from here it reaches whoever put the room up, and they have another table to show.
  const [broken, setBroken] = useState<Error | null>(null)
  if (broken !== null) throw broken
  const view = useRef<View>({ turned: false, home: () => {}, changed: setTurned })
  // The carriage is set for this many at the table, and built again if that changes.
  const others = Math.max(1, props.seatIds.length - 1)
  const room = props.room ?? ''
  const hero = props.heroSeat ?? null
  // Whoever has left is who they were until somebody else sits down: they have still to walk out.
  const known = useRef<{ room: string; seats: Map<number, HouseId | null> }>({
    room,
    seats: new Map(),
  })
  if (known.current.room !== room) known.current = { room, seats: new Map() }
  for (const { seat, playerId } of props.players ?? [])
    if (playerId !== null) known.current.seats.set(seat, houseOf(playerId))
  const house = [...known.current.seats]
    .flatMap(([seat, id]) => (id === null ? [] : [`${seat}:${id}`]))
    .join()
  spin(rareIn(room))
  const who = useMemo(() => {
    const [company, seats] = [companyOf(room), others + 1]
    const own = new Map(house.split(',').map((said) => said.split(':') as [string, HouseId]))
    // The people are the seats', and the chairs count from the viewer's own.
    return Array.from({ length: others }, (_, place) => {
      const seat = hero === null ? place : (hero + 1 + place) % seats
      return own.get(String(seat)) ?? company[seat] ?? 'sato'
    })
  }, [room, hero, others, house])
  arrange(others, who)
  // The players of the house may sit down at any moment, and are not fetched while everybody waits.
  useEffect(() => fetchCast([...who, ...HOUSE_IDS]), [who])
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
        // Said by name: the usual soft kind is changed for this one at the first picture, and every
        // surface in the room is then built a second time.
        shadows="percentage"
        frameloop={!open ? 'never' : away ? 'demand' : 'always'}
        dpr={away ? 0.1 : owed && grand ? [FINE, 1.5] : [1, 1.5]}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          ...PRINTED,
        }}
        onCreated={(state) => {
          if (process.env.NODE_ENV !== 'production')
            Object.assign(window, { riverScene: state, riverLoading: journey })
        }}
      >
        <Suspense fallback={null}>
          {away ? <Ticking /> : null}
          <Room
            // The furniture is set by how many there are and which chair is the viewer's. Who sits in the
            // others is not: they come in, and the room does not start again for them.
            key={`${others}/${hero}`}
            {...props}
            still={still}
            view={view}
            open={open}
            outside={!owed || train !== null}
            onOpen={onOpen}
            onFail={setBroken}
          />
          {owed && train ? (
            <ArrivalShot
              open={open}
              train={train}
              onStart={film}
              onHeavy={heavy}
              onDone={arrived}
            />
          ) : null}
        </Suspense>
      </Canvas>
      {process.env.NODE_ENV === 'production' ? null : <Frames />}
      {open && !owed ? (
        <Dressing turned={turned} onHome={() => view.current.home()} onAway={setAway} />
      ) : null}
    </>
  )
})
