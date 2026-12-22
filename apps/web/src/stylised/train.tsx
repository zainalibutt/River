'use client'

import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Bar } from './bar'
import {
  buildCarriage,
  buildChair,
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
import { FACE, LAMP } from './light'
import { litThroughGlass, moonAt, OUTSIDE, POSTS, passingAt } from './outside'
import { FELT } from './rig'
import { Smoke } from './smoke'
import { HERO, HERO_AT, SEATS } from './stage'
import {
  carpetTexture,
  countryMaterial,
  feltTexture,
  haloTexture,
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
function Chairs({
  clock,
  back,
  trim,
}: {
  clock: RefObject<Clock>
  back: ((place: number, t: number) => number) | undefined
  trim: THREE.Texture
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
  useFrame(() => {
    // The viewer's own is the last of them.
    const chairs = [...SEATS, { index: HERO, ...HERO_AT }]
    chairs.forEach((seat, i) => {
      const off = (back?.(seat.index, clock.current.now) ?? 0) * PUSHED
      at.position.set(seat.x - Math.sin(seat.facing) * off, 0, seat.z - Math.cos(seat.facing) * off)
      at.rotation.y = seat.facing
      at.updateMatrix()
      for (const mesh of meshes.current) mesh?.setMatrixAt(i, at.matrix)
    })
    for (const mesh of meshes.current) if (mesh !== null) mesh.instanceMatrix.needsUpdate = true
  })
  return (['velvet', 'trim', 'brass'] as const).map((surface, i) => (
    <instancedMesh
      key={surface}
      ref={(mesh) => {
        meshes.current[i] = mesh
      }}
      args={[parts[surface], undefined, SEATS.length + 1]}
      receiveShadow={surface !== 'brass'}
      frustumCulled={false}
    >
      {surface === 'velvet' ? (
        velvet
      ) : surface === 'brass' ? (
        brass
      ) : (
        <meshStandardMaterial map={trim} roughness={0.32} side={THREE.DoubleSide} />
      )}
    </instancedMesh>
  ))
}

/** The Night Train: a private card carriage crossing open country in the small hours. */

const SCONCES: readonly (readonly [number, number, number])[] = [
  [-1.025, 1.52, FAR + 0.14],
  [1.025, 1.52, FAR + 0.14],
  [-1.025, 1.52, NEAR - 0.14],
  [1.025, 1.52, NEAR - 0.14],
  [-HALF + 0.14, 1.6, -0.95],
  [-HALF + 0.14, 1.6, 0.75],
  [HALF - 0.14, 1.6, 1.0],
]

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
          <mesh geometry={made.canopy}>
            <meshStandardMaterial
              color="#1f5a4a"
              emissive="#ffb061"
              emissiveIntensity={0.17}
              flatShading
              side={THREE.DoubleSide}
              roughness={0.25}
            />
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
  useFrame(() => {
    const dim = mood?.current.dim ?? 0
    room.current?.traverse((node) => {
      const light = node as THREE.Light
      if (!light.isLight) return
      light.userData.base ??= light.intensity
      light.intensity = light.userData.base * (1 - 0.62 * dim)
    })
    scene.environmentIntensity = 1 - 0.5 * dim
    FACE.value = 1 - 0.25 * dim
    LAMP.value.set(0, 1.42, 0)
  })
  return room
}

export function Train({
  clock,
  bench,
  mood,
  back,
}: {
  clock: RefObject<Clock>
  bench?: boolean
  mood?: RefObject<Mood> | undefined
  /** How far out of the way a place's chair is at a moment, 0 to 1. */
  back?: ((place: number, t: number) => number) | undefined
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
      pane: paneTexture(),
      top: feltGeometry(),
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
        made.pane,
        made.country,
        made.top,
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
    // The far side of the room is seen through all the smoke between.
    scene.fog = new THREE.Fog('#241a1b', 2.2, 11)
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
          intensity={1.1}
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
        <hemisphereLight args={['#3a4f7c', '#4a2a1c', 0.36]} />
        <pointLight position={[0, 1.9, 2.5]} intensity={0.9} decay={1.4} color="#ffe6cc" />
        <directionalLight position={[-2.2, 2.6, -4]} intensity={2.1} color="#7ea2f0" />
        <pointLight position={[-2.5, 1.75, -1.2]} intensity={2.6} color="#ff9a4d" />
        <pointLight position={[-2.4, 1.75, 2.1]} intensity={2.2} color="#ff9a4d" />
        <pointLight position={[2.4, 1.75, 2.1]} intensity={2.2} color="#ff9a4d" />
        <pointLight position={[2.72, 2.0, -1.05]} intensity={1.5} color="#ffa04f" />
        <Lamps clock={clock} />
      </group>
      {/* The table lamp has the only shadow, soft because the lamp is long. */}
      <spotLight
        position={[0, 2.35, 0.1]}
        angle={1.12}
        penumbra={0.75}
        decay={1.6}
        intensity={11.5}
        color="#ffe0bd"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.045}
        shadow-radius={4}
        shadow-camera-near={0.4}
        shadow-camera-far={4}
      />
      {/* What the felt and the cards throw back up into a face. */}
      <pointLight position={[0, 0.98, 0.1]} intensity={1.35} decay={1.3} color="#ffe2c4" />
      <Passing clock={clock} bench={bench} />
      {!bench && <Smoke clock={clock} />}
      <Bar clock={clock} empty={bench} />

      <Chairs clock={clock} back={back} trim={made.trim} />
      <mesh geometry={parts.wood} receiveShadow>
        <meshStandardMaterial map={made.wood} roughness={0.42} onBeforeCompile={litThroughGlass} />
      </mesh>
      <mesh geometry={parts.trim} receiveShadow>
        <meshStandardMaterial map={made.trim} roughness={0.32} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={parts.brass}>{brass}</mesh>
      {parts.velvet && (
        <mesh geometry={parts.velvet} receiveShadow>
          {velvet}
        </mesh>
      )}
      <mesh geometry={parts.leather} receiveShadow>
        <meshPhysicalMaterial
          color="#331512"
          roughness={0.58}
          clearcoat={0.14}
          clearcoatRoughness={0.45}
          side={THREE.DoubleSide}
          onBeforeCompile={litThroughGlass}
        />
      </mesh>
      <mesh geometry={parts.cloth}>
        <meshStandardMaterial color="#8c7355" roughness={0.95} side={THREE.DoubleSide} />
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
          onBeforeCompile={litThroughGlass}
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
      <mesh position={[-HALF + 0.066, 1.42, -0.1]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[0.45, 0.79]} />
        <meshBasicMaterial map={made.pane} />
      </mesh>
    </group>
  )
}
