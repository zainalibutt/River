'use client'

import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { calls, FILM, journey, SAID } from './loading'
import styles from './loading.module.css'
import { Controls } from './loading-controls'

/** Nothing at all finished for this long, in milliseconds, and it is not going to be. */
const STUCK = 45_000

/** The same night as the film, drawn flat: what there is to look at while the real one is built. */
function Night() {
  return (
    <span className={styles.night} aria-hidden="true">
      <span className={styles.stars} />
      <span className={styles.moon} />
      <svg className={styles.far} viewBox="0 0 2400 300" preserveAspectRatio="none">
        <title>Far mountains</title>
        <path d="M0 300V186l96-58 62 40 118-104 88 76 74-38 128 92 104-120 92 66 58-34 140 96 110-74 130 72V300z" />
        <path d="M1200 300V186l96-58 62 40 118-104 88 76 74-38 128 92 104-120 92 66 58-34 140 96 110-74 130 72V300z" />
      </svg>
      <svg className={styles.near} viewBox="0 0 2400 200" preserveAspectRatio="none">
        <title>Near woods</title>
        <path d={WOODS} />
      </svg>
    </span>
  )
}
/** Firs along a hillside, the second half the same as the first so that it can go by for ever. */
const WOODS = (() => {
  const trees = 60
  const half = (from: number) => {
    let path = ''
    for (let i = 0; i < trees; i++) {
      const luck = Math.abs(Math.sin(i * 12.9 + 1.7) * 43758.5) % 1
      const [x, wide] = [from + i * 20, 9 + luck * 6]
      const ground = 150 - 34 * Math.sin((i / trees) * Math.PI * 2) - 10 * Math.sin(i * 0.63)
      const top = ground - 34 - luck * 46
      path += `L${x} ${ground}L${x + 10 - wide / 2} ${ground}L${x + 10} ${top}L${x + 10 + wide / 2} ${ground}`
    }
    return path
  }
  return `M0 200${half(0)}${half(1200)}L2400 200z`
})()

/** The engine and three coaches with their lamps lit, drawn from the side. */
function Engine() {
  return (
    <svg className={styles.engine} viewBox="0 0 470 60" aria-hidden="true">
      <title>The train</title>
      {[0, 112, 224].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path className={styles.steel} d="M2 18q0-7 8-7h88q8 0 8 7v24H2zM106 38h6v3h-6z" />
          <path className={styles.line} d="M2 36.5h104v1.2H2z" />
          {[10, 25, 40, 55, 70, 85].map((at, i) => (
            <rect
              key={at}
              className={styles.pane}
              style={{ animationDelay: `${((i * 7 + x) % 11) * -0.9}s` }}
              x={at}
              y={19}
              width={10}
              height={12}
              rx={1}
            />
          ))}
          {[14, 26, 82, 94].map((at) => (
            <circle key={at} className={styles.steel} cx={at} cy={45} r={5} />
          ))}
        </g>
      ))}
      <path
        className={styles.steel}
        d="M338 20h26v-8h22v10h4q34-1 52 2 9 2 9 10t-9 9h8l12 9h-124zM418 22l-3-13h14l-3 13z"
      />
      <path className={styles.line} d="M392 22h2v21h-2zM408 22h2v21h-2zM338 41h112v1.4H338z" />
      <rect className={styles.pane} x={368} y={17} width={12} height={10} rx={1} />
      {[372, 390, 408].map((at) => (
        <circle key={at} className={styles.steel} cx={at} cy={43} r={8} />
      ))}
      <circle className={styles.steel} cx={436} cy={46} r={5} />
      <circle className={styles.lamp} cx={450} cy={31} r={3.4} />
    </svg>
  )
}

/**
 * Over the whole stage from the press of the button until there is a picture, and then the frame
 * round the film: its bars, its title and a way past it. Whenever the table is waiting for the
 * viewer it goes behind the controls, so that nothing here can cost anybody a hand.
 */
export function LoadingScreen({
  turn,
  until,
  onUp,
  onStuck,
}: {
  /** Whether the table is waiting for the viewer, and until when if only the house waits with it. */
  turn: boolean
  until: number | null
  onUp: () => void
  /** It has stopped getting any further, for whatever reason, and nobody is to be left looking at it. */
  onStuck: () => void
}) {
  const { phase, part, step } = useSyncExternalStore(journey.subscribe, journey.read, journey.read)
  const film = phase === 'film'
  // Left early: it is plain dark that lifts from the table then, and not the drawing over again.
  const [cut, setCut] = useState(false)
  if (phase === 'dip' && !cut) setCut(true)
  if (phase === 'loading' && cut) setCut(false)
  const called = useMemo(() => calls(turn, until, Date.now(), journey.left(FILM)), [turn, until])
  // The room behind this starts from nothing, whatever the last one had got to.
  useLayoutEffect(() => {
    journey.begin()
    // The button that opened this still has the keyboard, and the space bar would press it again.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: every step forward starts the wait again
  useEffect(() => {
    if (phase !== 'loading') return
    // A page nobody is looking at draws nothing, so nothing is getting on and nothing is wrong either.
    let timer = 0
    const wait = () => {
      window.clearTimeout(timer)
      if (document.visibilityState === 'visible') timer = window.setTimeout(onStuck, STUCK)
    }
    wait()
    document.addEventListener('visibilitychange', wait)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wait)
    }
  }, [phase, part, onStuck])
  useEffect(() => {
    // Told once this has been painted, and not merely asked for.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(onUp)
    })
    return () => cancelAnimationFrame(frame)
  }, [onUp])
  useEffect(() => {
    if (!film) return
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return
      // It means only this, and not whatever the table would make of the same key.
      if (!called) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      if (!event.repeat) journey.skip()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [film, called])
  useEffect(() => {
    if (phase !== 'in') return
    const timer = window.setTimeout(() => journey.enter('home'), 800)
    return () => window.clearTimeout(timer)
  }, [phase])
  if (phase === 'home') return null
  const percent = Math.floor(part * 100)
  // Once the viewer is in their chair, or is wanted there, the controls are theirs.
  const over = !called && phase !== 'in' && phase !== 'dip'
  return (
    <div
      className={`${styles.screen} ${over ? '' : styles.behind}`}
      data-phase={phase}
      data-cut={cut ? '' : undefined}
      data-loading={phase === 'loading' || phase === 'ready' ? '' : undefined}
      {...(over ? { 'data-takeover': '' } : {})}
    >
      <span className={styles.dark}>
        <Night />
      </span>
      <span className={styles.snow} aria-hidden="true" />
      {phase === 'loading' ? <Controls held={step === 'light'} /> : null}
      <span className={styles.title}>
        <span className={styles.name}>The Night Train</span>
        <span className={styles.line2}>A private carriage. One seat left.</span>
      </span>
      <div className={styles.way}>
        <div className={styles.ride} style={{ transform: `translateX(${(part - 1) * 100}%)` }}>
          <span className={styles.smoke} aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((puff) => (
              <i key={puff} style={{ animationDelay: `${puff * -0.7}s` }} />
            ))}
          </span>
          <Engine />
          <span className={styles.beam} aria-hidden="true" />
        </div>
        <span className={styles.rail} />
        <span className={styles.done} style={{ transform: `scaleX(${part})` }} />
        <div className={styles.said}>
          <span>{SAID[step]}</span>
          <span
            role="progressbar"
            aria-label="Opening the carriage"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            {percent}%
          </span>
        </div>
      </div>
      {film ? (
        <button
          type="button"
          className={styles.past}
          aria-label="Skip to the table"
          onClick={() => journey.skip()}
        >
          <span className={styles.skip}>Any key to take your seat</span>
        </button>
      ) : null}
    </div>
  )
}
