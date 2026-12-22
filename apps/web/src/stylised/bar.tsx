'use client'

/**
 * The end of the carriage: a bar, and two people at it who are not in the game.
 *
 * They talk to each other and never look at the table for long. Nothing they do comes from the hand
 * being played: it is chance and the clock, and would be the same with nobody sitting down.
 */

import { useFrame } from '@react-three/fiber'
import { Fragment, type RefObject, Suspense, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BAR, HALF, plain } from './carriage'
import type { Drink, StylisedId } from './cast'
import { Character, type Clock, type Lit } from './character'
import {
  BAR_DRAW,
  BAR_SIP,
  type Beat,
  chance,
  GESTURES,
  type Keys,
  type Look,
  type Manner,
  mirroredKeys,
  type Stand,
} from './motion'

import { HeldSmoke } from './smoke'
import { OWN as VIEWERS, type Wardrobe } from './wardrobe'

interface Shape {
  /** Radius and height up one side, in centimetres. */
  side: readonly (readonly [number, number])[]
  /** Where the label is, as heights in centimetres. */
  label: readonly [number, number] | null
}
const SHAPES: readonly Shape[] = [
  {
    // Shouldered.
    side: [[0, 0], [3.6, 0], [3.7, 1], [3.7, 13], [3.2, 15], [1.4, 17], [1.3, 21], [1.6, 21.2], [1.6, 22.4], [0, 22.4]],
    label: [4, 10.5],
  },
  {
    // Square and squat, with a stopper.
    side: [[0, 0], [4.6, 0], [4.7, 1], [4.6, 9], [3.6, 11], [1.5, 12], [1.4, 14.2], [2.4, 14.4], [2.6, 17], [0, 18]],
    label: null,
  },
  {
    // Sloping.
    side: [[0, 0], [3.9, 0], [4.0, 1], [3.9, 10], [2.8, 14], [1.4, 18], [1.3, 21.5], [1.6, 21.6], [1.6, 23], [0, 23]],
    label: [3, 8],
  },
  {
    // Tall and thin.
    side: [[0, 0], [2.8, 0], [2.9, 1], [2.9, 15], [1.3, 18], [1.2, 22], [1.5, 22.2], [1.5, 23.4], [0, 23.4]],
    label: [6, 12],
  },
] // biome-ignore format: a bottle a line

const GLASS = [
  '#b4581a',
  '#7c2f12',
  '#3c6b34',
  '#c98a2e',
  '#5d1a1e',
  '#8fa7a0',
  '#2d5560',
  '#a3431c',
]

/** Every bottle on the shelves, lit from behind by what is painted on them: one draw. */
function bottles(): THREE.BufferGeometry {
  const all: THREE.BufferGeometry[] = []
  const [glass, paper] = [new THREE.Color(), new THREE.Color('#d8c49a')]
  let n = 0
  for (const [row, y] of BAR.shelves.entries())
    for (let z = BAR.from + 0.1; z < BAR.to - 0.07; z += 0.088 + 0.03 * chance(31, n)) {
      n++
      // Gaps, where somebody has had the last of it.
      if (chance(32, n) < 0.1) continue
      const shape = SHAPES[Math.floor(chance(33, n) * SHAPES.length)] as Shape
      const size = row === BAR.shelves.length - 1 ? 0.72 : 0.92
      const geometry = new THREE.LatheGeometry(
        shape.side.map(([r, h]) => new THREE.Vector2((r * size) / 100, (h * size) / 100)),
        10,
      )
      const at = geometry.getAttribute('position')
      const normal = geometry.getAttribute('normal')
      const colour = new Float32Array(at.count * 3)
      glass.set(GLASS[Math.floor(chance(34, n) * GLASS.length)] ?? '#b4581a')
      const full = 5 + 9 * chance(35, n)
      for (let i = 0; i < at.count; i++) {
        const h = (at.getY(i) * 100) / size
        const label = shape.label !== null && h >= shape.label[0] && h <= shape.label[1]
        // Brightest at the rims, where the light behind comes round the glass, and where there is
        // still something in it.
        const rim = 1 - Math.abs(normal.getX(i))
        const lit = label ? 0.26 + 0.1 * rim : (h < full ? 0.95 : 0.4) * (0.3 + 0.95 * rim ** 2)
        const c = label ? paper : glass
        colour.set([c.r * lit, c.g * lit, c.b * lit], i * 3)
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3))
      geometry.deleteAttribute('uv')
      all.push(plain(geometry).translate(HALF - 0.095 + 0.03 * (chance(36, n) - 0.5), y + 0.011, z))
    }
  return mergeGeometries(all)
}

/** The wall behind the bottles, washed with light from under each shelf. */
function glow(): THREE.BufferGeometry {
  const [low, high] = [BAR.top, BAR.head]
  const geometry = new THREE.PlaneGeometry(BAR.to - BAR.from, high - low, 1, 48)
  const at = geometry.getAttribute('position')
  const colour = new Float32Array(at.count * 3)
  const amber = new THREE.Color('#ff9a3d')
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i) + (low + high) / 2
    const over = [...BAR.shelves, high].find((shelf) => shelf > y) ?? high
    const lit = 0.08 + 0.48 * Math.exp(-(over - y) / 0.07)
    colour.set([amber.r * lit, amber.g * lit, amber.b * lit], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  return geometry
    .rotateY(-Math.PI / 2)
    .translate(HALF - 0.004, (low + high) / 2, (BAR.from + BAR.to) / 2)
}

interface Patron {
  id: StylisedId
  at: readonly [number, number, number]
  facing: number
  /** To the other's face, from straight ahead. */
  to: number
  manner: Manner
  worn: Wardrobe
  carries: Drink | 'cigar'
  /** What the free hand does while its owner talks. */
  talk: Keys
  /** What the full hand is for. */
  has: Keys
}

const idle = { tempo: 0.92, habits: [], habitEvery: 1e6 }
/** Face to face with an elbow's room between them, the bar at one's left and the other's right. */
export const PATRONS: readonly Patron[] = [
  {
    id: 'quinn',
    at: [2.16, 0, -1.5],
    facing: 0.12,
    to: -4,
    manner: { ...idle, seed: 21, size: 0.8, posture: { smileR: 0.12, smileL: 0.1, tilt: 2 }, blinkEvery: 3.7, breath: 4.6, stance: 'smoker' },
    worn: { ...VIEWERS.quinn, jacket: 3, hair: 0, skin: 1 },
    carries: 'cigar',
    talk: mirroredKeys(GESTURES.chat),
    has: BAR_DRAW,
  },
  {
    id: 'avery',
    at: [2.3, 0, -0.5],
    facing: Math.PI - 0.1,
    to: 6,
    manner: { ...idle, seed: 22, size: 0.75, posture: { smileL: 0.1, tilt: -2 }, blinkEvery: 4.4, breath: 5.1, stance: 'drinker' },
    worn: { ...VIEWERS.avery, cut: 'slick', jacket: 4, hair: 5, skin: 3 },
    carries: 'tumbler',
    talk: mirroredKeys(GESTURES.chat),
    has: BAR_SIP,
  },
] // biome-ignore format: a person a few lines

const STANDING: readonly Stand[] = [{ up: -1e6, down: Number.POSITIVE_INFINITY }]
/** One turn of the talk: somebody says something, and the other hears it, answers or drinks to it. */
const TURN = 4.6
/** How many turns are laid out at once, and kept from before so that nothing under way is lost. */
const STRETCH = 8

/** What both of them do over a stretch of the evening. */
export function talkAt(stretch: number): { beats: Beat[]; looks: Look[] }[] {
  const both: { beats: Beat[]; looks: Look[] }[] = PATRONS.map(({ to }) => ({
    beats: [],
    looks: [{ at: -1e6, yaw: to, pitch: 0 }],
  }))
  const from = (stretch - 1) * STRETCH
  for (let n = from; n < from + 3 * STRETCH; n++) {
    const at = n * TURN + 0.9 * chance(71, n)
    const speaks = chance(72, n) < 0.5 ? 0 : 1
    PATRONS.forEach(({ talk, has, to }, who) => {
      const { beats, looks } = both[who] as (typeof both)[number]
      const luck = chance(73 + who, n)
      if (who === speaks) {
        beats.push({ at, gesture: 'chat', keys: talk })
        if (luck < 0.3) beats.push({ at: at + 2.4, gesture: 'nod' })
        // The eyes go off to find a word, and come back with it.
        looks.push({ at: at + 0.2, yaw: to + (luck < 0.5 ? -16 : 12), pitch: 5 })
        looks.push({ at: at + 1.1, yaw: to, pitch: 0 })
      } else if (luck < 0.46) beats.push({ at: at + 0.4, gesture: 'sip', keys: has })
      else if (luck < 0.66) beats.push({ at: at + 1.7, gesture: 'laugh' })
      else beats.push({ at: at + 0.5, gesture: 'listen' })
      // Once in a while something at the table is worth a glance.
      if (who !== speaks && luck > 0.88) {
        looks.push({ at: at + 2.6, yaw: who === 0 ? -34 : 34, pitch: 6 })
        looks.push({ at: at + 4.1, yaw: to, pitch: 0 })
      }
    })
  }
  return both
}

/** How far into the draw the breath is let go. */
const LETS_GO = 2.6
/** Seconds since the last breath of smoke began, by the clock the beats are on. */
export function breathing(beats: readonly Beat[], tempo: number, t: number): number {
  const last = beats.findLast((beat) => beat.keys === BAR_DRAW && beat.at + LETS_GO / tempo <= t)
  return last === undefined ? -1 : t - last.at - LETS_GO / tempo
}

function Patrons({ clock }: { clock: RefObject<Clock> }) {
  const [stretch, setStretch] = useState(0)
  useFrame(() => {
    const now = Math.floor(clock.current.now / (STRETCH * TURN))
    if (now !== stretch) setStretch(now)
  })
  const talk = useMemo(() => talkAt(stretch), [stretch])
  const lit = useMemo<Lit>(() => ({ at: new THREE.Vector3(), mouth: new THREE.Vector3() }), [])
  return PATRONS.map((who, i) => (
    <Fragment key={who.id}>
      <Character
        id={who.id}
        position={who.at}
        facing={who.facing}
        clock={clock}
        beats={talk[i]?.beats ?? []}
        looks={talk[i]?.looks ?? []}
        stands={STANDING}
        manner={who.manner}
        worn={who.worn}
        upright
        carries={who.carries}
        lit={who.carries === 'cigar' ? lit : undefined}
      />
      {who.carries === 'cigar' ? (
        <HeldSmoke
          lit={lit}
          clock={clock}
          facing={who.facing + 0.5}
          since={(t) => breathing(talk[i]?.beats ?? [], who.manner.tempo, t)}
        />
      ) : null}
    </Fragment>
  ))
}

export function Bar({ clock, empty }: { clock: RefObject<Clock>; empty?: boolean | undefined }) {
  const made = useMemo(() => ({ bottles: bottles(), glow: glow() }), [])
  useEffect(
    () => () => {
      made.bottles.dispose()
      made.glow.dispose()
    },
    [made],
  )
  return (
    <>
      <mesh geometry={made.glow}>
        <meshBasicMaterial vertexColors />
      </mesh>
      <mesh geometry={made.bottles}>
        <meshBasicMaterial vertexColors />
      </mesh>
      {empty ? null : (
        <Suspense fallback={null}>
          <Patrons clock={clock} />
        </Suspense>
      )}
    </>
  )
}
