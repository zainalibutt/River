'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { tableSound } from '@/lib/table-sound'
import { OUTSIDE } from './acoustics'
import { BAR, FAR, HALF, SILL } from './carriage'
import { carriage } from './carriage-sound'
import { type CatPose, catCues, catPose } from './cat'
import type { Clock } from './character'
import { facet } from './fitting-extras'
import { FACE, FACE_LIGHT, LAMP } from './light'
import { type Act, catAt } from './stage'

const COAT = '#1b1a1f'
const SHIRT = '#fff0d2'
const BRASS = '#e4a743'
const INK = '#100e16'
const TAU = Math.PI * 2
const SIDES = [-1, 1] as const

/** Centimetres, nose towards +Z. Each hoop has its own joint. */
const part = <T,>(list: readonly T[], i: number) => list[i] as T
const parents: number[] = []
const joint = (parent = -1) => parents.push(parent) - 1
const head = joint()
const neck = joint()
const bib = joint()
const lids = SIDES.map(() => joint(head))
const ears = SIDES.map(() => joint(head))
const eyes = SIDES.map(() => joint(head))
const legs = Array.from({ length: 4 }, () => ({ high: joint(), low: joint(), paw: joint() }))
const spine = Array.from({ length: 11 }, () => joint())
const tail = Array.from({ length: 20 }, () => joint())

function coat() {
  const pieces: THREE.BufferGeometry[] = []
  const put = (bone: number, shape: THREE.BufferGeometry, colour: string, joints?: number[]) => {
    const gold = colour === BRASS
    const g = facet(shape, colour, gold ? 0.29 : 0.82, gold ? 0.8 : 0)
    const count = g.getAttribute('position').count
    const ids = new Uint16Array(count * 4)
    const weights = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      ids[i * 4] = joints?.[i] ?? bone
      weights[i * 4] = 1
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
    pieces.push(g)
  }
  const oval = (
    bone: number,
    colour: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    round = 8,
    rows = 4,
  ) => put(bone, new THREE.SphereGeometry(1, round, rows).scale(w, h, d).translate(x, y, z), colour)
  const sheet = (xyz: number[]) =>
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  const join = (bones: number[], sides: number, white: number) => {
    for (let i = 1; i < bones.length; i++) {
      const xyz: number[] = []
      const ids: number[] = []
      const corner = (ring: number, j: number) => {
        const a = (j * TAU) / sides
        xyz.push(Math.cos(a), Math.sin(a), 0)
        ids.push(part(bones, ring))
      }
      for (let j = 0; j < sides; j++) {
        corner(i - 1, j)
        corner(i - 1, j + 1)
        corner(i, j)
        corner(i, j)
        corner(i - 1, j + 1)
        corner(i, j + 1)
      }
      put(0, sheet(xyz), i >= white ? SHIRT : COAT, ids)
    }
  }
  join(spine, 12, spine.length)
  join(tail, 7, 17)
  for (const [i, leg] of legs.entries()) {
    oval(leg.high, COAT, 0, 0, 0, 1, 1, 1, 9, 5)
    oval(leg.low, COAT, 0, 0, 0, 1, 1, 1)
    // A paw: the foot, and four toes along the front of it.
    const long = i % 2 ? 2.05 : 2.4
    oval(leg.paw, SHIRT, 0, 0.04, 0.1, 1.42, 1.1, long, 10, 6)
    for (const [k, toe] of [-1.02, -0.36, 0.36, 1.02].entries())
      oval(leg.paw, SHIRT, toe, -0.2, long - (k % 3 ? 0.18 : 0.62), 0.45, 0.68, 0.78, 6, 4)
  }
  oval(bib, SHIRT, 0, 0, 0, 1, 1, 1, 10, 6)
  put(neck, new THREE.CylinderGeometry(4.43, 4.7, 0.86, 16, 1, true).scale(1, 1, 0.96), BRASS)
  oval(neck, BRASS, 0, -1.19, 4.56, 1.03, 1.04, 1.03, 9, 5)
  oval(neck, INK, 0, -1.5, 5.53, 0.18, 0.18, 0.09, 5, 3)

  // A wide cheek, a short chin and a forehead that rounds away above the eyes.
  const profile = [
    [0, -4.65],
    [2.9, -4.22],
    [5.35, -2.88],
    [6.4, -1.32],
    [6.25, 0.55],
    [5.62, 2.68],
    [4.12, 4.19],
    [2.1, 4.98],
    [0, 5.16],
  ]
  put(
    head,
    new THREE.LatheGeometry(
      profile.map(([x, y]) => new THREE.Vector2(x, y)),
      16,
    ).scale(1, 1, 0.825),
    COAT,
  )
  oval(head, SHIRT, 0, -2.91, 4.12, 2.36, 1.52, 1.53)
  oval(head, SHIRT, 0, -1, 4.98, 1.12, 2.15, 0.88)
  for (const [i, side] of SIDES.entries()) {
    const ear = part(ears, i)
    const eye = part(eyes, i)
    const lid = part(lids, i)
    oval(lid, COAT, 0, 0, 0, 1.72, 0.8, 0.57, 8, 3)

    const panel = (bone: number, colour: string, xyz: number[]) => {
      for (let j = 0; j < xyz.length; j += 3) xyz[j] = part(xyz, j) * side
      put(bone, sheet(xyz), colour)
    }
    const a = [-2.56, 0, 1.18],
      b = [2.3, -1, 0.71],
      c = [1.66, 4.77, -0.27]
    const d = [-1.5, -0.21, -1.76],
      e = [2, -0.95, -1.49],
      f = [1.53, 4.69, -0.71]
    panel(ear, COAT, [
      ...a,
      ...b,
      ...c,
      ...d,
      ...f,
      ...e,
      ...a,
      ...c,
      ...f,
      ...a,
      ...f,
      ...d,
      ...b,
      ...e,
      ...f,
      ...b,
      ...f,
      ...c,
      ...a,
      ...d,
      ...e,
      ...a,
      ...e,
      ...b,
    ])
    panel(ear, '#bd7265', [-1.66, 0.15, 1.22, 1.83, -0.5, 0.92, 1.4, 3.74, 0.13])
    panel(ear, '#ebac73', [...b, ...c, 2, -0.82, 0.82])
    oval(head, SHIRT, side * 1.45, -2.04, 5.12, 1.93, 1.45, 1.67, 10, 5)
    // Three whiskers spring from each pad.
    for (let j = -1; j <= 1; j++) {
      const y = -2.1 + j * 0.36
      panel(head, '#e7d8ba', [
        2.24,
        y,
        6.38,
        2.24,
        y + 0.11,
        6.38,
        8.8 - Math.abs(j) * 0.6,
        y + 0.97 * j - 0.44,
        5.21,
      ])
    }
    oval(eye, INK, 0, 0, 0, 1.61, 1.43, 0.54, 10, 4)
    oval(eye, '#ffb735', 0, 0, 0.19, 1.48, 1.28, 0.54, 10, 4)
    oval(eye, INK, -side * 0.14, 0, 0.62, 0.79, 1.12, 0.26, 8, 4)
    oval(eye, '#fffde6', -0.39, 0.54, 0.88, 0.27, 0.26, 0.12, 6, 3)
    panel(head, INK, [0, -2.39, 6.36, 0.05, -2.57, 6.38, 1.06, -2.89, 6.47])
  }
  put(
    head,
    sheet([
      -0.87, -1.08, 6.74, 0.87, -1.08, 6.74, 0, -1.94, 6.95, -0.87, -1.08, 6.74, 0, -0.86, 6.39,
      0.87, -1.08, 6.74,
    ]),
    '#8e4844',
  )
  return mergeGeometries(pieces)
}

function fur() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceLamp = LAMP
    shader.uniforms.faceLight = FACE
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 finish; varying vec2 vFinish;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFinish; uniform float faceLight; uniform vec3 faceLamp;',
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FACE_LIGHT}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
  }
  material.customProgramCacheKey = () => 'porter'
  return material
}

let shared: THREE.BufferGeometry | undefined
const place = new THREE.Vector3()
const walnut = new THREE.BoxGeometry(1.59, 0.027, 0.11)
const ledge = new THREE.MeshStandardMaterial({ color: '#663b25', roughness: 0.56 })
const cloth = fur()
/** He is measured in centimetres, and then made this much of a cat. */
const SIZE = 1.4
const HEIGHT = SILL + 0.024
const EDGE = FAR + 0.068
/** The window pane, and how far a head or a tail reaches when he stands square to it. */
const PANE = { z: FAR - 0.03, reach: 0.19 }

/** The two halves of a leg meet at a bent knee or elbow. */
function limb(
  bone: THREE.Bone,
  x: number,
  y: number,
  z: number,
  toY: number,
  toZ: number,
  w: number,
  d: number,
  extra: number,
) {
  bone.position.set(x, (y + toY) / 2, (z + toZ) / 2)
  bone.rotation.x = Math.atan2(z - toZ, y - toY)
  bone.scale.set(w, Math.hypot(y - toY, z - toZ) / 2 + extra, d)
}

/** Where somebody's glass is left, before his feet, and how far it is from there to the edge, in his centimetres. */
const GLASS_AT = { x: 1.3, z: 17, over: 4.9 }
const tumbler = new THREE.LatheGeometry(
  [[0, 0], [1.5, 0], [1.6, 0.2], [0.3, 0.5], [0.26, 2], [0.9, 2.5], [1.75, 3.6], [1.8, 4.6], [1.35, 5.7], [1.27, 5.7], [1.68, 4.6], [1.6, 3.7], [0, 3.2]] // biome-ignore format: an outline
    .map(([r = 0, y = 0]) => new THREE.Vector2(r * 0.01, y * 0.01)),
  18,
)
const crystal = new THREE.MeshPhysicalMaterial({ color: '#ffdfae', transparent: true, opacity: 0.5, roughness: 0.06, side: THREE.DoubleSide, depthWrite: false }) // biome-ignore format: one thing
const spirit = new THREE.CylinderGeometry(0.0165, 0.012, 0.009, 16).translate(0, 0.037, 0)
const cognac = new THREE.MeshStandardMaterial({ color: '#b5611c', roughness: 0.2, emissive: '#5a2405' }) // biome-ignore format: one thing

/** It goes along the sill as he pushes it, tips over the edge, and is not seen to land. */
function glassOf() {
  const glass = new THREE.Group()
  glass.add(new THREE.Mesh(tumbler, crystal), new THREE.Mesh(spirit, cognac))
  const put = (p: CatPose) => {
    const gone = Math.max(0, p.fell)
    glass.visible = gone < 0.5
    const out = (GLASS_AT.x + p.pushed * GLASS_AT.over) * SIZE
    glass.position.set(
      -0.27 - GLASS_AT.z * SIZE * 0.01,
      HEIGHT - 4.9 * gone * gone,
      EDGE + out * 0.01 + 0.34 * gone,
    )
    glass.rotation.set(gone * 7, 0, 0)
  }
  return { glass, put }
}

/** His cork lies before him on the rail; how far a pat sends it, and how high he has it in the air. */
const CORK = { r: 0.0125, long: 0.032, out: 0.1, far: 0.05, high: 0.27 }
/** He sits a little turned, so what lies before his paws is as much to one side. */
const ASIDE = 0.12 * Math.sin(0.14)
const bung = new THREE.CylinderGeometry(CORK.r, CORK.r * 1.14, CORK.long, 14).rotateX(Math.PI / 2)
const bark = new THREE.MeshStandardMaterial({ color: '#d9a566', roughness: 0.9 })
/** How far behind the crest of the rail the middle of him is. */
const BEHIND = 0.085

function corkOf() {
  const cork = new THREE.Mesh(bung, bark)
  const put = (p: CatPose) => {
    const [x, y, z] = catAt()
    const { up, over } = p.cork
    cork.position.set(
      x + ASIDE + p.cork.x * CORK.far,
      y + CORK.r + up * CORK.high,
      z + CORK.out - 0.02 * up,
    )
    cork.rotation.set(over * Math.PI * 2, 0.5 + over, (-p.cork.x * CORK.far) / CORK.r)
  }
  return { cork, put }
}

export function porter() {
  shared ??= coat()
  const mesh = new THREE.SkinnedMesh(shared, cloth)
  const bones = parents.map(() => new THREE.Bone())
  for (let i = 0; i < parents.length; i++) (bones[part(parents, i)] ?? mesh).add(part(bones, i))
  mesh.bind(new THREE.Skeleton(bones))
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 46)
  mesh.scale.setScalar(0.01 * SIZE)
  const face = part(bones, head)
  const collar = part(bones, neck)
  const front = part(bones, bib)
  const draw = (p: CatPose, camera?: THREE.Vector3) => {
    mesh.visible = p.visible
    if (!p.visible) return
    const { stand, loaf, sit, back, breath, wash, lick } = p
    const roll = back * 3.04
    const [rear, down] = [p.rear, p.stretch]
    mesh.rotation.set(0, p.bar ? -1.86 : p.heading - (Math.PI / 2) * p.turned, roll, 'YXZ')
    mesh.position.set(
      p.bar ? HALF - 0.43 - p.out : p.along,
      (p.bar ? BAR.top : HEIGHT) + p.drop + 0.065 * SIZE * (1 - Math.cos(roll)),
      p.bar
        ? -0.39
        : EDGE + p.out + 0.03 * p.turned + (0.055 * p.turned + 0.064 * Math.sin(roll)) * SIZE,
    )
    if (p.table > 0) {
      const [x, y, z] = catAt()
      mesh.position.lerp(place.set(x, y, z - BEHIND), p.table)
      mesh.position.y += p.hop
    }
    if (!p.bar) {
      const clear = 0.02 + PANE.reach * Math.abs(Math.cos(p.heading))
      mesh.position.z = Math.max(mesh.position.z, PANE.z + clear)
    }

    const hip = 5.96 + stand * 5.69 - loaf * 0.35
    const shoulder = 12.75 - loaf * 6.9 - stand * 0.64 + breath * 0.21 + rear * 7.6 - down * 6.2
    const rump = -7.65 - stand * 0.6 + sit * 4.6 - down * 2.2
    const chest = 5.5 + stand * 1.5
    for (let i = 0; i < spine.length; i++) {
      const bone = part(bones, part(spine, i))
      const u = i / (spine.length - 1)
      const a = Math.PI * u
      const k = (1 - Math.cos(a)) / 2
      const ribs = Math.sin(a)
      const y =
        hip + (shoulder - hip) * k + ribs * (1.14 + 0.41 * sit - 0.72 * loaf) - 0.65 * k ** 6
      bone.position.set(0, y, rump - 5.35 + (chest - rump + 10.3) * k)
      bone.scale.set(
        0.03 + ribs ** 0.73 * (4.96 + 0.48 * loaf + 0.16 * breath + 0.38 * Math.cos(a * 2)),
        0.03 + ribs ** 0.81 * (5.76 + sit * 1.08 + breath * 0.16),
        1,
      )
    }
    front.position.set(0.65 * sit, shoulder - 1.54 + loaf * 1.18, chest + 2.84)
    front.rotation.x = 0.18 + stand * 0.24
    front.scale.set(4.18, 6.47 - 2.24 * loaf, 3.54)
    collar.position.set(0, shoulder + 0.69, chest + 2.53)
    collar.rotation.set(-0.27, 0.48 * sit, 0, 'YXZ')
    for (let i = 0; i < 4; i++) {
      const leg = part(legs, i)
      const foot = part(p.feet, i)
      const fore = i % 2 === 1
      const side = i < 2 ? -1 : 1
      const lift = i === 3 ? wash : 0
      const bat = fore ? (p.bat[side < 0 ? 0 : 1] ?? 0) : 0
      const up = fore ? rear * 13 + bat * 9.5 : 0
      const poke = i === 3 ? p.poke : 0
      const dab = fore ? (p.dab[side < 0 ? 0 : 1] ?? 0) : 0
      const x =
        side *
          (2.87 - 0.52 * loaf - (fore ? rear * 0.4 - bat * 3.4 * (1 - p.table) + dab * 1.6 : 0)) +
        poke * (GLASS_AT.x + p.pushed * GLASS_AT.over - 4.7)
      const y =
        1.12 + (foot.up * 100) / SIZE + lift * 10.87 + back * 0.75 + up + poke * 3.2 + dab * 1.7
      const z =
        (fore ? 8.65 : -6.96 + sit * 8.22) +
        (foot.forward * 100) / SIZE +
        (fore ? -2.87 : 2) * loaf +
        lift * 4.26 +
        (fore ? bat * 1.6 + poke * 7.7 + dab * 3.6 + down * 6.4 - p.turned * 2.2 : 0)
      const paw = part(bones, leg.paw)
      paw.position.set(x, y, z)
      paw.rotation.x = -lift * 1.05
      const knee = fore
        ? 5.87 - 3.55 * loaf + lift * 0.64 + up * 0.62 + poke * 1.4 - down * 3.1
        : 4.9 - loaf * 2.1
      const hinge = fore
        ? 5.92 + stand * 0.28 + foot.forward * 41 + lift * 1.79 + poke * 2 + down * 2.4
        : -8.32 + sit * 5.51 + foot.forward * 40
      limb(
        part(bones, leg.low),
        x,
        knee,
        hinge,
        y,
        z - 0.79,
        1.25,
        1.49 - 0.54 * loaf,
        0.92 - 0.55 * loaf,
      )
      if (fore)
        limb(part(bones, leg.high), x, shoulder + 1.6, chest - 0.78, knee, hinge, 1.94, 2.3, 1.45)
      else
        limb(
          part(bones, leg.high),
          x,
          hip + 1.86,
          rump,
          knee - 0.57,
          hinge + 2.48,
          2.99,
          4.42,
          3.13,
        )
    }
    face.position.set(
      0,
      17.38 -
        7.32 * loaf -
        4.35 * p.sleep -
        1.38 * lick +
        0.13 * breath * (1 - stand) +
        rear * 8.6 -
        down * 6.4,
      8.8 +
        stand * 4.52 +
        loaf * 1.64 +
        wash * 0.68 +
        down * 1.4 -
        rear * 0.6 -
        p.sleep * 3.2 -
        p.turned * 3,
    )
    let yaw = p.yaw
    let pitch = p.pitch
    if (camera && p.viewer > 0) {
      const out = 0.01 * SIZE * face.position.z
      const x = camera.x - mesh.position.x - out * Math.sin(mesh.rotation.y)
      const z = camera.z - mesh.position.z - out * Math.cos(mesh.rotation.y)
      const angle = Math.atan2(x, z) - mesh.rotation.y
      yaw += p.viewer * (Math.atan2(Math.sin(angle), Math.cos(angle)) - yaw)
      pitch +=
        p.viewer *
        (Math.atan2(mesh.position.y + face.position.y * 0.01 * SIZE - camera.y, Math.hypot(x, z)) -
          pitch)
    }
    face.rotation.set(
      pitch,
      yaw * (1 - back) - back * 0.9,
      -0.08 + 0.16 * lick - roll * 0.79,
      'YXZ',
    )
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1
      const ear = part(bones, part(ears, i))
      ear.position.set(side * 3.38, 2.72, 0)
      ear.scale.set(1.13, 1.09, 1)
      ear.rotation.set(
        -0.13 + 0.24 * p.window,
        side * (0.25 - 0.19 * p.window) + (i === 1 ? p.ear * 0.84 : 0),
        -side * (0.09 + 0.34 * p.sleep),
      )
      const lid = part(bones, part(lids, i))
      lid.rotation.set(0, side * 0.4, side * 0.12, 'YXZ')
      lid.position.set(side * 2.73, 2.24 - 1.64 * p.lid, 4.01 + 0.67 * p.lid)
      const eye = part(bones, part(eyes, i))
      eye.position.set(side * 2.73, 0.43, 4.52)
      eye.rotation.set(0, side * 0.4, side * 0.12, 'YXZ')
      eye.scale.y = 1 - 0.998 * p.lid
      eye.position.z -= 1.2 * p.lid ** 8
    }
    // At the table it lies on the side away from the dealer.
    const curls = p.table > 0.5 ? -1 : 1
    let x = 0
    let y = hip + 0.24 + loaf * 0.45
    let z = rump - 3.45
    for (let i = 0; i < tail.length; i++) {
      const bone = part(bones, part(tail, i))
      const u = i / (tail.length - 1)
      const turn = Math.PI * Math.max(0, 1 - u * 2.65)
      const yaw = curls * (turn + (Math.PI - turn) * stand + (0.34 * p.flick - 0.96 * sit) * u ** 4)
      const lift = (2 * back - 1) * 0.93 * Math.max(0, 1 - u * 2.85)
      const angle =
        lift +
        (1.58 - 0.68 * Math.exp(-u * 11) - 2.94 * u ** 5 - lift) * stand +
        u ** 4 * (0.24 + 0.39 * p.flick)
      const r = i === tail.length - 1 ? 0.04 : 1.58 - 0.57 * u
      bone.position.set(x, y, z)
      bone.rotation.set(-angle, yaw, 0, 'YXZ')
      bone.scale.set(r, r, 1)
      x += 1.46 * Math.cos(angle) * Math.sin(yaw)
      y += 1.46 * Math.sin(angle)
      z += 1.46 * Math.cos(angle) * Math.cos(yaw)
    }
  }
  return { mesh, draw, paws: legs.map((leg) => part(bones, leg.paw)) }
}

export function Cat({
  acts,
  now,
  passing = null,
  seed = 37,
}: {
  acts: readonly Act[]
  now: RefObject<Clock>
  /** The public time of the passing, on the same clock. */
  passing?: number | null
  seed?: number
}) {
  const made = useMemo(porter, [])
  const { glass, put } = useMemo(glassOf, [])
  const { cork, put: roll } = useMemo(corkOf, [])
  const pose = useMemo(() => catPose(0), [])
  const raised = useMemo(() => pose.feet.map(() => false), [pose])
  const cues = useMemo(() => catCues(acts, seed), [acts, seed])
  const clicked = useRef(Number.NEGATIVE_INFINITY)
  const last = useRef(Number.NEGATIVE_INFINITY)
  const was = useRef<{ table: number; dab: readonly number[] }>({ table: 0, dab: [] })
  const purr = useRef<(() => void) | undefined>(undefined)
  const called = useRef(Number.NEGATIVE_INFINITY)
  useEffect(
    () => () => {
      purr.current?.()
      purr.current = undefined
      made.mesh.skeleton.dispose()
    },
    [made],
  )
  useFrame(({ camera }) => {
    const t = now.current.now
    for (const [i, foot] of pose.feet.entries()) raised[i] = foot.up > 0
    catPose(t, cues, passing, clicked.current, pose)
    made.draw(pose, camera.position)
    put(pose)
    roll(pose)
    const pan = made.mesh.position.x * 0.5
    const here = pose.visible && OUTSIDE.value < 0.5
    if (here && t > last.current && t - last.current < 0.5) {
      if (last.current < pose.landed && t >= pose.landed) {
        tableSound.play('win_chime', 0.14)
        carriage.land(pan)
      }
      if (pose.fell > 0.42 && pose.fell - (t - last.current) <= 0.42) carriage.clink(pan, 0.12)
      if (was.current.table !== pose.table && pose.table % 1 === 0) carriage.land(pan)
      if (pose.dab.some((k, i) => k === 1 && (was.current.dab[i] ?? 0) < 1)) carriage.paw(pan)
      if (pose.feet.some((foot, i) => raised[i] && foot.up === 0)) carriage.paw(pan)
    }
    was.current = { table: pose.table, dab: pose.dab }
    const settled =
      pose.loaf > 0.8 || (pose.sit > 0.8 && t >= clicked.current && t - clicked.current < 6)
    if (
      here &&
      settled &&
      !tableSound.isMuted() &&
      !cues.stops.some((s) => s.at <= t && t < s.until)
    ) {
      purr.current ??= carriage.purr(
        pan,
        Math.min(1, 2 / camera.position.distanceTo(made.mesh.position)),
      )
    } else if (purr.current) {
      purr.current()
      purr.current = undefined
    }
    last.current = t
  })
  return (
    <>
      <mesh
        geometry={walnut}
        material={ledge}
        position={[0, HEIGHT - 0.0135, EDGE]}
        dispose={null}
      />
      <primitive object={glass} dispose={null} />
      <primitive object={cork} dispose={null} />
      {/* biome-ignore lint/a11y/noStaticElementInteractions: A hit on the mesh within the canvas. */}
      <primitive
        object={made.mesh}
        onClick={() => {
          if (!made.mesh.visible) return
          const t = now.current.now
          clicked.current = t
          const hand = cues.heard.findLast(
            (a) => a.at <= t && (a.kind === 'deal' || a.kind === 'win'),
          )
          if (hand?.kind === 'win' && t - called.current > 90) {
            carriage.meow(made.mesh.position.x * 0.5)
            called.current = t
          }
        }}
      />
    </>
  )
}
