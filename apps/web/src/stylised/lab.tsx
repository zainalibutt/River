'use client'

import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { companyOf } from '@/lib/seat-cast'
import { Arrival } from './arrival'
import { EVERYONE, STYLISED_CAST, type StylisedId } from './cast'
import { Character, type Clock } from './character'
import { comingsOf } from './coming'
import { DOORWAY_COMPANY, Doorway } from './doorway'
import { Dressing } from './dressing'
import { EngineTable } from './engine-table'
import { FilmCamera } from './film-camera'
import { Fitting } from './fitting'
import { spin } from './house'
import { KeepsakeLab } from './keepsake-lab'
import { Filming } from './lens'
import { PRINTED } from './light'
import { LiveTable, type TableState } from './live'
import { GESTURES, type GestureName, gestureLength } from './motion'
import { Soundtrack } from './soundtrack'
import {
  arrange,
  DEMO_BOARD,
  DEMO_HAND,
  DEMO_LENGTH,
  DEMO_OWN,
  DEMO_SHOWN,
  DEMO_STACKS,
  fromSeat,
  HERO,
  SEATS,
} from './stage'
import { NightTable } from './table'
import type { Mood } from './train'
import { Train } from './train'
import { useTrainParts } from './train-outside'
import { OWN } from './wardrobe'

/**
 * The visual workbench. Everything on it is driven by one clock that can be stopped, slowed
 * or dragged, and by the address bar, so a frame somebody is arguing about has a link:
 * ?mode=table|solo|engine&seats=6|7|9&t=12.5&view=seat&who=wren&gesture=bet&paused=1&clean=1
 * ?free=1 stands the camera where window.riverFilm says, for filming.
 * ?secret=4 has the lamp rung at four seconds, and ?tunnel=4 the train go under a hill at the same time.
 */

/** ?seats=9 sets the carriage for a nine-seat table, ?room= picks the company; the written hand still plays six of them. */
{
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const room = query.get('room')
  // ?house=nyx,midas puts them in the first chairs; ?rare=1 has her in the thread of many colours.
  spin(query.get('rare') === '1')
  const house = (query.get('house')?.split(',') ?? []) as StylisedId[]
  // ?view=doorway is the front page's picture, with a company of its own; ?view=doorway-tall is a phone's.
  if (query.get('view')?.startsWith('doorway')) arrange(DOORWAY_COMPANY.length, DOORWAY_COMPANY)
  else if (house.length > 0)
    arrange(Number(query.get('seats') ?? 7) - 1, [...house, ...companyOf(room ?? 'house')])
  else arrange(Number(query.get('seats') ?? 7) - 1, room === null ? undefined : companyOf(room))
}

type Shot = { at: [number, number, number]; aim: [number, number, number]; fov: number }
const SEAT_SHOTS: Record<string, Shot> = {}
export const SHOTS: Readonly<Record<string, Shot>> = {
  wide: { at: [1.5, 1.95, 1.95], aim: [-0.15, 0.95, -0.3], fov: 62 },
  high: { at: [0, 2.35, 1.5], aim: [0, 0.76, -0.1], fov: 52 },
  left: { at: [0.5, 1.25, 0.7], aim: [-1.2, 1.0, -0.4], fov: 44 },
  right: { at: [-0.5, 1.25, 0.7], aim: [1.2, 1.0, -0.4], fov: 44 },
  far: { at: [0, 1.22, 0.45], aim: [0, 1.06, -1.1], fov: 46 },
  own: { at: [0, 1.2, 0.95], aim: [0.02, 0.76, 0.5], fov: 34 },
  felt: { at: [0.1, 1.15, 0.75], aim: [0, 0.76, -0.05], fov: 46 },
  // The two at the bar, and what is behind them.
  bar: { at: [0.35, 1.62, 0.35], aim: [2.6, 1.32, -1.15], fov: 46 },
  patrons: { at: [1.25, 1.62, -0.3], aim: [2.3, 1.42, -1.1], fov: 40 },
}
const SOLO: Readonly<Record<string, Shot>> = {
  front: { at: [0, 1.22, 1.75], aim: [0, 0.98, 0.1], fov: 38 },
  face: { at: [0.22, 1.25, 0.85], aim: [0, 1.2, 0.02], fov: 30 },
  eyes: { at: [0.06, 1.27, 0.55], aim: [0, 1.235, 0.0], fov: 20 },
  up: { at: [0.35, 1.45, 2.3], aim: [0, 1.12, 0.1], fov: 42 },
  upside: { at: [2.1, 1.3, 0.6], aim: [0, 0.95, 0.1], fov: 46 },
  profile: { at: [0.95, 1.24, 0.09], aim: [0, 1.23, 0.07], fov: 24 },
  quarter: { at: [0.68, 1.25, 0.72], aim: [0, 1.22, 0.05], fov: 24 },
  side: { at: [1.85, 1.1, 0.35], aim: [0, 0.88, 0.25], fov: 38 },
  threequarter: { at: [1.1, 1.35, 1.35], aim: [0, 0.95, 0.12], fov: 38 },
  hands: { at: [0.35, 1.3, 0.95], aim: [-0.03, 0.82, 0.5], fov: 34 },
  drink: { at: [0.42, 1.28, 0.78], aim: [-0.1, 1.16, 0.12], fov: 32 },
  back: { at: [-0.9, 1.4, -1.5], aim: [0, 0.95, 0.1], fov: 38 },
}

interface Meter {
  fps: number
  low: number
  calls: number
  triangles: number
}

function Rail({
  clock,
  playing,
  speed,
  length,
}: {
  clock: { current: Clock }
  playing: boolean
  speed: number
  length: number
}) {
  useFrame((_, dt) => {
    if (playing)
      clock.current.now =
        (clock.current.now + Math.min(dt, 0.1) * speed) % (Number.isFinite(length) ? length : 1e9)
  }, -2)
  return null
}

/** The lab's one room: how far its lights are down, shared by the table and the camera. */
const MOOD: { current: Mood } = { current: { dim: 0 } }

function Aim({ shot }: { shot: Shot }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  useEffect(() => {
    camera.position.set(...shot.at)
    camera.fov = shot.fov
    camera.near = 0.05
    camera.lookAt(...shot.aim)
    camera.updateProjectionMatrix()
  }, [camera, shot])
  return null
}

function Gauge({ onMeter }: { onMeter: (meter: Meter) => void }) {
  const times = useRef<number[]>([])
  const last = useRef(0)
  const gl = useThree((s) => s.gl)
  useFrame((_, dt) => {
    times.current.push(dt)
    if (times.current.length > 240) times.current.shift()
    const now = performance.now()
    if (now - last.current < 500) return
    last.current = now
    const sorted = [...times.current].sort((a, b) => b - a)
    const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length
    const worst = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 100)))
    onMeter({
      fps: 1 / mean,
      low: worst.length / worst.reduce((a, b) => a + b, 0),
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
    })
  })
  return null
}

/** A close view of one seat, in that seat's own frame. */
for (const seat of SEATS) {
  SEAT_SHOTS[`s${seat.index}`] = {
    at: [...fromSeat(seat.index, -0.62, 1.32, 1.15)],
    aim: [...fromSeat(seat.index, -0.02, 0.92, 0.35)],
    fov: 44,
  }
  // Low over the felt, where a hand meets its chips.
  SEAT_SHOTS[`h${seat.index}`] = {
    at: [...fromSeat(seat.index, 0.34, 1.0, 1.12)],
    aim: [...fromSeat(seat.index, -0.1, 0.84, 0.66)],
    fov: 40,
  }
}

/** The conductor at his work: from across the table, from either side, and his hands alone. */
Object.assign(SEAT_SHOTS, {
  dealer: { at: [0.06, 1.34, 0.42], aim: [0.02, 0.98, -0.95], fov: 38 },
  dealerL: { at: [0.88, 1.3, -0.02], aim: [0.02, 0.98, -0.92], fov: 38 },
  dealerR: { at: [-0.88, 1.3, -0.02], aim: [0.02, 0.98, -0.92], fov: 38 },
  dealerH: { at: [0.1, 1.2, 0.02], aim: [0.02, 0.82, -0.68], fov: 34 },
} satisfies Record<string, Shot>)

const BENCH = { x: 0, z: 0 }

type Mode = 'table' | 'solo' | 'engine'

/** The written hand, as the scene reads it. */
const DEMO: TableState = {
  hand: DEMO_HAND,
  past: [],
  stacks: DEMO_STACKS,
  pot: 0,
  faces: { board: DEMO_BOARD, shown: DEMO_SHOWN, own: DEMO_OWN },
}
/** ?dead=1 : the same, but the first hand shown is the one the stranger comes for. */
const DEAD: TableState = {
  ...DEMO,
  faces: { ...DEMO.faces, shown: { ...DEMO.faces.shown, 3: ['As', '8s'] } },
}

/** Hands nobody wrote: the engine plays, and the scene is told as it happens. */
function EngineRoom({
  clock,
  still,
  camera,
  seed,
}: {
  clock: { current: Clock }
  still: boolean
  camera: boolean
  seed: string
}) {
  const [room] = useState(() => {
    const live = new LiveTable()
    return { live, engine: new EngineTable(live, seed) }
  })
  const [state, setState] = useState(room.live.state)
  useEffect(() => {
    Object.assign(window, { stylisedEngine: room })
  }, [room])
  useFrame(() => {
    let said = 0
    while (said < 400 && room.engine.play(clock.current.now)) said++
    if (said > 0) setState(room.live.state)
  }, -2)
  return (
    <>
      <NightTable state={state} clock={clock} mood={MOOD} />
      {camera ? <Filming hand={state.hand} clock={clock} still={still} mood={MOOD} /> : null}
    </>
  )
}

export function StylisedLab() {
  const [query] = useState(
    () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
  )
  const [mode, setMode] = useState<Mode>((query.get('mode') as Mode) ?? 'table')
  const [view, setView] = useState(query.get('view') ?? (mode === 'solo' ? 'front' : 'live'))
  const [who, setWho] = useState<StylisedId>((query.get('who') as StylisedId) ?? 'marlowe')
  const [gesture, setGesture] = useState<GestureName | ''>(
    // A name the lab does not know is no gesture, not a crash.
    (() => {
      const asked = query.get('gesture') ?? ''
      return asked in GESTURES ? (asked as GestureName) : ''
    })(),
  )
  const [playing, setPlaying] = useState(query.get('paused') !== '1')
  const [speed, setSpeed] = useState(1)
  const [wire, setWire] = useState(false)
  const [bones, setBones] = useState(false)
  const [meter, setMeter] = useState<Meter | null>(null)
  const [shown, setShown] = useState(0)
  const clock = useRef<Clock>({ now: Number(query.get('t') ?? 0) })
  const clean = query.get('clean') === '1'
  const train = useTrainParts(view === 'arrival')
  const [still, setStill] = useState(
    () =>
      query.get('still') === '1' ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches),
  )

  useEffect(() => {
    Object.assign(window, {
      stylisedLab: {
        seek: (t: number) => {
          clock.current.now = t
        },
        now: () => clock.current.now,
      },
    })
    const timer = window.setInterval(() => setShown(clock.current.now), 100)
    return () => window.clearInterval(timer)
  }, [])

  const tunnel = query.get('tunnel') === null ? null : Number(query.get('tunnel'))
  const secret = query.get('secret') === null ? null : Number(query.get('secret'))
  // ?coming=in3@0.5,out4@20 : who comes in, who goes, and when; with &still=1 they only appear and fade.
  const comings = useMemo(() => comingsOf(query.get('coming')), [query])
  const seated = [...SEATS.map(({ index }) => index), HERO].filter((place) => {
    const own = comings?.filter((one) => one.place === place) ?? []
    const last = own.findLast((one) => one.at <= shown) ?? own[0]
    return last === undefined || (last.kind === 'in') === last.at <= shown
  })
  const solo = mode === 'solo'
  const doorway = mode === 'table' && view.startsWith('doorway')
  const fitting = query.get('mode') === 'fitting' && mode !== 'table'
  // ?stand=1 : up at once, and down again at ten seconds; &beaten=1, having lost.
  const soloStands = useMemo(
    () =>
      query.get('stand') === null
        ? []
        : [
            {
              up: 0,
              down: 10,
              room: query.get('stand') === 'r' ? ('r' as const) : ('l' as const),
              beaten: query.get('beaten') !== null,
            },
          ],
    [query],
  )
  const soloBeats = useMemo(() => (gesture === '' ? [] : [{ at: 0.4, gesture }]), [gesture])
  // ?worn={"outfit":"gown"} : one of the two who can be dressed, in something else.
  const soloWorn = useMemo(() => {
    const asked = query.get('worn')
    return asked === null || (who !== 'avery' && who !== 'quinn')
      ? undefined
      : { ...OWN[who], ...JSON.parse(asked) }
  }, [query, who])
  const soloLooks = useMemo(() => [{ at: -1, yaw: 0, pitch: 6 }], [])
  const length = solo
    ? gesture === ''
      ? 30
      : 1.2 + gestureLength(gesture) / STYLISED_CAST[who].manner.tempo
    : mode === 'engine'
      ? Number.POSITIVE_INFINITY
      : DEMO_LENGTH
  const shots = solo ? SOLO : { ...SHOTS, ...SEAT_SHOTS }
  const shot = shots[view] ?? (Object.values(shots)[0] as Shot)
  const onMeter = useCallback((m: Meter) => setMeter(m), [])

  const button = (label: string, on: boolean, press: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      onClick={press}
      style={{
        background: on ? '#e0b25c' : '#1d1a1c',
        color: on ? '#1d1a1c' : '#eadfcb',
        border: '1px solid #4a3d33',
        padding: '5px 9px',
        font: '600 12px system-ui',
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
  if (query.get('mode') === 'keepsake') return <KeepsakeLab clock={clock} />
  if (fitting)
    return (
      <main style={{ position: 'fixed', inset: 0 }}>
        <Fitting onDone={() => setMode('table')} />
      </main>
    )
  return (
    <main style={{ position: 'fixed', inset: 0, background: '#07080b' }}>
      <Canvas
        shadows="percentage"
        dpr={[1, 1.5]}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          ...PRINTED,
        }}
        onCreated={(state) => Object.assign(window, { riverScene: state, riverClock: clock })}
      >
        <Rail clock={clock} playing={playing} speed={speed} length={length} />
        {solo || !(view === 'live' || view === 'arrival' || doorway) ? <Aim shot={shot} /> : null}
        {train ? <Arrival at={() => clock.current.now} train={train} /> : null}
        {mode === 'table' && view === 'live' ? (
          <>
            <Filming hand={DEMO_HAND} clock={clock} still={still} mood={MOOD} />
            <Soundtrack hand={DEMO_HAND} clock={clock} mood={MOOD} />
          </>
        ) : null}
        <Gauge onMeter={onMeter} />
        {/* The way in has no camera of the room's, and the lens comes with that. */}
        {query.get('free') === '1' || view === 'arrival' ? <FilmCamera /> : null}
        <Suspense fallback={null}>
          {solo ? <Train clock={clock} bench /> : null}
          {solo ? (
            <Character
              key={who}
              id={who}
              position={[BENCH.x, 0, BENCH.z]}
              facing={0}
              clock={clock}
              beats={soloBeats}
              stands={soloStands}
              looks={soloLooks}
              worn={soloWorn}
            />
          ) : doorway ? (
            <Doorway clock={clock} mood={MOOD} tall={view === 'doorway-tall'} secret={secret} />
          ) : mode === 'engine' ? (
            <EngineRoom
              clock={clock}
              still={still}
              camera={view === 'live'}
              seed={query.get('seed') ?? 'lab'}
            />
          ) : (
            <NightTable
              state={query.get('dead') === '1' ? DEAD : DEMO}
              clock={clock}
              mood={MOOD}
              secret={secret}
              tunnel={tunnel}
              {...(still && comings ? { occupied: seated, watched: true, still } : { comings })}
            />
          )}
          <Inspect wire={wire} bones={bones} />
        </Suspense>
      </Canvas>
      {clean || solo ? null : <Dressing turned={false} onHome={() => {}} />}
      {clean ? null : (
        <div
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: 12,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            alignItems: 'center',
            color: '#eadfcb',
            font: '12px system-ui',
          }}
        >
          {button('Table', mode === 'table', () => {
            setMode('table')
            setView('live')
          })}
          {button('Engine', mode === 'engine', () => {
            clock.current.now = 0
            setMode('engine')
            setView('live')
          })}
          {button('Solo', solo, () => {
            setMode('solo')
            setView('front')
          })}
          <span>|</span>
          {solo ? null : button('live', view === 'live', () => setView('live'))}
          {solo ? null : button('Still camera', still, () => setStill(!still))}
          {Object.keys(shots).map((name) => button(name, view === name, () => setView(name)))}
          <span>|</span>
          {button(playing ? 'Pause' : 'Play', playing, () => setPlaying(!playing))}
          {[0.25, 0.5, 1, 2].map((s) => button(`${s}x`, speed === s, () => setSpeed(s)))}
          {button('Wireframe', wire, () => setWire(!wire))}
          {button('Skeleton', bones, () => setBones(!bones))}
          <input
            aria-label="Scrub"
            type="range"
            min={0}
            max={Number.isFinite(length) ? length : 1e4}
            step={0.01}
            value={shown}
            onChange={(e) => {
              setPlaying(false)
              clock.current.now = Number(e.target.value)
            }}
            style={{ flex: '1 1 220px' }}
          />
          <span>{`${shown.toFixed(2)}s`}</span>
          {meter === null ? null : (
            <span>{`${meter.fps.toFixed(0)} fps, 1% low ${meter.low.toFixed(0)}, ${meter.calls} calls, ${(meter.triangles / 1000).toFixed(0)}k tris`}</span>
          )}
          {solo ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, width: '100%' }}>
              {EVERYONE.map((id) => button(STYLISED_CAST[id].name, who === id, () => setWho(id)))}
              <span>|</span>
              {button('Idle', gesture === '', () => setGesture(''))}
              {(Object.keys(GESTURES) as GestureName[]).map((name) =>
                button(name, gesture === name, () => {
                  clock.current.now = 0
                  setGesture(name)
                }),
              )}
            </div>
          ) : null}
        </div>
      )}
    </main>
  )
}

function Inspect({ wire, bones }: { wire: boolean; bones: boolean }) {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
        (material as THREE.MeshStandardMaterial).wireframe = wire
    })
  }, [scene, wire])
  useEffect(() => {
    if (!bones) return
    const helpers: THREE.SkeletonHelper[] = []
    scene.traverse((node) => {
      if (node.name === 'root') helpers.push(new THREE.SkeletonHelper(node))
    })
    for (const helper of helpers) {
      ;(helper.material as THREE.LineBasicMaterial).depthTest = false
      scene.add(helper)
    }
    return () => {
      for (const helper of helpers) scene.remove(helper)
    }
  }, [scene, bones])
  return null
}
