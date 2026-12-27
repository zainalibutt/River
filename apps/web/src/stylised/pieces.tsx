'use client'

import { useFrame } from '@react-three/fiber'
import type { Card } from '@river/engine'
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Clock, Grip } from './character'
import { CHIPS, kindOf, worthAt } from './chips'
import { actsAfter, DROPS } from './coming'
import { inOrder } from './dealer-order'
import { Gloves, Pack } from './dealer-pack'
import {
  boarded,
  burnedAt,
  cappedOn,
  type Dealt,
  drawnIn,
  FLIGHT,
  inHisHand,
  pitched,
  pitchedAt,
  SIZE,
  STREET,
  streetOf,
} from './dealing'
import { drawBack, drawBlank, drawFace, FACE } from './deck'
import { columnsFor, discsAt, driven, HEIGHT, RADIUS, settledAt, smooth } from './heaps'
import type { TableState } from './live'
import { LIFTED } from './motion'
import { FELT, type Push } from './rig'
import {
  type Act,
  contact,
  drawnInAt,
  fromSeat,
  HERO,
  HERO_AT,
  MUCK,
  PLACE,
  POT,
  SEATS,
  type Spot,
  tempo,
} from './stage'

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}
const between = (t: number, from: number, to: number) =>
  ease((t - from) / Math.max(1e-6, to - from))
const mix = (a: Spot, b: Spot, k: number, lift = 0): Spot => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k + Math.sin(Math.PI * k) * lift,
  a[2] + (b[2] - a[2]) * k,
]

export interface Pile {
  amount: number
  at: Spot
  facing: number
  /** A bet on its way: who is pushing it, and how far along (0 to 1). */
  carry?: { seat: number; k: number }
  /** Standing in front of a seat: what it has behind, or what it has bet. */
  rest?: 'stack' | 'bet'
}

/** How far a hand has come down behind them, by how far along they are: it comes over the stack they leave. */
const lowered = (k: number) => smooth((k - 0.1) / 0.32)

/** Each player's right hand this frame, and the pile it has to clear. The conductor's is there too. */
export type Hands = Map<number, Grip>
export const CONDUCTOR = -1

/**
 * Every chip on the table at a moment, as piles with exact amounts.
 *
 * What a seat puts in leaves its stack when the hand closes and becomes a bet when the hand
 * lets go; until then it is its own pile on the way. So the piles always sum to what the
 * table began with, in the middle of a push as much as between hands.
 */
export function pilesAt(
  hand: readonly Act[],
  stacks: readonly number[],
  t: number,
  opening = 0,
): Pile[] {
  const behind = [...stacks]
  const bets = stacks.map(() => 0)
  let pot = opening
  const piles: Pile[] = []
  const stackAt = (seat: number) => fromSeat(seat, PLACE.stack.x, FELT, PLACE.stack.z)
  const betAt = (seat: number) => fromSeat(seat, PLACE.bet.x, FELT, PLACE.bet.z)
  for (const act of inOrder(hand)) {
    if (act.kind === 'bet' || act.kind === 'allin') {
      const { grip, release } = contact(act)
      if (t < grip) continue
      // Nobody can put in more than they have, whatever a repeated message says.
      const amount = Math.min(act.amount, behind[act.seat] ?? 0)
      if (amount <= 0) continue
      behind[act.seat] = (behind[act.seat] ?? 0) - amount
      if (t >= release) bets[act.seat] = (bets[act.seat] ?? 0) + amount
      else
        piles.push({
          amount,
          at: mix(stackAt(act.seat), betAt(act.seat), driven(t, grip, release)),
          facing: act.seat,
          carry: { seat: act.seat, k: driven(t, grip, release) },
        })
    } else if (act.kind === 'gather' && t >= act.at) {
      const k = between(t, act.at, act.at + 0.9)
      for (const [seat, amount] of bets.entries()) {
        if (amount === 0) continue
        if (k < 1) piles.push({ amount, at: mix(betAt(seat), POT, k), facing: seat })
        else pot += amount
        bets[seat] = 0
      }
    } else if (act.kind === 'win') {
      const { grip, release } = contact(act)
      if (t < grip || pot === 0) continue
      const won = Math.min(pot, act.amount ?? pot)
      const k = between(t, grip, release)
      if (k < 1) piles.push({ amount: won, at: mix(POT, stackAt(act.seat), k), facing: act.seat })
      else behind[act.seat] = (behind[act.seat] ?? 0) + won
      pot -= won
    }
  }
  for (const [seat, amount] of behind.entries())
    if (amount > 0) piles.push({ amount, at: stackAt(seat), facing: seat, rest: 'stack' })
  for (const [seat, amount] of bets.entries())
    if (amount > 0) piles.push({ amount, at: betAt(seat), facing: seat, rest: 'bet' })
  if (pot > 0) piles.push({ amount: pot, at: POT, facing: HERO })
  return piles
}

/**
 * Where a player's palms belong at a moment for the chips they are putting in: against the back of
 * them all the way, stopping just short so the chips slide the last of it on their own.
 */
export function pushAt(hand: readonly Act[], seat: number, t: number): Push | null {
  for (const act of inOrder(hand)) {
    if ((act.kind !== 'bet' && act.kind !== 'allin') || act.seat !== seat) continue
    const { grip, release } = contact(act)
    if (t <= grip - LEAD || t >= release + LEAD) continue
    const k = driven(t, grip, release)
    const hand = k - COAST * smooth((k - 0.6) / 0.4)
    return {
      x: PLACE.stack.x + (PLACE.bet.x - PLACE.stack.x) * hand,
      z: PLACE.stack.z + (PLACE.bet.z - PLACE.stack.z) * hand - RADIUS - BEHIND,
      w: t < grip ? smooth((t - grip + LEAD) / LEAD) : smooth((release + LEAD - t) / LEAD),
      both: act.kind === 'allin',
    }
  }
  return null
}

const MAX = 1600
/** How long the hand takes to come to the chips, and to come away from them. */
const LEAD = 0.26
/** How long after that it is still passing over the stack on its way home. */
const HOME = 0.45
/** The last of the way that chips slide by themselves, as a share of it. */
const COAST = 0.12
/** How tall a stack a forearm passes over with the heel of its hand on the felt beyond. */
const WRIST = 0.06
/** From the bones of a palm to the chips it is flat against. */
const BEHIND = 0.016

/** A chip with a bevelled edge and six inlays, as one small geometry with its values baked in. */
function chipGeometry(): THREE.BufferGeometry {
  const profile = [[0, 0], [0.62, 0], [0.64, -0.06], [0.92, -0.06], [1, 0.1], [1, 0.9], [0.92, 1.06], [0.64, 1.06], [0.62, 1], [0, 1]] // biome-ignore format: a profile
  const points = profile.map(([r, h]) => new THREE.Vector2((r ?? 0) * RADIUS, (h ?? 0) * HEIGHT))
  const geometry = new THREE.LatheGeometry(points, 24).toNonIndexed()
  const at = geometry.getAttribute('position')
  const shade = new Float32Array(at.count * 3)
  for (let i = 0; i < at.count; i += 3) {
    let [x, z] = [0, 0]
    for (let k = 0; k < 3; k++) {
      x += at.getX(i + k) / 3
      z += at.getZ(i + k) / 3
    }
    const r = Math.hypot(x, z) / RADIUS
    const wedge = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 24)
    const inlay = r > 0.62 && wedge % 4 === 0
    const value = inlay ? 2.6 : r < 0.6 ? 1.25 : 0.82
    for (let k = 0; k < 9; k++) shade[i * 3 + k] = value
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function Chips({
  state,
  clock,
  hands,
}: {
  state: TableState
  clock: RefObject<Clock>
  hands?: Hands
}) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const drawn = useRef<{
    over: number
    chips: THREE.InstancedMesh
    hand: readonly Act[]
    stacks: readonly number[]
    pot: number
    seats: typeof SEATS
  } | null>(null)
  const geometry = useMemo(chipGeometry, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const colours = useMemo(
    () => ({
      small: new THREE.Color(`#${CHIPS.small.colour}`),
      odd: new THREE.Color(`#${CHIPS.odd.colour}`),
      big: new THREE.Color(`#${CHIPS.big.colour}`),
    }),
    [],
  )
  const scratch = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      lean: new THREE.Quaternion(),
      axis: new THREE.Vector3(),
      p: new THREE.Vector3(),
      size: new THREE.Vector3(1, 1, 1),
      up: new THREE.Vector3(0, 1, 0),
    }),
    [],
  )
  // With their colours from the start: a pile that is given them later is built for them again, in
  // the middle of a hand. And how far they reach is only asked to sort them, and is no matter.
  useLayoutEffect(() => {
    const chips = mesh.current
    if (chips === null) return
    chips.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3)
    chips.boundingSphere ??= new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.5)
  }, [])
  useFrame(() => {
    const chips = mesh.current
    if (chips === null) return
    const now = clock.current.now
    // How tall a seat's stack stands, for a hand that has to pass over it. Only asked while one does.
    let tall: Map<number, number> | null = null
    const stack = (seat: number): number => {
      if (tall === null) {
        tall = new Map()
        const piles = pilesAt(state.hand, state.stacks, now, state.pot)
        const inPlay = piles.reduce((total, pile) => total + pile.amount, 0)
        for (const pile of piles)
          if (pile.rest === 'stack')
            tall.set(
              pile.facing,
              columnsFor(pile.amount, inPlay).reduce((top, { count }) => Math.max(top, count), 0) *
                HEIGHT,
            )
      }
      return tall.get(seat) ?? 0
    }
    if (hands !== undefined) {
      for (const grip of hands.values()) grip.under = 0
      // The hand passes over what is left of the stack, and comes down behind the chips as they
      // leave it; then back over it again on the way home.
      for (const act of state.hand) {
        if (act.kind !== 'bet' && act.kind !== 'allin') continue
        const grip = hands.get(act.seat)
        const { grip: on, release: off } = contact(act)
        if (grip === undefined || now < on - LEAD || now > off + LEAD + HOME) continue
        const over = stack(act.seat)
        // With the palm down behind the chips, the wrist still has the stack under it.
        const reaching = Math.max(0, over - WRIST)
        const clear =
          now < on
            ? over * smooth((now - on + LEAD) / LEAD)
            : now < off
              ? over + (reaching - over) * lowered(driven(now, on, off))
              : now < off + LEAD
                ? reaching + (over - reaching) * smooth((now - off) / LEAD)
                : over * smooth((off + LEAD + HOME - now) / HOME)
        grip.under = Math.max(grip.under, clear)
      }
    }
    // Chips lie still for most of a hand. They are laid out again only while one moves, or when what
    // is on the table, or how long it has been there, is not what was drawn last.
    const over = settledAt(state.hand, now)
    const last = drawn.current
    if (
      over !== null &&
      last !== null &&
      last.over === over &&
      last.chips === chips &&
      last.hand === state.hand &&
      last.stacks === state.stacks &&
      last.pot === state.pot &&
      last.seats === SEATS
    )
      return
    const { hand, stacks, pot } = state
    drawn.current = over === null ? null : { over, chips, hand, stacks, pot, seats: SEATS }
    let n = 0
    const discs = discsAt(hand, stacks, now, pot)
    const worth = worthAt(discs.reduce((sum, disc) => sum + disc.value, 0))
    for (const disc of discs) {
      if (n >= MAX) break
      scratch.p.set(disc.x, disc.y, disc.z)
      scratch.q.setFromAxisAngle(scratch.up, disc.spin)
      if (disc.tilt !== 0) {
        scratch.axis.set(Math.sin(disc.way), 0, Math.cos(disc.way))
        scratch.q.premultiply(scratch.lean.setFromAxisAngle(scratch.axis, disc.tilt))
      }
      const kind = kindOf(disc.value, worth)
      scratch.size.set(CHIPS[kind].wide, 1, CHIPS[kind].wide)
      chips.setMatrixAt(n, scratch.m.compose(scratch.p, scratch.q, scratch.size))
      chips.setColorAt(n, colours[kind])
      n++
    }
    chips.count = n
    chips.instanceMatrix.needsUpdate = true
    if (chips.instanceColor !== null) chips.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, undefined, MAX]}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      <meshStandardMaterial vertexColors roughness={0.5} metalness={0} envMapIntensity={0.5} />
    </instancedMesh>
  )
}

const CARD = { w: 0.07, l: 0.0978, t: 0.0009, r: 0.0045 }

/** A card with round corners, real thickness and a morph that curls its near edge up. */
function cardGeometry(): THREE.BufferGeometry {
  const { w, l, t, r } = CARD
  const rows = 12
  const inset = (y: number) => {
    const d = Math.max(0, Math.abs(y) - (l / 2 - r))
    return r - Math.sqrt(Math.max(0, r * r - d * d))
  }
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const groups: [number, number][] = []
  const cuts = [-l / 2, -l / 2 + r * 0.3, -l / 2 + r]
  for (let i = 1; i < rows; i++) cuts.push(-l / 2 + r + ((l - 2 * r) * i) / rows)
  cuts.push(l / 2 - r, l / 2 - r * 0.3, l / 2)
  const sheet = (y: number, up: boolean) => {
    const base = position.length / 3
    const start = index.length
    for (const z of cuts) {
      const half = w / 2 - inset(z)
      for (const x of [-half, half]) {
        position.push(x, y, z)
        uv.push(up ? x / w + 0.5 : 0.5 - x / w, 0.5 - z / l)
      }
    }
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = base + i * 2
      if (up) index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
      else index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    groups.push([start, index.length - start])
  }
  sheet(t, true)
  sheet(0, false)
  const start = index.length
  for (const side of [-1, 1]) {
    const base = position.length / 3
    for (const z of cuts) {
      const x = side * (w / 2 - inset(z))
      position.push(x, 0, z, x, t, z)
      uv.push(0.02, 0.02, 0.02, 0.02)
    }
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = base + i * 2
      if (side > 0) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      else index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  groups.push([start, index.length - start])
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  groups.forEach(([from, count], i) => {
    geometry.addGroup(from, count, i)
  })
  // The far half stays flat under a fingertip; the near edge rolls up toward its owner.
  const bent = position.slice()
  for (let i = 0; i < bent.length; i += 3) {
    const along = Math.max(0, (position[i + 2] ?? 0) / l + 0.22) / 0.72
    bent[i + 1] = (position[i + 1] ?? 0) + along ** 2 * 0.034
    bent[i + 2] = (position[i + 2] ?? 0) - along ** 2 * 0.011
  }
  // And stood right up, bent across near its far end: only whoever sits behind it sees the face.
  const stood = position.slice()
  const [hinge, curl, angle] = [-l / 2 + l * 0.2, l * 0.26, 1.62]
  const radius = curl / angle
  for (let i = 0; i < stood.length; i += 3) {
    const [y, z] = [position[i + 1] ?? 0, position[i + 2] ?? 0]
    const along = z - hinge
    if (along <= 0) continue
    const a = Math.min(1, along / curl) * angle
    const past = Math.max(0, along - curl)
    stood[i + 1] = radius * (1 - Math.cos(a)) + past * Math.sin(a) + y * Math.cos(a)
    stood[i + 2] = hinge + radius * Math.sin(a) + past * Math.cos(a) - y * Math.sin(a)
  }
  // Sprung: the ends stay where they are and the middle stands off the felt.
  const bowed = position.slice()
  for (let i = 0; i < bowed.length; i += 3) {
    const along = (2 * (position[i + 2] ?? 0)) / l
    bowed[i + 1] = (position[i + 1] ?? 0) + (1 - along * along) * 0.009
    bowed[i + 2] = (position[i + 2] ?? 0) * 0.985
  }
  geometry.morphAttributes.position = [
    new THREE.Float32BufferAttribute(bent, 3),
    new THREE.Float32BufferAttribute(stood, 3),
    new THREE.Float32BufferAttribute(bowed, 3),
  ]
  geometry.computeVertexNormals()
  // Lit as it now stands, not as it lay.
  geometry.morphAttributes.normal = [bent, stood, bowed].map((shape) => {
    const as = new THREE.BufferGeometry()
    as.setAttribute('position', new THREE.Float32BufferAttribute(shape, 3))
    as.setIndex(index)
    as.computeVertexNormals()
    return as.getAttribute('normal') as THREE.BufferAttribute
  })
  return geometry
}

/** River's card back: wine, with a fine brass lattice and a framed border. */
/** One side of a card, printed. */
function printed(draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = FACE.w
  canvas.height = FACE.h
  const g = canvas.getContext('2d')
  if (g !== null) draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 16
  return texture
}

let woven: THREE.CanvasTexture | null = null
/** The weave pressed into good card stock, which breaks up the lamp's reflection. */
function linen(): THREE.CanvasTexture {
  if (woven !== null) return woven
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')
  if (g !== null) {
    g.fillStyle = '#808080'
    g.fillRect(0, 0, 64, 64)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#a8a8a8' : '#585858'
        g.fillRect(x * 8 + 1, y * 8 + 1, 6, 6)
      }
  }
  woven = new THREE.CanvasTexture(canvas)
  woven.wrapS = woven.wrapT = THREE.RepeatWrapping
  woven.repeat.set(14, 20)
  woven.anisotropy = 8
  return woven
}
const STOCK = { roughness: 0.46, envMapIntensity: 0.3, bumpScale: 0.25 }

/** For drawing only. A ten may come written either way, and the deck knows it as T. */
export const parse = (code: string): Card =>
  ({ rank: code.slice(0, -1).replace('10', 'T'), suit: code.slice(-1) }) as unknown as Card

interface CardState {
  at: Spot
  yaw: number
  /** Half turns about the long edge: 0 face down, 1 face up. */
  flip: number
  peel: number
  /** How far it is sprung, and how far it leans, as somebody dealt it. */
  bow?: number | undefined
  tip?: readonly [number, number] | undefined
  /** The whole of the way it is turned, and its size, while somebody dealing it says so. */
  way?: Dealt['way'] | undefined
  size?: number | undefined
  /** The viewer's own, stood up on their far edge for the viewer alone to read. */
  raised?: number
  shown: boolean
  /** In somebody's fingers: how far along (0 to 1), and where the two cards' middle would lie. */
  held?: { seat: number; k: number; middle: Spot } | undefined
}

/** A card the conductor is dealing, as the table draws it. */
const his = (card: Dealt | null, shown: boolean): CardState | null =>
  card === null ? null : { ...card, peel: 0, shown }

export function holeAt(
  hand: readonly Act[],
  seat: number,
  which: number,
  t: number,
  facing: number,
  own = true,
): CardState | null {
  const deal = hand.find((act) => act.kind === 'deal')
  if (deal === undefined || deal.kind !== 'deal') return null
  if (deal.places !== undefined && !deal.places.includes(seat)) return null
  const leaves = deal.at + pitchedAt(seat, which)
  if (t < leaves) return his(inHisHand(deal, seat, which, t), false)
  const home = fromSeat(
    seat,
    PLACE.cards.x + (which - 0.5) * 0.03,
    FELT + 0.0008 + which * 0.0012,
    PLACE.cards.z + which * 0.006,
  )
  const thrown = pitched(
    home,
    facing + Math.PI + (which ? 0.1 : -0.06),
    t - leaves,
    seat,
    seat === HERO ? SIZE.own : SIZE.hole,
  )
  const state: CardState = { ...thrown, peel: 0, shown: false }
  for (const act of inOrder(hand)) {
    if (!('seat' in act) || act.seat !== seat) continue
    if (act.kind === 'look') {
      // Nobody lifts a card that is still on its way to them.
      const from = Math.max(act.at, leaves + FLIGHT - LIFTED.from)
      const lowers = Math.max(act.until, from + LIFTED.up)
      const up =
        between(t, from + LIFTED.from, from + LIFTED.up) *
        (t < lowers ? 1 : 1 - between(t, lowers, lowers + LIFTED.down))
      if (up <= 0) continue
      // Slid apart as they come up, so both corners can be read at once.
      const apart = fromSeat(seat, PLACE.cards.x + (which - 0.5) * 0.075, home[1], PLACE.cards.z)
      state.at = mix(state.at, apart, up)
      state.yaw += (facing + Math.PI + (which ? 0.05 : -0.05) - state.yaw) * up
      state.raised = up
      state.shown = own
    } else if (act.kind === 'fold') {
      const { grip, release } = contact(act)
      const under = hand.filter((other) => other.kind === 'fold' && other.at < act.at).length
      const off = fromSeat(seat, 0.02, FELT + 0.004, 0.75)
      const carried = between(t, grip, release)
      // Slowed by the felt alone, and the second a little sooner than the first: they part as they go.
      const slide = 1 - (1 - Math.min(1, Math.max(0, (t - release) / (which ? 0.5 : 0.58)))) ** 2
      const pile: Spot = [
        MUCK[0] + ((seat * 7 + which * 3) % 5) * 0.008,
        // On the cards thrown in before them, not at a height their chair number gives them.
        FELT + 0.001 + (under * 2 + which) * 0.0012,
        MUCK[2] + ((seat * 5 + which) % 4) * 0.007,
      ]
      if (t >= grip)
        state.at = t < release ? mix(state.at, off, carried, 0.012) : mix(off, pile, slide)
      if (t >= grip && t < release)
        state.held = {
          seat,
          k: (t - grip) / (release - grip),
          middle: mix(fromSeat(seat, PLACE.cards.x, FELT, PLACE.cards.z), off, carried),
        }
      state.yaw += slide * (2.2 + seat * 0.3 + which)
      if (t >= grip && slide < 1)
        state.bow =
          0.6 *
          Math.sin((Math.PI / 2) * Math.min(1, (t - grip) / (release - grip))) *
          (1 - slide) ** 1.5
    } else if (act.kind === 'reveal') {
      const { grip, release } = contact(act)
      if (t <= grip) continue
      const k = between(t, grip, release + 0.1)
      const open = fromSeat(seat, PLACE.cards.x + 0.06 + (0.5 - which) * 0.092, FELT + 0.001, 0.72)
      state.at = mix(home, open, k, 0.05)
      if (k < 1)
        state.held = {
          seat,
          k: (t - grip) / (release + 0.1 - grip),
          middle: mix(
            fromSeat(seat, PLACE.cards.x, FELT, PLACE.cards.z),
            fromSeat(seat, PLACE.cards.x + 0.06, FELT, 0.72),
            k,
            0.05,
          ),
        }
      state.flip = k
      // Turned over and round in one move, so they read the right way up from the viewer's chair.
      const upright = seat === HERO ? Math.PI : 0
      state.yaw += Math.atan2(Math.sin(upright - state.yaw), Math.cos(upright - state.yaw)) * k
      state.shown = t > grip
    } else if (act.kind === 'mood' && act.gesture === 'peek') {
      // The corner turns up with the fingers that turn it, however quick this player is.
      const since = (t - act.at) * tempo(seat)
      // Whoever has to act in the middle of it lets go of the corner first.
      const next = ((actsAfter(hand, seat, act.at) ?? Infinity) - act.at) * tempo(seat)
      state.peel = Math.max(
        state.peel,
        between(since, 0.55, 0.85) *
          (1 - between(since, 1.75, 2.05)) *
          (next < 9 ? 1 - between(since, next, next + DROPS) : 1),
      )
    }
  }
  return state
}

export function boardAt(hand: readonly Act[], i: number, t: number): CardState | null {
  const act = hand.find((a) => a.kind === 'board' && i >= a.from && i < a.from + a.count)
  if (act === undefined || act.kind !== 'board') return null
  // Nothing is on it that anybody could see, over his hand or under it, until he begins to turn it.
  return his(boarded(hand, act, i, t), t >= act.at + STREET[streetOf(act.from)].turn)
}

/** The same card with some light of its own. */
function lamplit(face: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const made = face.clone()
  made.emissive = new THREE.Color('#fff1dc')
  made.emissiveMap = made.map
  made.emissiveIntensity = 0.42
  return made
}

/** The viewer's own two, in the shade of their own hands: enough light of their own to be read there. */
const read = new Map<string, THREE.MeshStandardMaterial>()
function ownFace(code: string | undefined, blank: THREE.Material): THREE.Material {
  if (code === undefined) return blank
  let made = read.get(code)
  if (made === undefined) {
    made = lamplit(faceOf(code, blank) as THREE.MeshStandardMaterial)
    read.set(code, made)
  }
  return made
}

const faces = new Map<string, THREE.MeshStandardMaterial>()
/** One material a card for the life of the page: there are only fifty-two. */
function faceOf(code: string | undefined, back: THREE.Material): THREE.Material {
  if (code === undefined) return back
  const made =
    faces.get(code) ??
    new THREE.MeshStandardMaterial({
      ...STOCK,
      map: printed((g) => drawFace(g, parse(code))),
      bumpMap: linen(),
      color: '#c4bfb6',
    })
  faces.set(code, made)
  return made
}

export function Cards({
  state,
  clock,
  hands,
}: {
  state: TableState
  clock: RefObject<Clock>
  hands?: Hands
}) {
  const latest = useRef(state)
  latest.current = state
  const group = useRef<THREE.Group>(null)
  const geometry = useMemo(cardGeometry, [])
  const made = useMemo(() => {
    const back = new THREE.MeshStandardMaterial({
      ...STOCK,
      map: printed(drawBack),
      bumpMap: linen(),
      color: '#d2cdc5',
    })
    const blank = new THREE.MeshStandardMaterial({
      ...STOCK,
      map: printed(drawBlank),
      bumpMap: linen(),
      color: '#c4bfb6',
    })
    const edge = new THREE.MeshStandardMaterial({ color: '#efe7d8', roughness: 0.7 })
    // Never dealt and never seen. A face the viewer reads is lit in a way nothing else is, and this
    // has the graphics card ready for it before there is a card to read.
    const lit = lamplit(blank)
    const ready = new THREE.Mesh(geometry, [lit, lit, edge])
    ready.visible = false
    ready.castShadow = ready.receiveShadow = true
    const cards: {
      mesh: THREE.Mesh
      state: (t: number) => CardState | null
      face: () => string | undefined
      scale: number
    }[] = []
    const add = (
      state: (t: number) => CardState | null,
      face: () => string | undefined,
      scale: number,
    ) => {
      const mesh = new THREE.Mesh(geometry, [back, back, edge])
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.scale.setScalar(scale)
      cards.push({ mesh, state, face, scale })
    }
    for (const [seat, facing] of [
      ...SEATS.map((chair) => [chair.index, chair.facing] as const),
      [HERO, HERO_AT.facing] as const,
    ])
      for (const which of [0, 1] as const)
        add(
          (t) =>
            holeAt(latest.current.hand, seat, which, t, facing, latest.current.faces.own !== null),
          () =>
            // The first of the viewer's two is the one on their left, as it is wherever else they are shown.
            (seat === HERO ? latest.current.faces.own : undefined)?.[1 - which] ??
            latest.current.faces.shown[seat]?.[which],
          seat === HERO ? SIZE.own : SIZE.hole,
        )
    for (let i = 0; i < 5; i++)
      add(
        (t) => boardAt(latest.current.hand, i, t),
        () => latest.current.faces.board[i],
        SIZE.board,
      )
    for (let n = 0; n < 3; n++)
      add(
        (t) => his(burnedAt(latest.current.hand, n, t), false),
        () => undefined,
        SIZE.burned,
      )
    return { cards, back, blank, edge, lit, ready }
  }, [geometry])
  useEffect(
    () => () => {
      geometry.dispose()
      for (const side of [made.back, made.blank]) {
        side.map?.dispose()
        side.dispose()
      }
      made.edge.dispose()
      made.lit.dispose()
    },
    [geometry, made],
  )
  useLayoutEffect(() => {
    const parent = group.current
    if (parent === null) return
    for (const card of made.cards) parent.add(card.mesh)
    parent.add(made.ready)
    return () => {
      for (const card of made.cards) parent.remove(card.mesh)
      parent.remove(made.ready)
    }
  }, [made])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const long = useMemo(() => new THREE.Vector3(0, 0, 1), [])
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const drawn = useRef<{ hand: readonly Act[]; at: number | null; onto: number | null }>({
    hand: [],
    at: null,
    onto: null,
  })
  useFrame(() => {
    const { hand } = latest.current
    if (drawn.current.hand !== hand)
      drawn.current = { hand, at: drawnInAt(inOrder(hand)), onto: cappedOn(hand) }
    const since = drawn.current.at === null ? -1 : clock.current.now - drawn.current.at
    let lying = 0
    for (const { mesh, state, face, scale } of made.cards) {
      let s = state(clock.current.now)
      if (s !== null && since > 0) {
        // The hand is over: in they come, to be shuffled with the rest.
        const back = drawnIn(s, lying++, since, s.size ?? scale, drawn.current.onto)
        s = back === null ? null : { ...s, ...back, raised: 0 }
      }
      mesh.visible = s !== null
      if (s === null) continue
      mesh.scale.setScalar(s.size ?? scale)
      const grip = s.held === undefined ? undefined : hands?.get(s.held.seat)
      if (s.held !== undefined && grip !== undefined) {
        // Cards in the fingers go where the fingers go, and come down where the table says.
        const { k, middle } = s.held
        const w = smooth(Math.min(1, k / 0.2, (1 - k) / 0.25))
        const lift = Math.max(0, grip.pinch.y - 0.008 - middle[1])
        s.at = [
          s.at[0] + (grip.pinch.x - middle[0]) * w,
          s.at[1] + lift * w,
          s.at[2] + (grip.pinch.z - middle[2]) * w,
        ]
      }
      // Flat on the felt a card is too thin for its own shadow, which only frays its edge.
      mesh.castShadow = s.at[1] > FELT + 0.006 || s.peel > 0.02 || (s.flip > 0.01 && s.flip < 0.99)
      mesh.position.set(
        s.at[0],
        s.at[1] +
          Math.sin(Math.PI * s.flip) * CARD.w * 0.5 * mesh.scale.x +
          s.flip * CARD.t * mesh.scale.x +
          // Leaning, it stands on its lower edge; face up and sprung, on its middle's ends.
          (Math.abs(s.tip?.[0] ?? 0) * CARD.l + Math.abs(s.tip?.[1] ?? 0) * CARD.w) *
            0.55 *
            mesh.scale.x,
        s.at[2],
      )
      mesh.quaternion.setFromAxisAngle(up, s.yaw)
      if (s.tip !== undefined)
        mesh.quaternion.premultiply(q.setFromEuler(LEAN.set(s.tip[0], 0, s.tip[1])))
      mesh.quaternion.multiply(q.setFromAxisAngle(long, Math.PI * s.flip))
      if (s.way !== undefined) {
        // In his fingers it is exactly where they have it.
        mesh.position.set(...s.at)
        mesh.quaternion.set(...s.way)
      }
      const materials = mesh.material as THREE.Material[]
      // A face is only ever put on a card this screen has been shown. Somebody checking theirs
      // lifts plain stock: what is on it never reached this machine, and nor does a guess at it.
      materials[1] =
        (s.raised ?? 0) > 0
          ? ownFace(s.shown ? face() : undefined, made.blank)
          : s.shown
            ? faceOf(face(), made.back)
            : made.back
      if (mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[0] = s.peel
        mesh.morphTargetInfluences[1] = s.raised ?? 0
        // Sprung upward whichever side is up.
        const over = s.flip > 0.5
        mesh.morphTargetInfluences[2] = over ? -(s.bow ?? 0) : (s.bow ?? 0)
      }
    }
  })
  return (
    <>
      <group ref={group} />
      <Pack state={state} clock={clock} back={made.back} blank={made.blank} />
      <Gloves state={state} clock={clock} />
    </>
  )
}

const LEAN = new THREE.Euler()
