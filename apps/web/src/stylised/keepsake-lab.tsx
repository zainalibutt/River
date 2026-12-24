'use client'

import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { type RefObject, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type * as THREE from 'three'
import { ShowingKeepsake } from './ashes'
import { Character, type Clock } from './character'
import { chair, closerTo } from './director'
import { FilmCamera } from './film-camera'
import { TOUCHES } from './keepsake-acts'
import { homeOf } from './keepsake-carry'
import { useTouches } from './keepsake-play'
import { KEEPSAKES, type KeepsakeId } from './keepsakes'
import { Keepsake } from './keepsakes-shown'
import { Lens } from './lens'
import { PRINTED } from './light'
import { fromSeat, HERO, type Spot } from './stage'
import { Train } from './train'
import { OWN } from './wardrobe'

/**
 * Where the things on the rail are looked at: ?mode=keepsake&keep=mirror&cam=close and &who=quinn for
 * the other body.
 */

type Shot = { at: Spot; aim: Spot; fov: number }
function shotOf(name: string, seat: number, id: KeepsakeId): Shot {
  const home = homeOf(seat, id) ?? { x: -0.37, y: 0.814, z: 0.41 }
  const thing = fromSeat(seat, home.x, home.y + 0.05, home.z)
  const near = (dx: number, dy: number, dz: number, fov: number): Shot => ({
    at: fromSeat(seat, home.x + dx, home.y + 0.05 + dy, home.z + dz),
    aim: thing,
    fov,
  })
  const shots: Record<string, Shot> = {
    live: chair(),
    zoom: { ...chair(), aim: thing, fov: 14 },
    close: closerTo(thing),
    front: near(0.05, 0.12, -0.42, 26),
    back: near(-0.12, 0.14, 0.42, 26),
    left: near(0.42, 0.12, 0.02, 26),
    right: near(-0.42, 0.12, 0.02, 26),
    top: near(0.0, 0.42, -0.05, 26),
    hands: { at: fromSeat(seat, 0.45, 1.45, 1.05), aim: fromSeat(seat, -0.16, 0.98, 0.25), fov: 36 },
    body: { at: fromSeat(seat, -0.35, 1.42, 1.35), aim: fromSeat(seat, -0.14, 1.02, 0.15), fov: 36 },
    side: { at: fromSeat(seat, -1.1, 1.3, 0.55), aim: fromSeat(seat, -0.16, 1.0, 0.25), fov: 34 },
  } // biome-ignore format: a table
  return shots[name] ?? (shots.live as Shot)
}

function Aim({ shot }: { shot: Shot }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  useFrame(() => {
    camera.position.set(...shot.at)
    camera.fov = shot.fov
    camera.near = 0.05
    camera.far = 60
    camera.lookAt(...shot.aim)
    camera.updateProjectionMatrix()
  }, -1)
  return null
}

function Runs({ clock, playing }: { clock: RefObject<Clock>; playing: boolean }) {
  useFrame((_, dt) => {
    if (playing) clock.current.now += Math.min(dt, 0.1)
  }, -2)
  return null
}

function Exhibit({
  id,
  seat,
  clock,
  who,
  touch,
}: {
  id: KeepsakeId
  seat: number
  clock: RefObject<Clock>
  who: 'avery' | 'quinn'
  touch: string | null
}) {
  const preview = TOUCHES[id].find((name) => name.toLowerCase() === touch?.toLowerCase())
  const control = useTouches(id, seat, clock, [], () => true, preview)
  return (
    <>
      <group key={who} name="owner" ref={control.owner}>
        <Character
          id={who}
          position={fromSeat(seat, 0, 0, 0)}
          facing={Math.PI}
          clock={clock}
          beats={[]}
          looks={[{ at: -1, yaw: 0, pitch: 6 }]}
          drinkAt={null}
          worn={OWN[who]}
          onPose={control.onPose}
        />
      </group>
      <Keepsake id={id} seat={seat} clock={clock} control={control} />
    </>
  )
}

export function KeepsakeLab({ clock }: { clock: RefObject<Clock> }) {
  const [query] = useState(() => new URLSearchParams(window.location.search))
  const asked = query.get('keep') as KeepsakeId
  const id = KEEPSAKES.includes(asked) ? asked : 'mirror'
  const seat = Number(query.get('seat') ?? HERO)
  const shot = useMemo(() => shotOf(query.get('cam') ?? 'live', seat, id), [query, seat, id])
  const who = query.get('who') === 'quinn' ? 'quinn' : 'avery'
  const lens = useRef({ focus: 1.6, blur: 0 })
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') Object.assign(window, { riverClock: clock })
  }, [clock])

  return (
    <main style={{ position: 'fixed', inset: 0, background: '#07080b' }}>
      <Canvas
        shadows="percentage"
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: 'high-performance', ...PRINTED }}
        onCreated={(state) => Object.assign(window, { riverScene: state })}
      >
        <Runs clock={clock} playing={query.get('paused') !== '1'} />
        <Aim shot={shot} />
        {query.get('free') === '1' ? <FilmCamera lens={lens} /> : null}
        <Lens lens={lens} />
        <Suspense fallback={null}>
          <group name="carriage">
            <ShowingKeepsake.Provider value={true}>
              <Train clock={clock} />
            </ShowingKeepsake.Provider>
          </group>
          <Exhibit id={id} seat={seat} clock={clock} who={who} touch={query.get('touch')} />
        </Suspense>
      </Canvas>
    </main>
  )
}
