import { useFrame } from '@react-three/fiber'
import { type RefObject, useCallback, useMemo, useState } from 'react'
import type { Clock } from './character'
import {
  actsAfter,
  besides,
  type Coming,
  DROPS,
  RISES,
  seatedAt,
  shownHand,
  theirs,
  type Walk,
  walkOf,
  walksOf,
  wayOf,
} from './coming'
import { FADED } from './coming-fade'
import type { TableState } from './live'
import { type Beat, GESTURES, type Keys, type Look, type Pose, type Stand } from './motion'
import { type Act, angleTo, HERO, SEATS, tempo } from './stage'

/** Longer than anybody takes to get to their chair or out of the room, in seconds. */
const OVER = 40
/** When somebody comes whose body is still being fetched: not yet. They set off once there is one to see. */
const LATER = 1e6

export interface Company {
  walks: readonly Walk[]
  /** Everybody with a body in the room: whoever has a seat, and whoever is still on their way out. */
  present: readonly number[]
  /** Those of them who have given up their seat and only fade from it. */
  fading: readonly number[]
  /** The table with nobody's hands on it who is not there. */
  state: TableState
  /** To be told of each body as there is one to draw; what comes back is to be called when it goes. */
  onBody: (place: number) => () => void
}

/**
 * Who is at the table, from who has a seat. Whoever had one before `watched` was sitting there already; from
 * then on a seat taken is somebody coming in, and a seat given up is somebody going. `given` is for a bench
 * that knows it all beforehand, and with `fades` nobody walks: they are there, or not, softly.
 */
export function useCompany(
  seats: readonly number[],
  state: TableState,
  clock: RefObject<Clock>,
  watched: boolean,
  given?: readonly Coming[],
  fades = false,
): Company {
  // The same people told again are the same people.
  const key = seats.join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is what is in it
  const occupied = useMemo(() => seats, [key])
  const [seen, setSeen] = useState(occupied)
  const [told, setTold] = useState<readonly Coming[]>([])
  const [faded, setFaded] = useState<readonly { place: number; until: number }[]>([])
  const [bodies] = useState(() => new Set<number>())
  const onBody = useCallback(
    (place: number) => {
      bodies.add(place)
      const { now } = clock.current
      setTold((was) =>
        was.some((one) => one.place === place && one.at === LATER)
          ? was.map((one) => (one.place === place && one.at === LATER ? { ...one, at: now } : one))
          : was,
      )
      return () => void bodies.delete(place)
    },
    [bodies, clock],
  )
  if (seen !== occupied) {
    // Put right while drawing, so that nobody is in their chair for one picture before they come in.
    setSeen(occupied)
    const at = clock.current.now
    const came = occupied.filter((place) => place !== HERO && !seen.includes(place))
    const went = seen.filter((place) => place !== HERO && !occupied.includes(place))
    setFaded([
      ...faded.filter(({ place }) => !occupied.includes(place)),
      ...(fades ? went.map((place) => ({ place, until: at + FADED })) : []),
    ])
    if (watched && came.length + went.length > 0)
      setTold([
        ...told.filter((one) => one.at > at - OVER * 2),
        ...went.map((place) => ({ place, at: leavesAt(state.hand, at), kind: 'out' as const })),
        ...came.map((place) => ({
          place,
          at: bodies.has(place) ? at : LATER,
          kind: 'in' as const,
        })),
      ])
  }
  const comings = given ?? told
  const walks = useMemo(() => walksOf(comings, state.hand), [comings, state.hand])
  const shown = useMemo(() => {
    const hand = shownHand(state.hand, walks)
    return hand === state.hand ? state : { ...state, hand }
  }, [state, walks])

  // Somebody who has gone is taken away once they are through the door.
  const leaving = useMemo(
    () => walks.filter(({ way, place }) => way.kind === 'out' && !occupied.includes(place)),
    [walks, occupied],
  )
  const [gone, setGone] = useState<ReadonlySet<Walk>>(() => new Set())
  const going = useMemo(
    () => leaving.filter((walk) => !gone.has(walk)).map(({ place }) => place),
    [leaving, gone],
  )
  // A body takes a few milliseconds to make, and they are all still behind the door: one to a picture.
  const [made, setMade] = useState<ReadonlySet<number>>(() => new Set(occupied))
  useFrame(() => {
    const { now } = clock.current
    if (faded.some(({ until }) => until <= now)) setFaded(faded.filter(({ until }) => until > now))
    const wanted = (place: number) => occupied.includes(place) || going.includes(place)
    const left = leaving.filter((walk) => walk.done <= now && !gone.has(walk))
    if (left.length > 0) setGone(new Set(left))
    // Whoever has furthest to go first, so that nobody already at their chair is in their way.
    const next = occupied
      .filter((place) => !made.has(place))
      .sort((a, b) => metresTo(b) - metresTo(a))[0]
    if (next !== undefined || [...made].some((place) => !wanted(place)))
      setMade(new Set([...made, next ?? -1].filter((place) => place === next || wanted(place))))
  })
  const fading = useMemo(() => faded.map(({ place }) => place), [faded])
  const present = useMemo(
    () => [
      ...occupied.filter((place) => !watched || place === HERO || made.has(place)),
      ...going,
      ...fading,
    ],
    [occupied, watched, made, going, fading],
  )
  return { walks, present, fading, state: shown, onBody }
}

/** Nobody walks out on a pot that has still to be won: they see it pushed first, and take a moment. */
export function leavesAt(hand: readonly Act[], now: number): number {
  const won = hand.findLast((act) => act.kind === 'win')
  return won === undefined ? now : Math.max(now, won.at + 1.4)
}

/** When somebody is on their feet, from their own comings and goings. */
export function standsOf(own: readonly Walk[]): readonly Stand[] {
  return own.map(({ way, sets, done }) => {
    if (way.kind === 'in') return { up: always, down: done }
    // Gone for good, unless they come back to the same chair and sit down in it.
    const back = own.find((walk) => walk.way.kind === 'in' && walk.done > done)
    return { up: sets - RISES, down: back?.done ?? Number.POSITIVE_INFINITY }
  })
}

const metresTo = (place: number) => (SEATS[place] === undefined ? 99 : wayOf(place, 'in').metres)

/** A gesture given up part of the way through: from wherever it had got to, back to nothing. */
export function cutShort(keys: Keys, at: number): Keys {
  const next = keys.findIndex(([time]) => time > at)
  const [before, after] = [keys[next - 1], keys[next]]
  if (before === undefined || after === undefined) return keys
  const [was, is] = [before[1], after[1]]
  if ((was.peel ?? 0) > 0 && (is.peel ?? 0) > 0) {
    // With the corner up they let it down first, and at once.
    const u = (at - before[0]) / (after[0] - before[0])
    const now: Partial<Pose> = {}
    for (const channel of Object.keys({ ...was, ...is }) as (keyof Pose)[]) {
      const [a, b] = [was[channel] ?? 0, is[channel] ?? 0]
      now[channel] = a + (b - a) * u * u * (3 - 2 * u)
    }
    const down = keys[next + 1]?.[1] ?? {}
    return [...keys.slice(0, next), [at, now], [at + DROPS, down], [at + DROPS + 0.55, {}]]
  }
  // The one under way is finished, a little quicker than it would have been, so that nothing jumps.
  return [...keys.slice(0, next + 1), [after[0] + 0.55, {}]]
}

const always = -1e6
/** What one player does on account of people coming and going: themselves, or whoever is beside them. */
export function useManners(
  place: number,
  walks: readonly Walk[],
  acts: readonly Act[],
): {
  acts: readonly Act[]
  stands: readonly Stand[]
  greets: readonly Beat[]
  /** Where they look, and what they do, with that taken into account. */
  sees: (looks: readonly Look[]) => Look[]
  cut: (beats: readonly Beat[]) => readonly Beat[]
} {
  return useMemo(() => {
    const own = walks.filter((walk) => walk.place === place)
    const near = walks.filter(
      (walk) =>
        walk.way.kind === 'in' &&
        besides(place).includes(walk.place) &&
        seatedAt(walks, place, walk.done - 1),
    )
    return {
      // Whoever is still looking at their cards may have to act on them at once.
      cut: (beats) =>
        beats.map((beat) => {
          if (beat.gesture !== 'peek' || beat.keys !== undefined) return beat
          const next = actsAfter(acts, place, beat.at)
          if (next === undefined) return beat
          return { ...beat, keys: cutShort(GESTURES.peek, (next - beat.at) * tempo(place)) }
        }),
      acts: own.length === 0 ? acts : theirs(acts, walks, place),
      stands: standsOf(own),
      greets: near
        .map((walk) => walk.done + 0.35 + 0.25 * (walk.place > place ? 1 : 0))
        .filter((at) => !acts.some((act) => 'seat' in act && act.seat === place && act.at > at - 2.5 && act.at <= at)) // biome-ignore format: one question
        .map((at) => ({ at, gesture: 'nod' as const })),
      // They look up at somebody sitting down beside them, unless there is something else to look at.
      sees: (looks) => {
        const quiet = (from: number, to: number) =>
          !looks.some((look) => look.at > from && look.at < to)
        const extra = near.flatMap((walk) => {
          const at = walk.done - 0.35
          const to = walkOf(walks, walk.place, at)?.way.at(1e9)
          if (to === undefined || !quiet(at - 0.5, at + 1.3)) return []
          const was = looks.findLast((look) => look.at <= at)
          const look = { at, ...angleTo(place, [to.x, 1.5, to.z]) }
          const down = { at: at + 0.9, ...angleTo(place, [to.x, 1.22, to.z]) }
          return quiet(at, at + 2.6) && was !== undefined
            ? [look, down, { ...was, at: at + 2.3 }]
            : [look]
        })
        return extra.length === 0 ? [...looks] : [...looks, ...extra].sort((a, b) => a.at - b.at)
      },
    }
  }, [place, walks, acts])
}
