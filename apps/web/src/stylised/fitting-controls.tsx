'use client'

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type WheelEvent,
} from 'react'
import styles from './fitting.module.css'
import { type Shown, type Thing, usePicture } from './fitting-pictures'
import {
  held,
  nearestTo,
  resting,
  run,
  type Slide,
  type Track,
  thrown,
  which,
} from './fitting-slide'
import { hear } from './fitting-sound'
import type { Wardrobe } from './wardrobe'

/**
 * What is in the trunk and how it is handled: a rail that is pushed along, a wheel that is turned, a
 * fan of cuttings, cloth in a pile, and a velvet tray with a place for each thing in it. Every one of
 * them can be dragged, scrolled, clicked or worked from the keyboard, and says what it is set to.
 */

export interface Choice {
  id: string
  name: string
  tag?: ReactNode
  label?: string
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Handling {
  track: Track
  value: number
  onPick: (thing: number) => void
  /** Puts it where it is on the screen. Called every frame that it moves, and never by React. */
  draw: (at: number, lean: number, room: DOMRect) => void
  /** How many places a hand has moved it, for where it was and where it is now. */
  moved: (from: { x: number; y: number }, to: { x: number; y: number }, room: DOMRect) => number
  /** The sound of one place going by. */
  tick: () => void
  /** Whether it goes on swinging after it has stopped. */
  swings?: boolean
}

/** One thing that slides: its place is kept here and not in React, and put on the screen by hand. */
function useSlide({ track, value, onPick, draw, moved, tick, swings = false }: Handling) {
  const box = useRef<HTMLDivElement>(null)
  const slide = useRef<Slide>({ at: value, speed: 0, to: value })
  const sway = useRef({ at: 0, speed: 0 })
  const grip = useRef<{ id: number; x: number; y: number; from: number; far: number; seen: { t: number; at: number }[] } | null>(null) // biome-ignore format: one type
  const frame = useRef(0)
  const last = useRef(0)
  const over = useRef(which(value, track))
  const wait = useRef(0)
  const wheel = useRef(0)
  // The newest of everything it was given, for the hand and the frame that are already under way.
  const given = useRef({ track, value, onPick, draw, moved, tick })
  given.current = { track, value, onPick, draw, moved, tick }

  const paint = useCallback(() => {
    const { track, draw, tick, onPick } = given.current
    if (box.current === null) return
    draw(slide.current.at, sway.current.at, box.current.getBoundingClientRect())
    const under = which(slide.current.at, track)
    if (under === over.current) return
    over.current = under
    tick()
    // Held over something for a moment, it is tried on without being let go of.
    if (grip.current === null) return
    window.clearTimeout(wait.current)
    wait.current = window.setTimeout(() => {
      if (grip.current !== null && given.current.value !== under) onPick(under)
    }, 170)
  }, [])
  const go = useCallback(() => {
    if (frame.current !== 0) return
    last.current = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last.current) / 1000))
      last.current = now
      const was = slide.current.speed
      if (grip.current === null) slide.current = run(slide.current, dt)
      else {
        const [first] = grip.current.seen
        slide.current.speed = first === undefined || now - first.t < 1 ? 0 : ((slide.current.at - first.at) / (now - first.t)) * 1000 // biome-ignore format: one sum
        grip.current.seen = [...grip.current.seen, { t: now, at: slide.current.at }].slice(-5)
      }
      if (swings) {
        // Cloth is left behind by the hook it hangs from, and swings back past it.
        const { current } = sway
        const push = ((slide.current.speed - was) / dt) * 0.55
        for (let i = 0; i < 4; i++) {
          current.speed += ((-current.at * 85 - current.speed * 5.5 + Math.max(-240, Math.min(240, push))) * dt) / 4 // biome-ignore format: one sum
          current.at = Math.max(-16, Math.min(16, current.at + (current.speed * dt) / 4))
        }
      }
      paint()
      const quiet = Math.abs(sway.current.at) < 0.04 && Math.abs(sway.current.speed) < 0.3
      if (grip.current === null && resting(slide.current) && quiet) {
        sway.current = { at: 0, speed: 0 }
        paint()
        frame.current = 0
        return
      }
      frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }, [paint, swings])
  const send = useCallback(
    (to: number) => {
      if (calm()) slide.current = { at: to, speed: 0, to }
      else slide.current.to = to
      paint()
      if (!calm()) go()
    },
    [go, paint],
  )

  useEffect(() => {
    if (which(slide.current.to, given.current.track) !== value && grip.current === null)
      send(nearestTo(slide.current.at, value, given.current.track))
  }, [value, send])
  useEffect(() => {
    const seen = box.current
    if (seen === null) return
    const watch = new ResizeObserver(paint)
    watch.observe(seen)
    paint()
    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame.current)
      frame.current = 0
      window.clearTimeout(wait.current)
    }
  }, [paint])
  // Whatever React has just written over is put back where it was.
  useEffect(paint)

  const pick = useCallback(
    (thing: number) => {
      const { track, onPick, value } = given.current
      send(nearestTo(slide.current.at, thing, track))
      if (thing !== value) onPick(thing)
    },
    [send],
  )
  const step = useCallback(
    (by: number) => {
      const { track } = given.current
      const to = track.round ? (Math.abs(by) < track.places ? slide.current.to + by : nearestTo(slide.current.at, by < 0 ? 0 : track.places - 1, track)) : Math.max(0, Math.min(track.places - 1, slide.current.to + by)) // biome-ignore format: one thing
      send(to)
      const thing = which(to, track)
      if (thing !== given.current.value) given.current.onPick(thing)
      return thing
    },
    [send],
  )
  const release = (event: PointerEvent<HTMLElement>) => {
    const had = grip.current
    if (had === null || had.id !== event.pointerId) return
    grip.current = null
    window.clearTimeout(wait.current)
    if (had.far < 5) return
    const { track, value, onPick } = given.current
    const idle = performance.now() - (had.seen.at(-1)?.t ?? 0) > 90
    const to = thrown(slide.current.at, idle ? 0 : slide.current.speed, track)
    send(to)
    const thing = which(to, track)
    if (thing !== value) onPick(thing)
  }
  return {
    box,
    pick,
    step,
    hold: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return
        slide.current.speed = 0
        grip.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: slide.current.at, far: 0, seen: [] } // biome-ignore format: one thing
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const had = grip.current
        if (had === null || had.id !== event.pointerId || box.current === null) return
        const room = box.current.getBoundingClientRect()
        const at = { x: event.clientX, y: event.clientY }
        had.far = Math.max(had.far, Math.hypot(at.x - had.x, at.y - had.y))
        if (had.far < 5) return
        if (!event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.setPointerCapture(event.pointerId)
        const { track, moved } = given.current
        had.from += moved(had, at, room)
        had.x = at.x
        had.y = at.y
        slide.current.at = held(had.from, track)
        paint()
        go()
      },
      onPointerUp: release,
      onPointerCancel: release,
      onWheel: (event: WheelEvent<HTMLElement>) => {
        wheel.current += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY // biome-ignore format: one thing
        while (Math.abs(wheel.current) >= 60) {
          step(Math.sign(wheel.current))
          wheel.current -= Math.sign(wheel.current) * 60
        }
      },
    },
  }
}

/** The arrows, and either end. Which way each of them goes is the same wherever something is in a row. */
const stepOf = (event: KeyboardEvent, places: number): number | null => {
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return 1
    case 'ArrowLeft':
    case 'ArrowUp':
      return -1
    case 'Home':
      return -places
    case 'End':
      return places
    default:
      return null
  }
}

/** The name of a group, and what it is set to. */
function Named({
  id,
  name,
  now,
  children,
}: {
  id?: string
  name: string
  now?: string | undefined
  children?: ReactNode
}) {
  // biome-ignore format: one line
  return (
    <p className={styles.named} id={id}>
      <span className={styles.unsaid}>{name}</span>
      {now === undefined ? null : <b>{now}</b>}
      {children}
    </p>
  )
}

function Picture({
  kind,
  thing,
  worn,
  className,
}: {
  kind: Shown
  thing: string
  worn: Wardrobe
  className?: string | undefined
}) {
  // biome-ignore format: one line
  const source = usePicture(kind, thing, worn)
  // biome-ignore lint/performance/noImgElement: made in this browser a moment ago, and nowhere to be fetched from
  return source === undefined ? <i className={styles.awaited} /> : <img className={className} src={source} alt="" draggable={false} /> // biome-ignore format: one thing
}

/** A row of things to be pushed along: clothes on a rail, or heads on a shelf. */
export function Rail({
  name,
  kind,
  choices,
  value,
  worn,
  onPick,
}: {
  name: string
  kind: 'outfit' | 'cut' | 'hat' | 'eyes' | 'beard'
  choices: readonly Choice[]
  value: string
  worn: Wardrobe
  onPick: (id: string) => void
}) {
  const label = useId()
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.max(
    0,
    choices.findIndex(({ id }) => id === value),
  )
  const clothes = kind === 'outfit'
  const wide = clothes ? 0.215 : 0.235
  const { box, pick, step, hold } = useSlide({
    track: { places: choices.length, round: true },
    value: at,
    onPick: (i) => onPick(choices[i]?.id ?? value),
    tick: clothes ? hear.hanger : hear.down,
    swings: clothes,
    moved: (from, to, room) => (from.x - to.x) / (room.width * wide),
    draw: (now, lean, room) => {
      items.current.forEach((item, i) => {
        if (item === null) return
        // It goes all the way round behind: what leaves at one end is waiting at the other.
        const half = choices.length / 2
        const off = ((((i - now + half) % (half * 2)) + half * 2) % (half * 2)) - half
        const near = Math.min(1, Math.abs(off))
        // The one in the middle is drawn out from between the others and turned to face the room.
        const x = off * room.width * wide * (1 - 0.18 * Math.max(0, Math.abs(off) - 1) * 0.3) + Math.sign(off) * near * room.width * (clothes ? 0.045 : 0.03) // biome-ignore format: one sum
        const turned = clothes ? Math.max(-1, Math.min(1, off)) * -46 : 0
        const size = 1 - (clothes ? 0.14 : 0.24) * near
        item.style.transform = `translate3d(${x.toFixed(2)}px,0,0) rotate(${(lean * (1 - 0.25 * near)).toFixed(3)}deg) rotateY(${turned.toFixed(2)}deg) scale(${size.toFixed(4)})`
        item.style.zIndex = String(100 - Math.round(Math.abs(off) * 10))
        item.style.setProperty('--far', Math.min(1, Math.abs(off) * 0.62).toFixed(3))
        const gone = Math.min(half, 3)
        item.style.opacity = Math.max(0, Math.min(1, (gone - Math.abs(off)) / 0.5)).toFixed(3)
        item.style.visibility = Math.abs(off) > gone - 0.02 ? 'hidden' : 'visible'
      })
    },
  })
  const down = useRef({ x: 0, y: 0 })
  return (
    <div className={clothes ? styles.rail : styles.shelf}>
      <div
        ref={box}
        className={styles.sliding}
        role="radiogroup"
        aria-labelledby={label}
        {...hold}
        onPointerDownCapture={(event) => {
          down.current = { x: event.clientX, y: event.clientY }
        }}
        onKeyDown={(event) => {
          const by = stepOf(event, choices.length)
          if (by === null) return
          event.preventDefault()
          items.current[step(by)]?.focus()
        }}
      >
        {choices.map(({ id, name, tag, label: spoken }, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a radio that hangs on a rail
          <button
            key={id}
            ref={(node) => {
              items.current[i] = node
            }}
            type="button"
            role="radio"
            aria-checked={i === at}
            aria-label={spoken ?? name}
            tabIndex={i === at ? 0 : -1}
            onClick={(event) => {
              const far = Math.hypot(event.clientX - down.current.x, event.clientY - down.current.y)
              if (event.detail === 0 || far < 5) pick(i)
            }}
          >
            <Picture kind={kind} thing={id} worn={worn} />
            {tag}
          </button>
        ))}
      </div>
      <Named id={label} name={name} now={choices[at]?.name} />
    </div>
  )
}

export interface Colour {
  name: string
  colour: string
}

/** A brass wheel with a colour let into it at every notch. The one under the pointer is the one worn. */
export function Dial({
  name,
  colours,
  order,
  value,
  onPick,
}: {
  name: string
  colours: readonly Colour[]
  /** Which goes next to which, where that is not the order they are kept in. */
  order: readonly number[]
  value: number
  onPick: (i: number) => void
}) {
  const wheel = useRef<SVGGElement>(null)
  const places = order.length
  const each = 360 / places
  const at = Math.max(0, order.indexOf(value))
  const turned = (x: number, y: number, room: DOMRect) =>
    (Math.atan2(x - room.left - room.width / 2, room.top + room.height / 2 - y) * 180) / Math.PI
  const { box, pick, step, hold } = useSlide({
    track: { places, round: true },
    value: at,
    onPick: (i) => onPick(order[i] ?? value),
    tick: hear.notch,
    moved: (from, to, room) => {
      let by = turned(to.x, to.y, room) - turned(from.x, from.y, room)
      if (by > 180) by -= 360
      if (by < -180) by += 360
      return -by / each
    },
    draw: (now) => {
      wheel.current?.setAttribute('transform', `rotate(${(-now * each).toFixed(3)})`)
    },
  })
  const down = useRef({ x: 0, y: 0 })
  const wedge = (i: number) => {
    const [a, b] = [((i - 0.5) * each + 1.4) * (Math.PI / 180), ((i + 0.5) * each - 1.4) * (Math.PI / 180)] // biome-ignore format: a pair
    const [out, in_] = [77, 48]
    const p = (r: number, t: number) => `${(Math.sin(t) * r).toFixed(2)} ${(-Math.cos(t) * r).toFixed(2)}` // biome-ignore format: one thing
    return `M${p(in_, a)}L${p(out, a)}A${out} ${out} 0 0 1 ${p(out, b)}L${p(in_, b)}A${in_} ${in_} 0 0 0 ${p(in_, a)}Z`
  }
  const now = colours[value]
  return (
    <div className={styles.dial}>
      <div
        ref={box}
        className={styles.wheel}
        role="slider"
        tabIndex={0}
        aria-label={name}
        aria-valuemin={1}
        aria-valuemax={places}
        aria-valuenow={at + 1}
        aria-valuetext={now?.name}
        {...hold}
        onPointerDownCapture={(event) => {
          down.current = { x: event.clientX, y: event.clientY }
        }}
        onClick={(event) => {
          if (Math.hypot(event.clientX - down.current.x, event.clientY - down.current.y) > 5) return
          const room = event.currentTarget.getBoundingClientRect()
          const far = Math.hypot(event.clientX - room.left - room.width / 2, event.clientY - room.top - room.height / 2) // biome-ignore format: one sum
          if (far < room.width * 0.2) return
          const by = Math.round(turned(event.clientX, event.clientY, room) / each)
          pick((((at + by) % places) + places) % places)
        }}
        onKeyDown={(event) => {
          const by = stepOf(event, 0)
          if (by === null) return
          event.preventDefault()
          if (event.key === 'Home') pick(0)
          else if (event.key === 'End') pick(places - 1)
          else step(by)
        }}
      >
        <svg viewBox="-100 -100 200 200" aria-hidden="true">
          <defs>
            <linearGradient id="brass" x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0" stopColor="#f3d79a" />
              <stop offset="0.35" stopColor="#c08e42" />
              <stop offset="0.62" stopColor="#7c5320" />
              <stop offset="1" stopColor="#d8ab5c" />
            </linearGradient>
            <radialGradient id="boss" cx="0.36" cy="0.28" r="0.9">
              <stop offset="0" stopColor="#f6dfab" />
              <stop offset="0.4" stopColor="#bd8b40" />
              <stop offset="1" stopColor="#5d3c15" />
            </radialGradient>
            <linearGradient id="enamel" x1="0" y1="0" x2="0.3" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
              <stop offset="0.4" stopColor="#fff" stopOpacity="0.04" />
              <stop offset="1" stopColor="#000" stopOpacity="0.3" />
            </linearGradient>
          </defs>
          <circle r="94" fill="#120808" />
          <circle r="92" fill="url(#brass)" />
          <g ref={wheel}>
            <circle
              r="88"
              fill="none"
              stroke="#3a240c"
              strokeOpacity="0.62"
              strokeWidth="8"
              strokeDasharray="1.8 5.879"
            />
            <circle r="83" fill="#1a0d0a" />
            {order.map((which, i) => (
              <g key={colours[which]?.name}>
                <path d={wedge(i)} fill={colours[which]?.colour} />
                <path d={wedge(i)} fill="url(#enamel)" stroke="#c8994d" strokeWidth="1.3" />
              </g>
            ))}
          </g>
          <circle r="45" fill="#1a0d0a" />
          <circle r="42.5" fill="url(#boss)" />
          <circle r="33" fill={now?.colour} />
          <circle r="33" fill="url(#enamel)" stroke="#5b3b16" strokeWidth="1.4" />
          <path
            d="M0 -76L-8.5 -97A97.5 97.5 0 0 1 8.5 -97Z"
            fill="#f4dca6"
            stroke="#4a2e10"
            strokeWidth="1.4"
          />{' '}
          {/* biome-ignore format: one thing */}
        </svg>
      </div>
      <Named name={name} now={now?.name} />
    </div>
  )
}

/** Cuttings on a rivet, opened like a hand of cards. The one that stands up is the one worn. */
export function Fan({
  name,
  colours,
  order,
  value,
  weave,
  onPick,
}: {
  name: string
  colours: readonly Colour[]
  order: readonly number[]
  value: number
  /** A picture of the cloth in a colour, to lay over each. */
  weave: (colour: string) => CSSProperties
  onPick: (i: number) => void
}) {
  const label = useId()
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.max(0, order.indexOf(value))
  const { box, pick, step, hold } = useSlide({
    track: { places: order.length, round: false },
    value: at,
    onPick: (i) => onPick(order[i] ?? value),
    tick: hear.cutting,
    moved: (from, to, room) => (to.x - from.x) / (room.width * 0.075),
    draw: (now) => {
      items.current.forEach((item, i) => {
        if (item === null) return
        const off = i - now
        const near = Math.max(0, 1 - Math.abs(off))
        // Every one of them can be seen, and those beside the one standing up make room for it.
        const angle = (i - (order.length - 1) / 2) * 7.2 + Math.sign(off) * (1 - near) * 5
        item.style.transform = `rotate(${angle.toFixed(2)}deg) translateY(${(-12 * near).toFixed(2)}%) scale(${(1 + 0.05 * near).toFixed(3)})`
        item.style.zIndex = String(50 - Math.round(Math.abs(off) * 4))
        item.style.setProperty(
          '--far',
          (Math.min(1, 0.35 + Math.abs(off) * 0.05) * (1 - near)).toFixed(3),
        )
      })
    },
  })
  const down = useRef({ x: 0, y: 0 })
  return (
    <div className={styles.fan}>
      <div
        ref={box}
        className={styles.cuttings}
        role="radiogroup"
        aria-labelledby={label}
        {...hold}
        onPointerDownCapture={(event) => {
          down.current = { x: event.clientX, y: event.clientY }
        }}
        onKeyDown={(event) => {
          const by = stepOf(event, order.length)
          if (by === null) return
          event.preventDefault()
          items.current[step(by)]?.focus()
        }}
      >
        {order.map((which, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a radio cut from a bolt of cloth
          <button
            key={colours[which]?.name}
            ref={(node) => {
              items.current[i] = node
            }}
            type="button"
            role="radio"
            aria-checked={i === at}
            aria-label={colours[which]?.name}
            tabIndex={i === at ? 0 : -1}
            style={weave(colours[which]?.colour ?? '#000')}
            onClick={(event) => {
              const far = Math.hypot(event.clientX - down.current.x, event.clientY - down.current.y)
              if (event.detail === 0 || far < 5) pick(i)
            }}
          />
        ))}
        <i className={styles.rivet} aria-hidden="true" />
      </div>
      <Named id={label} name={name} now={colours[value]?.name} />
    </div>
  )
}

/** Lengths of cloth folded in a pile. The one worn is pulled out of it a little way. */
export function Pile({
  name,
  choices,
  value,
  look,
  onPick,
}: {
  name: string
  choices: readonly Choice[]
  value: string
  look: (id: string) => CSSProperties
  onPick: (id: string) => void
}) {
  const label = useId()
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.max(
    0,
    choices.findIndex(({ id }) => id === value),
  )
  return (
    <div className={styles.pile}>
      <div
        className={styles.folds}
        role="radiogroup"
        aria-labelledby={label}
        onKeyDown={(event) => {
          const by = stepOf(event, choices.length)
          if (by === null) return
          event.preventDefault()
          const to = Math.max(0, Math.min(choices.length - 1, at + by))
          const next = choices[to]
          if (next === undefined || to === at) return
          onPick(next.id)
          items.current[to]?.focus()
        }}
      >
        {choices.map(({ id, name }, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a radio folded in a pile
          <button
            key={id}
            ref={(node) => {
              items.current[i] = node
            }}
            type="button"
            role="radio"
            aria-checked={i === at}
            tabIndex={i === at ? 0 : -1}
            onPointerEnter={hear.over}
            onClick={() => {
              if (i !== at) onPick(id)
            }}
          >
            <i style={look(id)} />
            <span>{name}</span>
          </button>
        ))}
      </div>
      <Named id={label} name={name} />
    </div>
  )
}

export interface Kept {
  kind: Exclude<Thing, 'outfit' | 'cut'>
  /** What the set is, for somebody who is listening and not looking. */
  name: string
  choices: readonly Choice[]
  value: string
}

/** A velvet tray. What is worn is out of its place in it, and pressing the place puts it back. */
export function Tray({
  sets,
  across,
  worn,
  onPick,
}: {
  sets: readonly Kept[]
  across: number
  worn: Wardrobe
  onPick: (kind: Kept['kind'], id: string) => void
}) {
  const [over, setOver] = useState<string | null>(null)
  const places = useRef<(HTMLButtonElement | null)[]>([])
  const all = sets.flatMap((set) =>
    [{ id: 'none', name: 'None' }, ...set.choices].map((choice) => ({ ...choice, set })),
  )
  const [reached, setReached] = useState(0)
  const move = (event: KeyboardEvent, i: number) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[event.key]
    if (by === undefined) return
    event.preventDefault()
    const to = Math.max(0, Math.min(all.length - 1, i + by))
    setReached(to)
    places.current[to]?.focus()
  }
  return (
    <div className={styles.tray} style={{ '--across': across } as CSSProperties}>
      {all.map(({ id, name, set }, i) => {
        const on = set.value === id
        return (
          <button
            key={`${set.kind}${id}`}
            ref={(node) => {
              places.current[i] = node
            }}
            type="button"
            aria-pressed={on}
            aria-label={`${set.name}: ${name}`}
            tabIndex={i === Math.min(reached, all.length - 1) ? 0 : -1}
            data-near={over === `${set.kind}${id}` ? '' : undefined}
            onPointerEnter={() => {
              setOver(`${set.kind}${id}`)
              if (!on) hear.over()
            }}
            onPointerLeave={() => setOver(null)}
            onFocus={() => setReached(i)}
            onKeyDown={(event) => move(event, i)}
            onClick={() => {
              if (on || id === 'none') hear.down()
              else hear.lift()
              onPick(set.kind, on ? 'none' : id)
            }}
          >
            <i className={styles.place}>
              {id === 'none' ? <em /> : <Picture kind={set.kind} thing={id} worn={worn} />}
            </i>
            <span>{name}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Plain things to choose between that have no picture: how a scarf falls, and what is printed on it. */
export function Tags({
  name,
  choices,
  value,
  onPick,
}: {
  name: string
  choices: readonly (Choice & { look?: CSSProperties; sign?: ReactNode })[]
  value: string
  onPick: (id: string) => void
}) {
  const label = useId()
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.max(
    0,
    choices.findIndex(({ id }) => id === value),
  )
  return (
    <div
      className={styles.tags}
      role="radiogroup"
      aria-labelledby={label}
      onKeyDown={(event) => {
        const by = stepOf(event, choices.length)
        if (by === null) return
        event.preventDefault()
        const to = Math.max(0, Math.min(choices.length - 1, at + by))
        const next = choices[to]
        if (next === undefined || to === at) return
        onPick(next.id)
        items.current[to]?.focus()
      }}
    >
      <Named id={label} name={name} />
      <div>
        {choices.map(({ id, name, look, sign }, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a radio with a picture on it
          <button
            key={id}
            ref={(node) => {
              items.current[i] = node
            }}
            type="button"
            role="radio"
            aria-checked={i === at}
            tabIndex={i === at ? 0 : -1}
            onPointerEnter={hear.over}
            onClick={() => {
              if (i !== at) onPick(id)
            }}
          >
            <i style={look}>{sign}</i>
            <span>{name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Five cards laid out on the silk, one for each thing that can be done in front of the glass. */
export function Hand({
  cards,
  playing,
  onPlay,
}: {
  cards: readonly (Choice & { mark: string; sign: ReactNode; long: number })[]
  playing: { id: string; n: number } | null
  onPlay: (id: string) => void
}) {
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const [reached, setReached] = useState(0)
  return (
    // biome-ignore lint/a11y/useSemanticElements: a hand of cards is not a set of fields
    <div
      className={styles.hand}
      role="group"
      aria-label="Things to do in front of the glass"
      onKeyDown={(event) => {
        const by = stepOf(event, cards.length)
        if (by === null) return
        event.preventDefault()
        const to = Math.max(0, Math.min(cards.length - 1, reached + by))
        setReached(to)
        items.current[to]?.focus()
      }}
    >
      {cards.map(({ id, name, mark, sign, long, tag, label }, i) => {
        const on = playing?.id === id
        return (
          <button
            key={id}
            ref={(node) => {
              items.current[i] = node
            }}
            type="button"
            tabIndex={i === reached ? 0 : -1}
            aria-label={label}
            data-playing={on ? '' : undefined}
            style={{ '--i': i - (cards.length - 1) / 2, '--long': `${long}s` } as CSSProperties}
            onFocus={() => setReached(i)}
            onPointerEnter={hear.over}
            onClick={() => onPlay(id)}
          >
            <span className={styles.face}>
              <b aria-hidden="true">{mark}</b>
              {sign}
              {tag ?? <em>{name}</em>}
              {on ? <i key={playing?.n} className={styles.played} aria-hidden="true" /> : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}
