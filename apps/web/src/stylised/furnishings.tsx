'use client'

/**
 * What the carriage has gathered on its walls: luggage on the racks, a gramophone with the record that
 * is playing, some pictures, a stand with the coats on it, and a station clock over each door that keeps
 * the viewer's own time. All that stands still is one draw.
 */

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FAR, HALF, NEAR } from './carriage'
import type { Clock } from './character'
import { DOORS } from './coming'
import { inTheirLight, painter } from './painted'

const { PI } = Math
type Put = ReturnType<typeof painter>['put']
const [BRASS, WALNUT, DARK, CREAM] = ['#b98436', '#4a2413', '#1d0e09', '#d8c7a2']

/** The middle of the cabinet on the floor, against the left-hand wall, and where its record goes round. */
export const GRAMOPHONE = { x: -HALF + 0.21, z: 1.3, top: 0.78 }
const PLATTER = { x: GRAMOPHONE.x + 0.02, y: GRAMOPHONE.top + 0.142, z: GRAMOPHONE.z + 0.02 }
/** The stand by the near corner. */
export const COATS = { x: -HALF + 0.3, z: 2.62 }
const CLOCK = { y: 2.42, r: 0.105 }

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const drum = (top: number, foot: number, h: number, x: number, y: number, z: number, sides = 20) =>
  new THREE.CylinderGeometry(top, foot, h, sides).translate(x, y, z)

/** A suitcase lying on a rack: straps, corners, a handle to the room and a label from somewhere. */
function suitcase(
  put: Put,
  at: { x: number; w: number; h: number; d: number; up?: number },
  wall: { z: number; into: 1 | -1 },
  leather: string,
  label: string,
) {
  const y = 2.25 + (at.up ?? 0) + at.h / 2
  const z = wall.z + wall.into * (0.03 + at.d / 2)
  const face = z + (wall.into * at.d) / 2
  put(box(at.w, at.h, at.d, at.x, y, z), leather)
  put(box(at.w + 0.004, 0.006, at.d + 0.004, at.x, y + at.h * 0.16, z), DARK)
  for (const s of [-1, 1]) {
    put(box(0.022, at.h + 0.006, at.d + 0.008, at.x + s * at.w * 0.29, y, z), DARK)
    put(box(0.026, 0.02, 0.008, at.x + s * at.w * 0.29, y + at.h * 0.1, face + wall.into * 0.005), BRASS, 0.12) // biome-ignore format: a buckle
    for (const t of [-1, 1])
      put(box(0.03, 0.03, 0.03, at.x + s * (at.w / 2 - 0.012), y + t * (at.h / 2 - 0.012), face - wall.into * 0.012), DARK) // biome-ignore format: a corner
  }
  put(box(0.09, 0.012, 0.02, at.x, y + at.h * 0.3, face + wall.into * 0.012), DARK)
  put(box(0.075, 0.05, 0.002, at.x - at.w * 0.12, y - at.h * 0.2, face + wall.into * 0.002), label, 0.1) // biome-ignore format: a label
}

function hatbox(put: Put, x: number, r: number, wall: { z: number; into: 1 | -1 }, colour: string) {
  const z = wall.z + wall.into * (0.02 + r)
  put(drum(r, r, r * 1.05, x, 2.25 + r * 0.525, z, 24), colour)
  put(drum(r + 0.006, r + 0.006, 0.035, x, 2.25 + r * 1.03, z, 24), CREAM)
  put(drum(r + 0.002, r + 0.002, 0.012, x, 2.25 + r * 0.45, z, 24), '#8c1d28')
}

/** The pictures: which wall, how high and how far along, how big, and where each is on the one canvas. */
const PICTURES = [
  { side: -1, y: 1.62, z: GRAMOPHONE.z + 0.02, w: 0.62, h: 0.44, on: [0, 0, 620, 440] },
  { side: -1, y: 1.62, z: 2.02, w: 0.32, h: 0.44, on: [620, 0, 320, 440] },
  { side: 1, y: 1.6, z: 2.62, w: 0.36, h: 0.52, on: [0, 440, 360, 520] },
] as const

/** How far the panels behind them stand out from the wall. */
const PROUD = 0.042

/** A moulded gilt frame, with a dark slip inside it. */
function frame(put: Put, { side, y, z, w, h }: (typeof PICTURES)[number]) {
  const x = side * (HALF - PROUD)
  for (const [grow, thick, colour, out] of [
    [0.05, 0.022, '#7a5426', 0.012],
    [0.036, 0.016, BRASS, 0.022],
    [0.012, 0.012, DARK, 0.024],
  ] as const) {
    const [a, b] = [w / 2 + grow - thick / 2, h / 2 + grow - thick / 2]
    for (const s of [-1, 1]) {
      put(box(out * 2, h + grow * 2, thick, x, y, z + s * a), colour, 0.05)
      put(box(out * 2, thick, w + grow * 2, x, y + s * b, z), colour, 0.05)
    }
  }
}

type Pen = CanvasRenderingContext2D
const shape = (g: Pen, colour: string, points: readonly (readonly [number, number])[]) => {
  g.fillStyle = colour
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.fill()
}
/** The night train going over a viaduct under the mountains. */
function viaduct(g: Pen) {
  const sky = g.createLinearGradient(0, 0, 0, 440)
  for (const [at, colour] of [[0, '#101c33'], [0.45, '#2f4a68'], [0.62, '#b9826a'], [0.7, '#d9a878']] as const) sky.addColorStop(at, colour) // biome-ignore format: dusk
  g.fillStyle = sky
  g.fillRect(0, 0, 620, 440)
  g.fillStyle = '#f7e6bd'
  g.beginPath()
  g.arc(486, 78, 20, 0, 2 * PI)
  g.fill()
  // Each mountain has a side that the moon is on and a side that it is not.
  for (const [x, top, half, lit, dark] of [
    [110, 120, 170, '#54708c', '#33485f'],
    [330, 82, 200, '#6480a0', '#384f69'],
    [540, 142, 160, '#4b6580', '#2c4056'],
  ] as const) {
    // biome-ignore format: a mountain a row
    shape(g, dark, [[x - half, 330], [x, top], [x + 14, 330]]) // biome-ignore format: one shape
    shape(g, lit, [[x, top], [x + half, 330], [x - 6, 330], [x - 16, top + 90]]) // biome-ignore format: one shape
    shape(g, '#e6e4dc', [[x, top], [x + half * 0.26, top + 54], [x + half * 0.1, top + 46], [x - 4, top + 72], [x - half * 0.16, top + 44], [x - half * 0.2, top + 42]]) // biome-ignore format: one shape
  }
  shape(g, '#1d3040', [[0, 300], [140, 268], [300, 306], [470, 272], [620, 300], [620, 440], [0, 440]]) // biome-ignore format: one shape
  // The arches, and the train across the top of them with its windows lit.
  g.fillStyle = '#a98a68'
  g.fillRect(0, 296, 620, 24)
  for (let i = 0; i < 8; i++) {
    const x = 8 + i * 82
    g.fillStyle = '#8b6d50'
    g.fillRect(x, 318, 22, 122)
    g.fillStyle = '#5f4935'
    g.fillRect(x + 16, 318, 6, 122)
    g.fillStyle = '#8b6d50'
    g.beginPath()
    g.moveTo(x + 22, 318)
    g.lineTo(x + 82, 318)
    g.lineTo(x + 82, 352)
    g.arc(x + 52, 352, 30, 0, PI, true)
    g.fill()
  }
  for (let i = 0; i < 4; i++) {
    g.fillStyle = '#571620'
    g.fillRect(92 + i * 92, 268, 86, 28)
    g.fillStyle = '#c79a4a'
    g.fillRect(92 + i * 92, 288, 86, 2.5)
    g.fillStyle = '#ffdf95'
    for (let k = 0; k < 6; k++) g.fillRect(99 + i * 92 + k * 13, 274, 8, 9)
  }
  shape(g, '#17171d', [[460, 296], [460, 266], [486, 266], [486, 272], [528, 272], [528, 260], [537, 260], [537, 272], [548, 280], [556, 296]]) // biome-ignore format: the engine
  g.fillStyle = 'rgba(226, 222, 214, 0.5)'
  for (let i = 0; i < 9; i++) {
    g.beginPath()
    g.ellipse(526 - i * 38, 250 - i * 6 - (i % 2) * 5, 13 + i * 3.4, 8 + i * 1.5, 0, 0, 2 * PI)
    g.fill()
  }
  for (let i = 0; i < 26; i++) {
    const [x, y, k] = [(i * 97) % 620, 400 + ((i * 53) % 44), 22 + ((i * 31) % 20)]
    shape(g, i % 2 ? '#0f1c22' : '#14252b', [[x - k * 0.34, y + 20], [x, y - k], [x + k * 0.34, y + 20]]) // biome-ignore format: a tree
  }
}
/** Whoever it was that first ran the line: a stout party in a tall hat, painted in the brown years. */
function founder(g: Pen) {
  const dark = g.createRadialGradient(160, 190, 20, 160, 220, 280)
  dark.addColorStop(0, '#7a5a38')
  dark.addColorStop(1, '#1f140d')
  g.fillStyle = dark
  g.fillRect(0, 0, 320, 440)
  shape(g, '#15110f', [[10, 440], [36, 330], [112, 288], [208, 288], [284, 330], [310, 440]]) // biome-ignore format: shoulders
  shape(g, '#efe3cb', [[134, 286], [186, 286], [172, 360], [148, 360]]) // biome-ignore format: a shirt front
  shape(g, '#6d1c26', [[160, 300], [130, 288], [132, 314], [160, 304], [188, 314], [190, 288]]) // biome-ignore format: a bow tie
  shape(g, '#0c0a09', [[112, 288], [136, 284], [150, 372], [120, 330]]) // biome-ignore format: a lapel
  shape(g, '#221a16', [[208, 288], [184, 284], [170, 372], [200, 330]]) // biome-ignore format: a lapel
  shape(g, '#c89468', [[114, 170], [206, 170], [212, 226], [190, 272], [160, 286], [130, 272], [108, 226]]) // biome-ignore format: a face
  shape(g, '#e0b083', [[160, 170], [206, 170], [212, 226], [190, 272], [168, 282], [172, 224]]) // biome-ignore format: the side to the light
  shape(g, '#b87a52', [[160, 196], [174, 230], [156, 234]]) // biome-ignore format: a nose
  shape(g, '#d9d0c2', [[160, 236], [198, 244], [222, 226], [214, 262], [178, 262], [160, 250], [142, 262], [106, 262], [98, 226], [122, 244]]) // biome-ignore format: a moustache
  g.fillStyle = '#1b1310'
  for (const x of [136, 186]) {
    g.fillRect(x - 6, 203, 13, 7)
    shape(g, '#bdb3a4', [[x - 14, 196], [x + 12, 190], [x + 14, 196], [x - 12, 202]]) // biome-ignore format: an eyebrow
    g.fillStyle = '#1b1310'
  }
  shape(g, '#0f0d0d', [[116, 160], [110, 44], [210, 44], [204, 160]]) // biome-ignore format: a hat
  shape(g, '#2a2725', [[166, 160], [170, 44], [210, 44], [204, 160]]) // biome-ignore format: its lit side
  shape(g, '#0f0d0d', [[84, 158], [236, 158], [222, 174], [98, 174]]) // biome-ignore format: its brim
  shape(g, '#6d1c26', [[115, 138], [205, 138], [204, 156], [116, 156]]) // biome-ignore format: its band
  g.strokeStyle = '#c79a4a'
  g.lineWidth = 4
  g.beginPath()
  g.arc(160, 372, 40, 0.15 * PI, 0.85 * PI)
  g.stroke()
}
/** A poster for the lake at the end of the line. */
function lake(g: Pen) {
  g.fillStyle = '#e9cf98'
  g.fillRect(0, 0, 360, 520)
  g.fillStyle = '#d98a4c'
  g.fillRect(22, 22, 316, 390)
  g.fillStyle = '#f5dca4'
  g.beginPath()
  g.arc(244, 128, 44, 0, 2 * PI)
  g.fill()
  shape(g, '#7d4a4e', [[22, 268], [92, 130], [150, 214], [196, 158], [268, 250], [338, 200], [338, 300], [22, 300]]) // biome-ignore format: hills
  shape(g, '#5b343f', [[22, 268], [92, 130], [104, 290], [22, 300]]) // biome-ignore format: their dark side
  g.fillStyle = '#24505a'
  g.fillRect(22, 284, 316, 128)
  g.fillStyle = '#f0c583'
  for (let i = 0; i < 7; i++) g.fillRect(212 + i * 3 - (i % 2) * 14, 296 + i * 15, 66 - i * 7, 4)
  shape(g, '#fbeed0', [[118, 356], [118, 236], [172, 346]]) // biome-ignore format: a sail
  shape(g, '#c23a34', [[112, 350], [112, 258], [82, 346]]) // biome-ignore format: a jib
  shape(g, '#2a1a18', [[74, 360], [182, 360], [164, 380], [92, 380]]) // biome-ignore format: a hull
  g.fillStyle = '#5b1f24'
  g.textAlign = 'center'
  g.font = '600 38px Georgia, serif'
  g.fillText('THE LAKE', 180, 456)
  g.font = '17px Georgia, serif'
  g.fillText('BY  THE  NIGHT  TRAIN', 180, 488)
}
function gallery() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 960
  const g = canvas.getContext('2d')
  if (g === null) return null
  for (const [i, paint] of [viaduct, founder, lake].entries()) {
    const [x, y, w, h] = PICTURES[i]?.on ?? [0, 0, 0, 0]
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.translate(x, y)
    paint(g)
    g.restore()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
/** The canvases themselves, as one. */
function canvases(): THREE.BufferGeometry {
  return mergeGeometries(
    PICTURES.map(({ side, y, z, w, h, on: [u, v, wide, high] }) => {
      const sheet = new THREE.PlaneGeometry(w, h)
      const uv = sheet.getAttribute('uv')
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, (u + uv.getX(i) * wide) / 960, 1 - (v + (1 - uv.getY(i)) * high) / 960)
      return sheet.rotateY((-side * PI) / 2).translate(side * (HALF - PROUD - 0.016), y, z)
    }),
  )
}

function gramophone(put: Put) {
  const { x, z, top } = GRAMOPHONE
  // The cabinet, with a pair of doors to it and turned feet.
  put(box(0.36, top - 0.12, 0.52, x, 0.12 + (top - 0.12) / 2, z), WALNUT)
  put(box(0.4, 0.028, 0.56, x, top - 0.005, z), '#5d3019')
  for (const s of [-1, 1]) {
    put(box(0.012, top - 0.24, 0.22, x + 0.182, 0.12 + (top - 0.12) / 2, z + s * 0.122), '#5d3019')
    put(box(0.014, top - 0.3, 0.16, x + 0.183, 0.12 + (top - 0.12) / 2, z + s * 0.122), '#38190d')
    put(new THREE.SphereGeometry(0.011, 10, 8).translate(x + 0.198, 0.5, z + s * 0.026), BRASS, 0.12) // biome-ignore format: a knob
    for (const t of [-1, 1])
      put(drum(0.022, 0.014, 0.12, x + t * 0.14, 0.06, z + s * 0.22, 10), DARK)
  }
  // The case of it, with a brass line round.
  put(box(0.3, 0.12, 0.34, x, top + 0.07, z), '#6a3820')
  put(box(0.306, 0.008, 0.346, x, top + 0.03, z), BRASS, 0.1)
  put(drum(0.132, 0.132, 0.01, PLATTER.x, PLATTER.y - 0.008, PLATTER.z, 28), '#20302a')
  // The crank at the side.
  put(new THREE.CylinderGeometry(0.005, 0.005, 0.08, 8).rotateX(PI / 2).translate(x + 0.05, top + 0.07, z + 0.2), BRASS) // biome-ignore format: a crank
  put(box(0.008, 0.07, 0.008, x + 0.05, top + 0.1, z + 0.238), BRASS)
  put(drum(0.009, 0.009, 0.03, x + 0.05, top + 0.137, z + 0.252, 10), DARK)
  // The arm from its post over to the record, and the horn up and out to the room.
  const post = new THREE.Vector3(x - 0.1, top + 0.13, z - 0.12)
  put(drum(0.014, 0.018, 0.12, post.x, post.y + 0.05, post.z, 12), BRASS, 0.08)
  const needle = new THREE.Vector3(PLATTER.x - 0.035, PLATTER.y + 0.02, PLATTER.z - 0.06)
  const arm = new THREE.CatmullRomCurve3([
    new THREE.Vector3(post.x, post.y + 0.1, post.z),
    new THREE.Vector3(post.x + 0.02, post.y + 0.1, post.z + 0.03),
    new THREE.Vector3(needle.x, needle.y + 0.035, needle.z - 0.01),
    needle,
  ])
  put(new THREE.TubeGeometry(arm, 14, 0.007, 8), BRASS, 0.12)
  put(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 14).rotateX(PI / 2).translate(needle.x, needle.y + 0.012, needle.z), BRASS, 0.12) // biome-ignore format: the sound box
  const neck = new THREE.CatmullRomCurve3([
    new THREE.Vector3(post.x, post.y + 0.1, post.z),
    new THREE.Vector3(post.x - 0.03, post.y + 0.2, post.z - 0.02),
    new THREE.Vector3(post.x + 0.0, post.y + 0.3, post.z + 0.01),
    new THREE.Vector3(post.x + 0.06, post.y + 0.34, post.z + 0.05),
  ])
  put(new THREE.TubeGeometry(neck, 16, 0.013, 10), BRASS, 0.1)
  // Eight petals to it, each a little bowed.
  const bell = new THREE.LatheGeometry(
    [[0.013, 0], [0.02, 0.06], [0.036, 0.12], [0.066, 0.18], [0.115, 0.225], [0.172, 0.248], [0.19, 0.246]].map(([r = 0, y = 0]) => new THREE.Vector2(r, y)), // biome-ignore format: an outline
    32,
  )
  const at = bell.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const [px, pz] = [at.getX(i), at.getZ(i)]
    const out = Math.hypot(px, pz)
    const k = 1 + 0.07 * Math.abs(Math.sin(4 * Math.atan2(pz, px))) * (out / 0.19) ** 2
    at.setXYZ(i, px * k, at.getY(i), pz * k)
  }
  bell.computeVertexNormals()
  bell
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0.82, 0.36, -0.2).normalize(),
      ),
    )
    .translate(post.x + 0.055, post.y + 0.338, post.z + 0.047)
  put(bell, '#c08a3a', 0.1)
}

/** A coat hung by its neck, its front to where `turn` points it: a yoke, a long fall, both sleeves and the lapels. */
function coat(put: Put, turn: number, colour: string, collar: string, long: number) {
  const place = (geometry: THREE.BufferGeometry) =>
    geometry.translate(0, 0, 0.1).rotateY(turn).translate(COATS.x, 0, COATS.z)
  const outline: readonly (readonly [number, number])[] = [
    [0.035, 0],
    [0.1, -0.03],
    [0.158, -0.075],
    [0.166, -0.15],
    [0.15, -0.42],
    [0.17, -0.7],
    [0.2, -long],
  ]
  const cloth = new THREE.LatheGeometry(
    outline.map(([r, y]) => new THREE.Vector2(r, y)),
    26,
  )
  const at = cloth.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
    const down = Math.min(1, -y / long)
    const fold = 1 + 0.09 * down * Math.sin(7 * Math.atan2(z, x) + turn * 3)
    at.setXYZ(i, x * fold, y, z * fold * (0.42 + 0.12 * down))
  }
  cloth.computeVertexNormals()
  put(place(cloth.translate(0, 1.64, 0)), colour)
  for (const s of [-1, 1]) {
    const sleeve = new THREE.CylinderGeometry(0.045, 0.05, 0.56, 12)
    put(place(sleeve.rotateZ(s * 0.13).translate(s * 0.186, 1.29, 0.02)), colour)
    put(place(new THREE.CylinderGeometry(0.052, 0.052, 0.045, 12).rotateZ(s * 0.13).translate(s * 0.219, 1.035, 0.02)), collar) // biome-ignore format: a cuff
    // A lapel lies open from the collar to the top button.
    const lapel = new THREE.BufferGeometry()
    lapel.setAttribute('position', new THREE.Float32BufferAttribute([s * 0.035, 1.635, 0.045, s * 0.1, 1.53, 0.078, s * 0.012, 1.36, 0.088], 3)) // biome-ignore format: three corners
    lapel.computeVertexNormals()
    put(place(lapel), collar)
  }
  put(place(new THREE.TorusGeometry(0.046, 0.021, 8, 16).rotateX(PI / 2).scale(1.15, 1.3, 0.9).translate(0, 1.64, 0)), collar) // biome-ignore format: a collar
  for (let i = 0; i < 3; i++)
    put(place(new THREE.SphereGeometry(0.009, 8, 6).translate(0.02, 1.32 - i * 0.12, 0.088 + i * 0.002)), BRASS, 0.1) // biome-ignore format: a button
}

function stand(put: Put) {
  const { x, z } = COATS
  put(drum(0.016, 0.022, 1.72, x, 0.9, z, 12), '#3a1c10')
  put(new THREE.SphereGeometry(0.03, 12, 10).translate(x, 1.79, z), BRASS, 0.1)
  put(new THREE.TorusGeometry(0.15, 0.01, 8, 28).rotateX(PI / 2).translate(x, 0.48, z), BRASS)
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + 0.4
    const [dx, dz] = [Math.cos(a), Math.sin(a)]
    put(new THREE.CapsuleGeometry(0.012, 0.2, 3, 8).rotateZ(PI / 2 - 0.45).translate(0.11, 0.05, 0).rotateY(-a).translate(x, 0, z), '#3a1c10') // biome-ignore format: a foot
    put(new THREE.CapsuleGeometry(0.007, 0.09, 3, 8).rotateZ(-0.9).translate(0.05, 1.68, 0).rotateY(-a).translate(x, 0, z), BRASS, 0.08) // biome-ignore format: a hook
    put(box(0.15 * Math.abs(dx) + 0.01, 0.008, 0.15 * Math.abs(dz) + 0.01, x + dx * 0.075, 0.48, z + dz * 0.075), BRASS) // biome-ignore format: a spoke
  }
  // One to the room and one behind it to the window.
  coat(put, 2.0, '#8b6a48', '#4d2c18', 1.02)
  coat(put, 0.25, '#4b5468', '#232833', 0.94)
  // Two hats on the top hooks, and an umbrella down through the ring.
  for (const [a, colour, band] of [
    [1.3, '#3a3a46', '#8c1d28'],
    [-0.7, '#8a6a42', '#3a2214'],
  ] as const) {
    // biome-ignore format: a hat a row
    const [hx, hz] = [x + Math.cos(a) * 0.085, z + Math.sin(a) * 0.085]
    put(drum(0.128, 0.132, 0.01, hx, 1.752, hz, 26), colour)
    put(drum(0.072, 0.08, 0.1, hx, 1.804, hz, 22), colour)
    put(drum(0.0815, 0.082, 0.022, hx, 1.768, hz, 22), band)
  }
  const leaning = (geometry: THREE.BufferGeometry) =>
    geometry.rotateX(0.07).translate(x + 0.08, 0.02, z + 0.06)
  put(leaning(drum(0.028, 0.006, 0.62, 0, 0.36, 0, 10)), '#15161c')
  put(leaning(drum(0.006, 0.006, 0.2, 0, 0.76, 0, 8)), DARK)
  put(
    leaning(new THREE.TorusGeometry(0.028, 0.007, 8, 14, PI).translate(0.028, 0.86, 0)),
    '#6a3820',
  )
}

/** The faces of the clocks: a brass case, an ivory dial and twelve marks. */
function dials(put: Put) {
  for (const side of [-1, 1] as const) {
    const [x, z] = [side * HALF, DOORS[side === 1 ? 'right' : 'left']]
    const facing = (geometry: THREE.BufferGeometry, out: number) =>
      geometry.rotateZ((side * PI) / 2).translate(x - side * out, CLOCK.y, z)
    put(facing(new THREE.CylinderGeometry(CLOCK.r, CLOCK.r + 0.014, 0.05, 30), 0.025), BRASS, 0.12)
    put(facing(new THREE.CylinderGeometry(CLOCK.r - 0.014, CLOCK.r - 0.014, 0.004, 30), 0.0505), '#efe4c8', 0.35) // biome-ignore format: the dial
    for (let h = 0; h < 12; h++) {
      const a = (h * PI) / 6
      const long = h % 3 === 0 ? 0.018 : 0.01
      put(
        new THREE.BoxGeometry(0.002, long, 0.0045)
          .translate(0, CLOCK.r - 0.03, 0)
          .rotateX(a)
          .translate(x - side * 0.0535, CLOCK.y, z),
        '#241510',
      )
    }
  }
}

function furniture(): THREE.BufferGeometry {
  const { put, done } = painter()
  const far = { z: FAR, into: 1 } as const
  const near = { z: NEAR, into: -1 } as const
  // Kept to the piers and the ends, clear of the country going by.
  suitcase(put, { x: -2.62, w: 0.5, h: 0.17, d: 0.24 }, far, '#6b3a1e', '#c9a24a')
  suitcase(put, { x: -2.6, w: 0.38, h: 0.11, d: 0.2, up: 0.172 }, far, '#3c4a3a', CREAM)
  hatbox(put, -2.14, 0.115, far, '#7d6a4a')
  suitcase(put, { x: -1.2, w: 0.44, h: 0.2, d: 0.22 }, far, '#4a2018', '#d8c7a2')
  suitcase(put, { x: -0.72, w: 0.36, h: 0.14, d: 0.22 }, far, '#8a6136', '#8c1d28')
  suitcase(put, { x: 0.86, w: 0.52, h: 0.18, d: 0.24 }, far, '#2e2a33', '#c9a24a')
  hatbox(put, 1.34, 0.12, far, '#31473f')
  suitcase(put, { x: 2.4, w: 0.42, h: 0.16, d: 0.22 }, far, '#6b3a1e', '#7ea0a8')
  suitcase(put, { x: -1.9, w: 0.5, h: 0.18, d: 0.24 }, near, '#4a2018', '#c9a24a')
  hatbox(put, -1.4, 0.115, near, '#7d6a4a')
  suitcase(put, { x: 0.3, w: 0.46, h: 0.17, d: 0.22 }, near, '#3c4a3a', '#d8c7a2')
  suitcase(put, { x: 1.7, w: 0.52, h: 0.2, d: 0.24 }, near, '#8a6136', '#8c1d28')
  gramophone(put)
  stand(put)
  dials(put)
  for (const one of PICTURES) frame(put, one)
  return done()
}

/** The record: black, with a dark red label off its middle a little, so that it is seen to go round. */
function record(): THREE.BufferGeometry {
  const { put, done } = painter()
  put(new THREE.CylinderGeometry(0.125, 0.125, 0.004, 32), '#0d0c0f')
  for (const r of [0.112, 0.094, 0.076])
    put(
      new THREE.TorusGeometry(r, 0.0011, 4, 40).rotateX(PI / 2).translate(0, 0.0021, 0),
      '#3a3840',
    )
  put(new THREE.CylinderGeometry(0.042, 0.042, 0.0052, 24), '#8c1d28', 0.15)
  put(new THREE.BoxGeometry(0.046, 0.0058, 0.009).translate(0, 0, 0.02), '#e2c98e', 0.2)
  put(new THREE.CylinderGeometry(0.003, 0.003, 0.018, 8).translate(0, 0.006, 0), BRASS, 0.2)
  return done()
}

function handOf(long: number, wide: number): THREE.BufferGeometry {
  const { put, done } = painter()
  put(new THREE.BoxGeometry(0.0025, long, wide).translate(0, long / 2 - 0.012, 0), '#1a0f0b')
  return done()
}

/** Seventy-eight times a minute, as they went. */
const TURNS = (78 / 60) * 2 * PI

export function Furnishings({ clock }: { clock: RefObject<Clock> }) {
  const made = useMemo(
    () => ({
      still: furniture(),
      record: record(),
      hour: handOf(0.058, 0.008),
      minute: handOf(0.085, 0.0055),
      canvases: canvases(),
      painted: gallery(),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const thing of Object.values(made)) thing?.dispose()
    },
    [made],
  )
  const disc = useRef<THREE.Mesh>(null)
  const hands = useRef<(THREE.Mesh | null)[]>([])
  useFrame(() => {
    if (disc.current) disc.current.rotation.y = -((clock.current.now * TURNS) % (2 * PI))
    const now = new Date()
    const minutes = now.getMinutes() + now.getSeconds() / 60
    const turned = [((now.getHours() % 12) + minutes / 60) / 12, minutes / 60]
    for (const [i, hand] of hands.current.entries()) {
      const side = i < 2 ? -1 : 1
      // Clockwise, seen from inside the room, is one way about the wall on the left and the other on the right.
      if (hand) hand.rotation.x = -side * (turned[i % 2] ?? 0) * 2 * PI
    }
  })
  return (
    <>
      <mesh geometry={made.still} material={inTheirLight} dispose={null} />
      <mesh geometry={made.canvases} dispose={null}>
        <meshStandardMaterial
          map={made.painted}
          roughness={0.45}
          emissiveMap={made.painted}
          emissive="#ffffff"
          emissiveIntensity={0.16}
        />{' '}
        {/* biome-ignore format: one thing */}
      </mesh>
      <mesh
        ref={disc}
        geometry={made.record}
        material={inTheirLight}
        position={[PLATTER.x, PLATTER.y, PLATTER.z]}
        dispose={null}
      />
      {([-1, 1] as const).flatMap((side, s) =>
        (['hour', 'minute'] as const).map((hand, i) => (
          <mesh
            key={`${side}:${hand}`}
            ref={(mesh) => {
              hands.current[s * 2 + i] = mesh
            }}
            geometry={made[hand]}
            material={inTheirLight}
            position={[
              side * (HALF - 0.055 - i * 0.003),
              CLOCK.y,
              DOORS[side === 1 ? 'right' : 'left'],
            ]}
            dispose={null}
          />
        )),
      )}
    </>
  )
}
