/**
 * Things that are pushed along and come to rest: a rail of clothes, a wheel, a fan of cuttings.
 *
 * One number says how far along it is, in places: 2.4 is a little past the third thing. A hand holds it
 * and it follows; let go, it runs on as far as it was thrown and is drawn into the nearest place. Past
 * either end it gives, and comes back. Only arithmetic, so that it can be tried without a hand.
 */

export interface Slide {
  at: number
  /** Places a second. */
  speed: number
  /** Where it is going, once it has been let go. */
  to: number
}
/** How many places there are, and whether the last is next to the first. */
export interface Track {
  places: number
  round: boolean
}

/** How hard it is drawn to a place, and how much of the swing is taken out of it: a little under all. */
const [PULL, DAMP] = [13, 0.82]
/** How long a throw runs for, in seconds, before what is left of it does not matter. */
const THROW = 0.24
/** The furthest one throw takes it, and the most it will give past an end. */
const [FURTHEST, GIVES] = [4, 0.55]

export const clamped = (value: number, { places }: Track): number =>
  Math.min(places - 1, Math.max(0, value))
/** Which thing is at a place, however many times round it has been. */
export const which = (at: number, { places, round }: Track): number =>
  round ? ((Math.round(at) % places) + places) % places : clamped(Math.round(at), { places, round })

/** Held: it is wherever the hand has taken it, but past an end it comes less and less willingly. */
export function held(wanted: number, track: Track): number {
  if (track.round) return wanted
  const in_ = clamped(wanted, track)
  const over = wanted - in_
  return in_ + Math.sign(over) * GIVES * (1 - Math.exp(-Math.abs(over) / GIVES))
}

/** Let go of: where it will come to rest. */
export function thrown(at: number, speed: number, track: Track): number {
  const run = Math.max(-FURTHEST, Math.min(FURTHEST, speed * THROW))
  const to = Math.round(at + run)
  return track.round ? to : clamped(to, track)
}

/** The place nearest to where it is that has this thing in it. */
export function nearestTo(at: number, thing: number, track: Track): number {
  if (!track.round) return clamped(thing, track)
  const { places } = track
  return thing + Math.round((at - thing) / places) * places
}

/** A moment on, with nobody holding it. */
export function run(slide: Slide, dt: number): Slide {
  let { at, speed } = slide
  // In short steps: a slow frame must not throw it past where it was going.
  const steps = Math.max(1, Math.ceil(dt / 0.008))
  const h = dt / steps
  for (let i = 0; i < steps; i++) {
    speed += ((slide.to - at) * PULL * PULL - speed * 2 * DAMP * PULL) * h
    at += speed * h
  }
  const still = Math.abs(slide.to - at) < 0.0015 && Math.abs(speed) < 0.02
  return still ? { at: slide.to, speed: 0, to: slide.to } : { at, speed, to: slide.to }
}
export const resting = ({ at, speed, to }: Slide): boolean => at === to && speed === 0
