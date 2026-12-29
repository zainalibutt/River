'use client'

import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Ashes, Corners } from './ashes'
import { Bar } from './bar'
import {
  buildCarriage,
  buildChair,
  buildGlass,
  FAR,
  feltGeometry,
  HALF,
  HEAD,
  NEAR,
  plain,
  rod,
  SILL,
} from './carriage'
import type { Clock } from './character'
import { type Door, type Drawn, drawnIn } from './coming'
import { Doors } from './coming-doors'
import { Furnishings } from './furnishings'
import { coloured } from './instanced'
import { FACE, LAMP, poolTexture, SCONCES, WALLS } from './light'
import { litInTheRoom, litThroughGlass, moonAt, OUTSIDE, POSTS, passingAt } from './outside'
import { Patience, PLAYS, READS } from './patience'
import { FELT } from './rig'
import { HERO, HERO_AT, SEATS } from './stage'
import {
  carpetTexture,
  countryMaterial,
  feltTexture,
  glassMaterial,
  haloTexture,
  hideTexture,
  paneTexture,
  woodTexture,
} from './surfaces'

const velvet = (
  <meshPhysicalMaterial
    color="#360c17"
    roughness={0.88}
    sheen={0.22}
    sheenColor="#702433"
    sheenRoughness={0.45}
    side={THREE.DoubleSide}
  />
)
const brass = (
  <meshStandardMaterial color="#b9863f" metalness={1} roughness={0.3} side={THREE.DoubleSide} />
)

/** How far a chair goes back when somebody stands: clear of the backs of their knees. */
const PUSHED = 0.3

/** The chairs, three draws for all of them, each sliding back from the table as its sitter gets up. */
const LIT = new THREE.Color('#ffd9a0')

/** At no place of the big table: nobody gets up from them, and no light goes to them. */
const IN_THE_CORNER = [PLAYS, READS].map((at) => ({ ...at, index: -1 }))

function Chairs({
  clock,
  back,
  drawn,
  trim,
  warmth,
  corner,
}: {
  /** Whether there are two more of them, at the little table. */
  corner: boolean
  clock: RefObject<Clock>
  back: ((place: number, t: number) => number) | undefined
  /** Where a chair is instead, while somebody is coming to it or leaving it. */
  drawn: ((place: number, t: number) => Drawn | null) | undefined
  trim: THREE.Texture
  /** How warmly a chair is lit: 1 as it stands, more for whoever is to act, less for nobody. */
  warmth: ((place: number, t: number) => number) | undefined
}) {
  const parts = useMemo(() => buildChair(), [])
  useEffect(
    () => () => {
      for (const part of Object.values(parts)) part.dispose()
    },
    [parts],
  )
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([])
  const at = useMemo(() => new THREE.Object3D(), [])
  const tint = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    // The viewer's own is the last of them.
    const chairs = [...SEATS, { index: HERO, ...HERO_AT }, ...(corner ? IN_THE_CORNER : [])]
    chairs.forEach((seat, i) => {
      const up = back?.(seat.index, clock.current.now) ?? 0
      const off = up * PUSHED - (1 - up) * drawnIn(seat.index)
      at.position.set(seat.x - Math.sin(seat.facing) * off, 0, seat.z - Math.cos(seat.facing) * off)
      at.rotation.y = seat.facing
      const moved = drawn?.(seat.index, clock.current.now) ?? null
      if (moved !== null) {
        const [c, d] = [Math.cos(seat.facing), Math.sin(seat.facing)]
        at.position.x = seat.x + moved.side * c - moved.back * d
        at.position.z = seat.z - moved.side * d - moved.back * c
        at.rotation.y += moved.turn
      }
      at.updateMatrix()
      const warm = warmth?.(seat.index, clock.current.now) ?? 1
      tint.setRGB(1, 1, 1)
      if (warm > 1) tint.lerp(LIT, Math.min(1, warm - 1))
      tint.multiplyScalar(warm)
      for (const mesh of meshes.current) {
        mesh?.setMatrixAt(i, at.matrix)
        mesh?.setColorAt(i, tint)
      }
    })
    for (const mesh of meshes.current)
      if (mesh !== null) {
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
  })
  return (['leather', 'trim', 'brass'] as const).map((surface, i) => (
    <instancedMesh
      key={surface}
      ref={(mesh) => {
        coloured(mesh)
        meshes.current[i] = mesh
      }}
      args={[parts[surface], undefined, SEATS.length + (corner ? 3 : 1)]}
      receiveShadow={surface !== 'brass'}
      frustumCulled={false}
    >
      {surface === 'leather' ? (
        <meshPhysicalMaterial
          color="#4a1016"
          roughness={0.56}
          clearcoat={0.22}
          clearcoatRoughness={0.55}
          side={THREE.DoubleSide}
        />
      ) : surface === 'brass' ? (
        brass
      ) : (
        <meshStandardMaterial map={trim} roughness={0.32} side={THREE.DoubleSide} />
      )}
    </instancedMesh>
  ))
}

/** A small lamp behind whoever is to act, along their hair and their shoulders. It never goes out, only down. */
function TurnLamp({
  clock,
  warmth,
}: {
  clock: RefObject<Clock>
  warmth: ((place: number, t: number) => number) | undefined
}) {
  const lamp = useRef<THREE.PointLight>(null)
  useFrame(() => {
    if (lamp.current === null) return
    let most = 1
    for (const seat of [...SEATS, { index: HERO, ...HERO_AT }]) {
      const warm = warmth?.(seat.index, clock.current.now) ?? 1
      if (warm <= most) continue
      most = warm
      lamp.current.position.set(
        seat.x - Math.sin(seat.facing) * 0.42,
        1.46,
        seat.z - Math.cos(seat.facing) * 0.42,
      )
    }
    lamp.current.intensity = (most - 1) * 1.25
  })
  return <pointLight ref={lamp} intensity={0} distance={1.5} decay={1.5} color="#ffdcb2" />
}

/** The Night Train: a private card carriage crossing open country in the small hours. */

function Lamps({ clock }: { clock: RefObject<Clock> }) {
  const swing = useRef<THREE.Group>(null)
  const made = useMemo(() => {
    const brass: THREE.BufferGeometry[] = []
    const shades: THREE.BufferGeometry[] = []
    for (const [x, y, z] of SCONCES) {
      shades.push(
        plain(new THREE.CylinderGeometry(0.045, 0.085, 0.13, 10, 1, true)).translate(x, y, z),
      )
      brass.push(rod(0.008, 0.14, 'y', x, y - 0.1, z))
      brass.push(
        Math.abs(x) > 2
          ? rod(0.009, 0.12, 'x', x + Math.sign(x) * 0.06, y - 0.16, z)
          : rod(0.009, 0.12, 'z', x, y - 0.16, z + Math.sign(z) * 0.06),
      )
      brass.push(plain(new THREE.SphereGeometry(0.02, 10, 8)).translate(x, y - 0.17, z))
    }
    // The long lamp over the table: a faceted glass canopy in a brass frame.
    const canopy = new THREE.CylinderGeometry(0.24, 0.4, 0.17, 8, 1, true).scale(1.75, 1, 0.8)
    const hung = [
      plain(new THREE.TorusGeometry(0.4, 0.011, 6, 8))
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI / 8)
        .scale(1.75, 1, 0.8)
        .translate(0, -0.085, 0),
      plain(new THREE.CylinderGeometry(0.2, 0.24, 0.025, 8))
        .scale(1.75, 1, 0.8)
        .translate(0, 0.09, 0),
      rod(0.007, 0.7, 'y', -0.3, 0.44, 0),
      rod(0.007, 0.7, 'y', 0.3, 0.44, 0),
    ]
    return {
      fixed: mergeGeometries(brass),
      hung: mergeGeometries(hung),
      shades: mergeGeometries(shades),
      canopy,
      halo: haloTexture(),
    }
  }, [])
  useFrame(() => {
    const t = clock.current.now
    // The carriage rides its springs, and the lamp says so.
    swing.current?.rotation.set(
      Math.sin(t * 1.9) * 0.012 + Math.sin(t * 0.7) * 0.008,
      0,
      Math.sin(t * 1.3 + 1) * 0.01,
    )
  })
  return (
    <>
      <mesh geometry={made.fixed}>
        <meshStandardMaterial color="#b9863f" metalness={1} roughness={0.28} />
      </mesh>
      <mesh geometry={made.shades}>
        <meshStandardMaterial
          color="#e9c48c"
          emissive="#ff9a45"
          emissiveIntensity={1.5}
          side={THREE.DoubleSide}
          roughness={0.9}
        />
      </mesh>
      {SCONCES.map(([x, y, z]) => (
        <sprite key={`${x},${z}`} position={[x, y, z]} scale={[0.75, 0.75, 1]}>
          <spriteMaterial
            map={made.halo}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            transparent
            opacity={0.55}
          />
        </sprite>
      ))}
      <group position={[0, 2.78, 0]} ref={swing}>
        <group position={[0, -0.68, 0]}>
          <mesh geometry={made.hung}>
            <meshStandardMaterial color="#b9863f" metalness={1} roughness={0.25} />
          </mesh>
          {/* Green glass: nearly black from outside with a little light through it, and white within. */}
          <mesh geometry={made.canopy}>
            <meshLambertMaterial
              color="#0a3a2b"
              emissive="#1d6b45"
              emissiveIntensity={0.1}
              flatShading
            />
          </mesh>
          <mesh geometry={made.canopy}>
            <meshBasicMaterial color={[1.25, 0.74, 0.34]} side={THREE.BackSide} />
          </mesh>
          <mesh position={[0, -0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.035, 0.6, 4, 10]} />
            <meshBasicMaterial color={[3.2, 2.2, 1.25]} />
          </mesh>
        </group>
      </group>
    </>
  )
}

/**
 * A light beside the line, crossing the carriage from window to window: once in a while on open
 * country, and one after another where the train goes slowly by a row of lamps.
 */
function Passing({ clock, bench }: { clock: RefObject<Clock>; bench: boolean | undefined }) {
  const light = useRef<THREE.PointLight>(null)
  // Nothing sweeps the room for anybody who has asked for less movement.
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  useFrame(() => {
    if (light.current === null) return
    const k = ((clock.current.now + 5) % 17) / 1.5
    const post = passingAt(clock.current.now)
    const alone = k < 1 ? Math.sin(Math.PI * k) ** 2 * 2.6 : 0
    const row = post.bright * 1.5
    light.current.intensity = still ? 0 : Math.max(alone, row)
    light.current.position.x = row >= alone ? Math.max(-4, Math.min(4, post.x)) : 4 - k * 8
    // The bench has the far window somewhere else, and is for looking at people.
    OUTSIDE.passing.value.set(
      post.x,
      POSTS.up,
      FAR - POSTS.out,
      bench || still ? 0 : post.bright * 0.5,
    )
    OUTSIDE.moon.value = bench ? 0 : moonAt(clock.current.now) * 0.55
  })
  return (
    <pointLight
      ref={light}
      position={[0, 1.7, FAR + 0.35]}
      color="#ffdcae"
      intensity={0}
      distance={5}
    />
  )
}

/** The country as it looks through a carriage window on a cold night. */
function frosted(country: THREE.ShaderMaterial) {
  if (country.uniforms.frost) country.uniforms.frost.value = 1
  return country
}

/** How far the room's own lights are down, 0 to 1; the table lamp is never touched. */
export interface Mood {
  dim: number
}

/** Holds each light it is given at its own level times what the mood leaves of it. */
function useDimmer(mood: RefObject<Mood> | undefined) {
  const room = useRef<THREE.Group>(null)
  const scene = useThree((s) => s.scene)
  useFrame(({ camera }) => {
    const dim = mood?.current.dim ?? 0
    // From out on the line the room is one lit window among many, and has to look like one.
    const out = THREE.MathUtils.smoothstep(camera.position.z, NEAR, NEAR + 4)
    room.current?.traverse((node) => {
      const light = node as THREE.Light
      if (!light.isLight) return
      light.userData.base ??= light.intensity
      light.intensity =
        light.userData.base *
        (1 - 0.62 * dim) *
        (1 + (light.type === 'DirectionalLight' ? 0 : 1.6 * out))
    })
    scene.environmentIntensity = 1 - 0.5 * dim
    FACE.value = 1 - 0.25 * dim
    WALLS.value = 0.27 * (1 - 0.62 * dim) * (1 + 2.5 * out)
    LAMP.value.set(0, 1.42, 0)
  })
  return room
}

export function Train({
  clock,
  bench,
  mood,
  back,
  drawn,
  doors,
  secret,
  warmth,
}: {
  clock: RefObject<Clock>
  /** When the other train was last called, for the guests at the bar. */
  secret?: number | null | undefined
  bench?: boolean
  mood?: RefObject<Mood> | undefined
  /** How far out of the way a place's chair is at a moment, 0 to 1. */
  back?: ((place: number, t: number) => number) | undefined
  drawn?: ((place: number, t: number) => Drawn | null) | undefined
  /** How warmly each chair is lit at a moment: 1 as it stands. */
  warmth?: ((place: number, t: number) => number) | undefined
  /** How far each door is open at a moment, 0 to 1. */
  doors?: ((door: Door, t: number) => number) | undefined
}) {
  const room = useDimmer(mood)
  const made = useMemo(() => {
    const carpet = carpetTexture()
    carpet.repeat.set(9, 6)
    return {
      parts: buildCarriage(),
      wood: woodTexture('#4d3020', '#1c0d07', 3),
      trim: woodTexture('#36201a', '#120705', 11),
      carpet,
      country: frosted(countryMaterial()),
      felt: feltTexture(),
      hide: hideTexture(),
      glass: buildGlass(),
      shine: glassMaterial(),
      pane: paneTexture(),
      top: feltGeometry(),
      pool: poolTexture(),
    }
  }, [])
  useFrame(() => {
    const time = made.country.uniforms.time
    if (time !== undefined) time.value = clock.current.now
  })
  useEffect(
    () => () => {
      for (const thing of [
        made.wood,
        made.trim,
        made.carpet,
        made.felt,
        made.hide,
        made.glass,
        made.shine,
        made.pane,
        made.country,
        made.top,
        made.pool,
        ...Object.values(made.parts),
      ])
        thing.dispose()
    },
    [made],
  )
  const { parts } = made
  // A background belongs to the scene; on a group it is nothing, and corners leak the page.
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    scene.background = new THREE.Color('#05070c')
    // The far side of the room falls away into the dark.
    scene.fog = new THREE.Fog('#120c0e', 2.2, 11)
    return () => {
      scene.fog = null
    }
  }, [scene])
  return (
    // A lone player at the origin takes the viewer's own place, so the table comes to them.
    <group position={bench ? [0, 0, HERO_AT.z] : [0, 0, 0]}>
      <Environment frames={1} resolution={128}>
        <color attach="background" args={['#0b0a0d']} />
        <Lightformer
          form="rect"
          intensity={5}
          color="#ffc27c"
          position={[0, 3, 0]}
          rotation-x={Math.PI / 2}
          scale={[2.4, 0.9, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.4}
          color="#6c8fd8"
          position={[0, 1.6, -4]}
          scale={[7, 1.2, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#ff9b52"
          position={[0, 1.4, 5]}
          rotation-y={Math.PI}
          scale={[6, 1.4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.8}
          color="#ff8a45"
          position={[-5, 1.5, 0]}
          rotation-y={Math.PI / 2}
          scale={[2, 1, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.8}
          color="#ff8a45"
          position={[5, 1.5, 0]}
          rotation-y={-Math.PI / 2}
          scale={[2, 1, 1]}
        />
      </Environment>
      <group ref={room}>
        <hemisphereLight args={['#2f4474', '#3a2016', 0.26]} />
        <pointLight position={[0, 1.9, 2.5]} intensity={0.7} decay={1.4} color="#ffdcb8" />
        {/* A shade under level: from any higher it skims whatever lies flat, and red cards turn violet. */}
        <directionalLight position={[-2.2, -0.2, -4]} intensity={0.8} color="#6d95f0" />
        <pointLight position={[-2.5, 1.75, -1.2]} intensity={1.5} color="#ff9a4d" />
        <pointLight position={[-2.4, 1.75, 2.1]} intensity={1.2} color="#ff9a4d" />
        <pointLight position={[2.4, 1.75, 2.1]} intensity={1.2} color="#ff9a4d" />
        <pointLight position={[2.72, 2.0, -1.05]} intensity={1.0} color="#ffa04f" />
        <Lamps clock={clock} />
      </group>
      {/* The table lamp has the only shadow, soft because the lamp is long. */}
      <spotLight
        position={[0, 2.35, 0.1]}
        angle={1.12}
        penumbra={0.75}
        decay={1.6}
        intensity={13.5}
        color="#ffdcb2"
        map={made.pool}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.045}
        shadow-radius={4}
        shadow-camera-near={0.4}
        shadow-camera-far={5.5}
      />
      {/* What the felt and the cards throw back up into a face. */}
      <pointLight position={[0, 0.98, 0.1]} intensity={1.35} decay={1.3} color="#ffe2c4" />
      <Passing clock={clock} bench={bench} />
      {bench ? null : (
        <>
          <Ashes clock={clock} />
          <Corners />
        </>
      )}
      <Bar clock={clock} empty={bench} secret={secret} />
      {bench ? null : <Patience clock={clock} />}
      <Furnishings clock={clock} />

      <Chairs
        clock={clock}
        back={back}
        drawn={drawn}
        trim={made.trim}
        warmth={warmth}
        corner={!bench}
      />
      {bench ? null : <TurnLamp clock={clock} warmth={warmth} />}
      <mesh geometry={parts.wood} receiveShadow>
        <meshStandardMaterial map={made.wood} roughness={0.42} onBeforeCompile={litInTheRoom} />
      </mesh>
      <mesh geometry={parts.trim} receiveShadow>
        <meshStandardMaterial
          map={made.trim}
          roughness={0.32}
          side={THREE.DoubleSide}
          onBeforeCompile={litInTheRoom}
        />
      </mesh>
      <mesh geometry={parts.brass}>{brass}</mesh>
      <mesh geometry={made.glass} material={made.shine} />
      {parts.velvet && (
        <mesh geometry={parts.velvet} receiveShadow>
          {velvet}
        </mesh>
      )}
      <mesh geometry={parts.leather} receiveShadow>
        <meshPhysicalMaterial
          map={made.hide}
          color="#6e5a55"
          roughness={0.58}
          clearcoat={0.14}
          clearcoatRoughness={0.45}
          side={THREE.DoubleSide}
          onBeforeCompile={litThroughGlass}
        />
      </mesh>
      <mesh geometry={parts.cloth}>
        <meshStandardMaterial
          color="#6d5842"
          roughness={0.95}
          side={THREE.DoubleSide}
          onBeforeCompile={litInTheRoom}
        />
      </mesh>
      <mesh geometry={made.top} position={[0, FELT, 0]} receiveShadow>
        <meshStandardMaterial
          map={made.felt}
          color="#a2b7ab"
          roughness={0.96}
          onBeforeCompile={litThroughGlass}
        />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, (NEAR + FAR) / 2]}>
        <planeGeometry args={[HALF * 2, NEAR - FAR]} />
        <meshStandardMaterial
          map={made.carpet}
          color="#8d8088"
          roughness={1}
          onBeforeCompile={litInTheRoom}
        />
      </mesh>
      {[FAR - 0.05, NEAR + 0.05].map((z) => (
        <mesh
          key={z}
          userData={{ pane: z > 0 ? 'near' : 'far' }}
          material={made.country}
          position={[0, (SILL + HEAD) / 2, z]}
          rotation-y={z > 0 ? Math.PI : 0}
        >
          <planeGeometry args={[HALF * 2, HEAD - SILL + 0.2]} />
        </mesh>
      ))}
      <Doors clock={clock} open={doors} wood={made.wood} trim={made.trim} pane={made.pane} />
    </group>
  )
}
