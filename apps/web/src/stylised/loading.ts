/**
 * How far the carriage has got, from the press of the button to the first picture of it.
 *
 * Every number here is a count of things that are done: files fetched and opened, people in their
 * chairs, shaders the graphics card has finished building, pictures sent to it, frames it has drawn.
 * Nothing in it is a guess at the time, so it can stand still and it can never go back.
 */

export const STEPS = ['code', 'people', 'light', 'paint', 'first'] as const
export type Step = (typeof STEPS)[number]

/** The share of the wait each has on a first visit, measured with nothing kept from before. */
export const SHARE: Readonly<Record<Step, number>> = {
  code: 0.1,
  people: 0.31,
  light: 0.38,
  paint: 0.01,
  first: 0.2,
}
export const SAID: Readonly<Record<Step, string>> = {
  code: 'Calling the porter',
  people: 'Passengers boarding',
  light: 'Lighting the lamps',
  paint: 'Laying the table',
  first: 'Leaving the platform',
}

/**
 * loading: there is nothing to see yet. ready: the whole room has been drawn, and frames are coming.
 * film: the way in is running. dip: it is being left early, by way of the dark. in: the viewer is in
 * their chair and the dark is lifting. home: there is nothing over the table any more.
 */
export type Phase = 'loading' | 'ready' | 'film' | 'dip' | 'in' | 'home'

export interface Progress {
  phase: Phase
  /** 0 to 1. */
  part: number
  step: Step
}

type Count = readonly [done: number, of: number]
const START: Progress = { phase: 'loading', part: 0, step: 'code' }

export class Journey {
  private counts = new Map<Step, Count>()
  private listeners = new Set<() => void>()
  /** When each step was finished and each phase entered, for anybody measuring it. */
  readonly marks: { name: string; at: number }[] = []
  progress: Progress = START
  /** Whether all that the table will put over the room has been painted once, or nobody is painting it. */
  painted = true

  /** Back to the platform: the room is being built again from nothing. */
  begin(): void {
    this.counts.clear()
    this.marks.length = 0
    this.mark('begin')
    this.set(START)
  }

  tell(step: Step, done: number, of: number): void {
    const was = this.counts.get(step)
    if (this.progress.phase !== 'loading' || (was?.[0] === done && was[1] === of)) return
    this.counts.set(step, [done, of])
    if (done >= of && (was === undefined || was[0] < was[1])) this.mark(step)
    let part = 0
    for (const [name, [some, all]] of this.counts)
      part += SHARE[name] * (all <= 0 ? 1 : Math.min(1, some / all))
    const at = STEPS.find((name) => {
      const count = this.counts.get(name)
      return count === undefined || count[0] < count[1]
    })
    // More people can turn up than were expected. What has been said is not taken back.
    this.set({
      phase: 'loading',
      part: Math.min(1, Math.max(this.progress.part, part)),
      step: at ?? 'first',
    })
  }

  enter(phase: Phase): void {
    if (this.progress.phase === phase) return
    this.mark(phase)
    this.set({ ...this.progress, phase, part: phase === 'loading' ? 0 : 1 })
  }

  private mark(name: string): void {
    this.marks.push({ name, at: typeof performance === 'undefined' ? 0 : performance.now() })
  }

  private set(progress: Progress): void {
    this.progress = progress
    for (const listener of this.listeners) listener()
  }

  /** Milliseconds of the film still to come, or nothing if none is running. */
  left(long: number): number | null {
    const from = this.marks.findLast((mark) => mark.name === 'film')
    if (this.progress.phase !== 'film' || from === undefined) return null
    return Math.max(0, long - (performance.now() - from.at))
  }

  /** What the way in does when somebody would rather be in their chair. */
  skip: () => void = () => {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  readonly read = (): Progress => this.progress
}

/** The one journey there is: the screen over the table and the room behind it both go by this. */
export const journey = new Journey()

/** How long the way in is, in milliseconds. */
export const FILM = 14_000
/** What is to be left of the viewer's clock once they are in their chair, in milliseconds. */
const SPARE = 6000
/**
 * Whether the table is calling the viewer away from whatever is being shown. A film that is running
 * may finish if nobody but the house is kept waiting and there is still time enough to think after it.
 */
export function calls(
  turn: boolean,
  /** When their clock runs out, at a table where only the house would wait. */
  until: number | null,
  now: number,
  /** Milliseconds of the film still to come, or nothing if none is running. */
  left: number | null,
): boolean {
  return turn && (until === null || left === null || until - now - left < SPARE)
}

/**
 * Whether the way in is filmed now that there is something to film. Never while the table is waiting
 * for the viewer: getting to the table comes before the view.
 */
export const filmed = (owed: boolean, called: boolean): boolean => owed && !called
