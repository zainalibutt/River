/** The company notices a new piece of clothing on its first outing. */
import { servedAt } from './dealing'
import type { Doing } from './emotes'
import { mayPerform, type Span, shutFor } from './manners-gate'
import type { Look } from './motion'
import { type Act, angleTo, fromSeat, HERO } from './stage'

export interface Arrival {
  id: string
  tier: number
  /** When it was put on, in seconds on the table clock. */
  wornAt: number
  seat?: number
  height?: number
}

export interface Entrance {
  id: string
  at: number
  until: number
  looks: ReadonlyMap<number, readonly Look[]>
  hush: boolean
  cap: readonly Doing[]
}

export function entrance(
  acts: readonly Act[],
  places: readonly number[],
  item: Arrival,
  seen: ReadonlySet<string>,
  turns: readonly Span[] = [],
): Entrance | null {
  const { id, tier, wornAt, seat = HERO } = item
  if (seen.has(id) || !places.includes(seat)) return null
  const deal = acts.find(
    (act) => act.kind === 'deal' && act.at >= wornAt && (!act.places || act.places.includes(seat)),
  )
  if (deal?.kind !== 'deal') return null
  const next = acts.find((act) => act.kind === 'deal' && act.at > deal.at)?.at ?? Infinity
  const [x, , z] = fromSeat(seat, 0, 0, 0)
  const distance = (place: number) => {
    const [a, , b] = fromSeat(place, 0, 0, 0)
    return Math.hypot(a - x, b - z)
  }
  const neighbours = places
    .filter((p) => p !== seat)
    .sort((a, b) => distance(a) - distance(b) || a - b)
  const first = neighbours[0]
  if (first === undefined) return null
  const lost = id === 'suit-lost-luggage'
  const across = neighbours.at(-1)
  const watchers = lost || across === first || across === undefined ? [first] : [first, across]
  // A turn may already be in progress when the last card lands.
  let at = Math.max(...(deal.places ?? places).map((p) => servedAt(deal.at, p)))
  const spans = [...turns, ...places.flatMap((p) => shutFor(acts, p))].sort(([a], [b]) => a - b)
  for (const [from, to] of spans) {
    if (from > at) break
    at = Math.max(at, to)
  }
  if (at >= next || !places.every((p) => mayPerform(acts, p, at))) return null
  const until = Math.min(next, spans.find(([from]) => from > at)?.[0] ?? Infinity)
  const looks = new Map<number, Look[]>()
  watchers.forEach((place, i) => {
    const start = at + i * 0.4
    if (start >= until) return
    const face = angleTo(place, [x, 1.22, z])
    const cloth = angleTo(place, fromSeat(seat, 0, item.height ?? 0.96, 0.1))
    const keys: Look[] = [
      { at: start, ...face },
      { at: start + 0.27, ...cloth },
      { at: start + 0.6, ...(lost ? { yaw: 0, pitch: 5 } : face) },
    ]
    if (!lost && i === 0 && tier >= 3)
      keys.push({ at: start + 0.72, ...face, pitch: face.pitch + 9 }, { at: start + 0.86, ...face })
    looks.set(
      place,
      keys.filter((look) => look.at < until),
    )
  })
  const cap: Doing[] = !lost && tier >= 5 ? [{ name: 'hatTip', at, until, seated: true }] : []
  return { id, at, until, looks, hush: !lost && tier >= 4, cap }
}

/** Give the table back the gaze it would have had, including any news that came meanwhile. */
export function entranceLooks(
  usual: readonly Look[],
  seat: number,
  moment: Entrance | null,
): readonly Look[] {
  const keys = moment?.looks.get(seat)
  const start = keys?.[0]?.at
  if (!moment || !keys || start === undefined) return usual
  const end = Math.min(start + 0.9, moment.until)
  const back = usual.findLast((look) => look.at <= end) ?? { yaw: 0, pitch: 0 }
  return [
    ...usual.filter((look) => look.at < start),
    ...keys,
    { ...back, at: end },
    ...usual.filter((look) => look.at > end),
  ]
}

export const entranceHush = (moment: Entrance | null, now: number) =>
  moment?.hush && now >= moment.at && now < Math.min(moment.until, moment.at + 1) ? 1 : 0
