'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import { tableSound } from '@/lib/table-sound'
import { OUTSIDE, room } from './acoustics'
import { startRoom } from './ambience'
import { sendForTheme, startMusic, tenseAt, wonAt } from './ambience-track'
import { firstArrival } from './arriving'
import { bandOn, startBand } from './band'
import type { Clock } from './character'
import { journey } from './loading'
import { hall, hauntedAt } from './secret-sound'
import { due, type Hit, hushAt, lineAt, score, startTrain, stirs } from './sound'
import type { Act } from './stage'
import type { Mood } from './train'
import { sound, type Voice } from './voices'

const made = (effect: Hit['effect']): effect is `made:${Voice}` => effect.startsWith('made:')

const places = new WeakMap<AudioNode, Map<number, StereoPannerNode>>()
/** The way in for a recording made somewhere other than in front of the viewer: one for each place. */
function placed(context: AudioContext, out: AudioNode, pan: number): AudioNode {
  const place = Math.round(pan * 10) / 10
  if (place === 0) return out
  let made = places.get(out)
  if (made === undefined) {
    made = new Map()
    places.set(out, made)
  }
  let node = made.get(place)
  if (node === undefined) {
    node = context.createStereoPanner()
    node.pan.value = Math.max(-0.7, Math.min(0.7, place))
    node.connect(out)
    made.set(place, node)
  }
  return node
}

/** How loud the trio is, when it has to play: under everything. */
const RECORD = 0.6

/** Whether the viewer is in their chair. Where nothing was loaded, as in the workshop, they always were. */
const seated = () =>
  journey.marks.length === 0 || journey.progress.phase === 'in' || journey.progress.phase === 'home'

/**
 * Plays the hand's sounds as the clock passes them, in the room they are made in, and keeps the train
 * running, the room talking and the music going underneath.
 */
export function Soundtrack({
  hand,
  clock,
  mood,
}: {
  hand: readonly Act[]
  clock: RefObject<Clock>
  mood?: RefObject<Mood> | undefined
}) {
  const hits = useMemo(() => score(hand), [hand])
  const last = useRef<number | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const music = useRef<(() => void) | null>(null)
  /** When the film of the way in began, and whether it was left early. */
  const film = useRef<{ from: number | null; cut: boolean }>({ from: null, cut: false })
  const playing = useRef(hand)
  playing.current = hand

  useEffect(() => {
    // The browser starts audio only for a person: any press is that person, whatever it was meant for,
    // and one that came too soon, or a machine that has slept since, is put right by the next.
    const unlock = () => tableSound.unlock()
    if (process.env.NODE_ENV !== 'production') Object.assign(window, { riverSound: tableSound })
    window.addEventListener('pointerdown', unlock, { capture: true })
    window.addEventListener('keydown', unlock, { capture: true })
    // The room is shut off for a tab nobody is looking at. What went by meanwhile is not played to them after.
    const away = () => {
      last.current = null
      music.current?.()
    }
    document.addEventListener('visibilitychange', away)
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true })
      window.removeEventListener('keydown', unlock, { capture: true })
      document.removeEventListener('visibilitychange', away)
      stop.current?.()
      stop.current = null
    }
  }, [])

  useEffect(() => {
    const look = () => {
      const { phase, step } = journey.progress
      if (phase === 'film') film.current.from ??= performance.now()
      else {
        if (film.current.from !== null) film.current.cut = phase === 'dip'
        film.current.from = null
      }
      // Everything the room is made of has come by now, and only the drawing of it is left.
      const come = phase !== 'loading' || step === 'paint' || step === 'first'
      if (journey.marks.length > 0 && come && !tableSound.isMuted() && bandOn() && firstArrival())
        sendForTheme()
    }
    look()
    return journey.subscribe(look)
  }, [])

  useFrame(() => {
    const now = clock.current.now
    if (stop.current === null) {
      const out = tableSound.output()
      if (out !== null) {
        const quiet = () => tableSound.isMuted() || document.visibilityState === 'hidden'
        const { context, master } = out
        const outside = () => 1 - 0.9 * OUTSIDE.value
        /** How far everybody has stopped to watch: a big hand, the picture going dark for one, or the window. */
        const hush = () =>
          Math.max(
            hushAt(playing.current, clock.current.now),
            Math.min(1, 1.2 * (mood?.current.dim ?? 0)),
            hauntedAt(context.currentTime),
          )
        const under = () => (1 - 0.45 * hush()) * (1 - hauntedAt(context.currentTime))
        const track = startMusic(context, master, () => {
          const [acts, t, { from, cut }] = [playing.current, clock.current.now, film.current]
          const won = wonAt(acts, t)
          return {
            on: !quiet() && bandOn() && context.state === 'running',
            room: under(),
            film: from === null ? null : (performance.now() - from) / 1000,
            cut,
            seated: seated(),
            near: hushAt(acts, t) > 0,
            tense: tenseAt(acts, t),
            won,
            since: won === null ? 0 : t - won,
          }
        })
        music.current = track.tick
        if (process.env.NODE_ENV !== 'production')
          Object.assign(window, { riverPlaying: track.playing })
        const stops = [
          track.stop,
          startTrain(
            context,
            master,
            1,
            quiet,
            () => lineAt(clock.current.now),
            () => 1 - 0.55 * hauntedAt(context.currentTime),
          ),
          startRoom(
            context,
            master,
            quiet,
            hush,
            () => outside() * (1 - 0.7 * hauntedAt(context.currentTime)),
          ),
          // Only when there is no other music to be had.
          startBand(context, master, quiet, () =>
            track.failed() ? RECORD * under() * outside() : 0,
          ),
        ]
        // Worked out while nothing is happening, so that it is there when it is called for.
        const early = setTimeout(() => hall(context), 4000)
        stop.current = () => {
          clearTimeout(early)
          for (const end of stops) end()
          music.current = null
        }
      }
    }
    music.current?.()
    const from = last.current ?? now
    last.current = now
    const out = tableSound.output()
    const heard = out !== null && out.context.state === 'running' && !tableSound.isMuted()
    if (!heard) return
    // Out in the snow nobody hears a chair.
    const chairs = OUTSIDE.value > 0.5 ? [] : stirs(hand, from, now)
    for (const hit of [...due(hits, from, now), ...chairs]) {
      const { near } = room(out.context, out.master)
      if (!made(hit.effect))
        tableSound.play(hit.effect, hit.volume, placed(out.context, near, hit.pan))
      // As far apart as they happened, not a picture apart: a riffle has several to each.
      else
        sound(
          out.context,
          near,
          hit.effect.slice(5) as Voice,
          out.context.currentTime + hit.at - from,
          {
            volume: hit.volume,
            pan: hit.pan,
            length: hit.length,
            seed: hit.at,
          },
        )
    }
  })
  return null
}
