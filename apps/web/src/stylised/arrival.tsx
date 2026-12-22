'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FAR, HEAD, NEAR, plain, SILL } from './carriage'
import { chair } from './director'

/**
 * The way in. The first time somebody sits down they come to their chair in one unbroken shot, from
 * out over the valley, along the train, through the window behind them and down to their own shoulder.
 * None of it exists once they are there: the set is built for the shot and thrown away after it.
 */

/** How long it takes, and when the camera is through the glass. */
export const ARRIVAL = 12.6
export const THROUGH = 10
/** When the engine is alongside. */
export const PASS = 5.5

type Way = readonly [t: number, at: readonly number[], aim: readonly number[], fov: number]
/** Where the camera is, in the train's own frame: the country does the moving. */
const WAYS: readonly Way[] = [
  [0, [104, -7, 66], [31, 15, 0], 42],
  [2.5, [80, 0.5, 45], [34, 9, 0], 41],
  // Low past the wheels, close enough to feel them go by.
  [4.4, [55, 1.9, 18], [39, 2.6, 0], 42],
  [5.6, [47, 1.35, 9.4], [40.4, 0.9, 1], 46],
  [7.2, [21, 2.6, 11.5], [7, 1.8, 0], 45],
  [8.7, [2.4, 1.9, 8.4], [-0.2, 1.35, 0], 43],
  [THROUGH, [-0.24, 1.46, 3.35], [-0.04, 1.12, -0.5], 50],
]

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * c * (c * (c * 6 - 15) + 10)
}

/** The camera at a moment of it: through every point above without a stop, and home at the end. */
export function arrivalAt(t: number): { at: number[]; aim: number[]; fov: number } {
  const home = chair()
  // There a moment before the end, so that it comes to rest.
  const ways: Way[] = [...WAYS, [ARRIVAL - 0.5, home.at, home.aim, home.fov]]
  const i = Math.max(
    0,
    Math.min(
      ways.length - 2,
      ways.findLastIndex(([from]) => from <= t),
    ),
  )
  const way = (k: number) => ways[Math.min(ways.length - 1, Math.max(0, k))] as Way
  const [a, b] = [way(i), way(i + 1)]
  const span = b[0] - a[0]
  const u = Math.min(1, Math.max(0, (t - a[0]) / span))
  /** One number of the path, with the speed at each point taken from its neighbours. */
  const along = (get: (way: Way) => number) => {
    const speed = (k: number) =>
      k <= 0 || k >= ways.length - 1
        ? 0
        : (get(way(k + 1)) - get(way(k - 1))) / (way(k + 1)[0] - way(k - 1)[0])
    const [p, q] = [get(a), get(b)]
    const [v, w] = [speed(i) * span, speed(i + 1) * span]
    const [u2, u3] = [u * u, u * u * u]
    return p * (2 * u3 - 3 * u2 + 1) + v * (u3 - 2 * u2 + u) + q * (3 * u2 - 2 * u3) + w * (u3 - u2)
  }
  const spot = (which: 1 | 2) => [0, 1, 2].map((axis) => along((way) => way[which][axis] ?? 0))
  return { at: spot(1), aim: spot(2), fov: along((way) => way[3]) }
}

// ------------------------------------------------------------------ what it is made of

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`
const SKY = /* glsl */ `
  const vec3 MOON = normalize(vec3(-0.52, 0.34, -0.78));
  const vec3 HAZE = vec3(0.050, 0.092, 0.150);
  // Light hanging in the air, sheet behind sheet: walk up through it and add what is there.
  vec3 aurora(vec3 d) {
    if (d.y < 0.015) return vec3(0.0);
    vec3 sum = vec3(0.0);
    float grain = hash(gl_FragCoord.xy + fract(time) * 61.0);
    for (int i = 0; i < 26; i++) {
      float h = 0.62 + (float(i) + grain) * 0.034;
      vec2 p = d.xz * h / (d.y * 1.25 + 0.16);
      p += 0.55 * vec2(noise(p * 0.55 + time * 0.045), noise(p * 0.55 + 17.0 - time * 0.036));
      float ridge = 1.0 - abs(2.0 * noise(p * vec2(0.62, 1.05) + vec2(time * 0.02, 3.0)) - 1.0);
      float ray = 0.55 + 0.75 * noise(vec2(p.x * 9.0 + time * 0.35, p.y * 2.0));
      float k = float(i) / 25.0;
      vec3 colour = mix(vec3(0.16, 0.90, 0.50), mix(vec3(0.10, 0.52, 0.58), vec3(0.34, 0.24, 0.62), smoothstep(0.42, 1.0, k)), smoothstep(0.16, 0.7, k));
      sum += colour * pow(ridge, 15.0) * ray * (1.0 - k) * smoothstep(0.0, 0.08, k);
    }
    return sum * 0.135 * smoothstep(0.015, 0.16, d.y);
  }
  vec3 sky(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 colour = mix(HAZE, vec3(0.008, 0.016, 0.044), smoothstep(0.0, 0.42, up));
    vec2 g = vec2(atan(d.x, -d.z) * 190.0, d.y * 200.0);
    float star = hash(floor(g));
    float twinkle = 0.7 + 0.3 * sin(time * (1.0 + 3.0 * hash(floor(g) + 5.0)) + star * 80.0);
    colour += step(0.985, star) * twinkle * smoothstep(0.30, 0.04, length(fract(g) - 0.5)) * vec3(0.7, 0.8, 1.0) * smoothstep(0.02, 0.2, up);
    float m = acos(clamp(dot(d, MOON), -1.0, 1.0));
    colour += vec3(0.30, 0.38, 0.52) * (exp(-m * 9.0) * 0.55 + exp(-m * 34.0));
    colour = mix(colour, vec3(1.15, 1.12, 1.0) * (0.78 + 0.22 * noise(d.xy * 95.0)), smoothstep(0.034, 0.032, m));
    return colour + aurora(d);
  }
`

const BACKDROP = /* glsl */ `
  varying vec3 vWorld;
  void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }
`
const SKY_FRAGMENT = /* glsl */ `
  uniform float time;
  varying vec3 vWorld;
  ${NOISE}${SKY}
  void main() {
    gl_FragColor = vec4(sky(normalize(vWorld - cameraPosition)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
/** The river gives the sky back, broken up and pulled long. */
const WATER_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float run;
  varying vec3 vWorld;
  ${NOISE}${SKY}
  void main() {
    vec3 ray = vWorld - cameraPosition;
    float far = length(ray);
    vec2 p = vec2(vWorld.x + run, vWorld.z);
    float a = noise(p * vec2(0.22, 0.75) + time * 0.6), b = noise(p * vec2(0.6, 1.9) - time * 0.8);
    vec3 n = normalize(vec3((a - 0.5) * 0.05, 1.0, (a * 0.6 + b * 0.4 - 0.5) * 0.17));
    vec3 back = reflect(ray / far, n);
    back.y = abs(back.y);
    float fresnel = 0.30 + 0.70 * pow(1.0 - max(dot(-ray / far, n), 0.0), 3.0);
    vec3 colour = vec3(0.006, 0.016, 0.030) + sky(back) * fresnel;
    colour = mix(HAZE, colour, exp(-far * 0.0021));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Everything solid outside: painted at its corners, lit by the moon and the sky, cut flat like the people. */
const SOLID_VERTEX = /* glsl */ `
  attribute vec3 tint;
  attribute vec2 light;
  varying vec3 vWorld;
  varying vec3 vTint;
  varying vec2 vLight;
  void main() {
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p;
    vWorld = p.xyz;
    vTint = tint;
    vLight = light;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`
const SOLID_FRAGMENT = /* glsl */ `
  uniform float time;
  varying vec3 vWorld;
  varying vec3 vTint;
  varying vec2 vLight;
  const vec3 MOON = normalize(vec3(-0.52, 0.50, -0.70));
  const vec3 FILL = normalize(vec3(0.35, 0.40, 0.85));
  const vec3 HAZE = vec3(0.050, 0.092, 0.150);
  void main() {
    vec3 ray = vWorld - cameraPosition;
    float far = length(ray);
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, ray) > 0.0) n = -n;
    float up = n.y * 0.5 + 0.5;
    vec3 fall = mix(vec3(0.018, 0.026, 0.046), vec3(0.070, 0.150, 0.190), up);
    fall += vec3(0.62, 0.74, 1.0) * (max(dot(n, MOON), 0.0) * 0.72 + max(dot(n, FILL), 0.0) * 0.17);
    fall += vec3(0.06, 0.34, 0.24) * max(n.y, 0.0) * (0.20 + 0.08 * sin(time * 0.7 + vWorld.x * 0.02));
    // What the lit windows throw on whatever is close by them.
    float near = exp(-max(0.0, abs(vWorld.z - 0.575) - 2.6) * 0.8) * smoothstep(-6.0, -1.0, vWorld.y) * smoothstep(3.6, 2.4, vWorld.y);
    fall += vec3(1.0, 0.55, 0.22) * near * max(n.y, 0.0) * (0.35 + 1.5 * exp(-vWorld.x * vWorld.x * 0.09));
    vec3 half_ = normalize(MOON - ray / far);
    float shine = pow(max(dot(n, half_), 0.0), 26.0) * vLight.y;
    float rim = pow(1.0 - max(dot(n, -ray / far), 0.0), 3.0) * vLight.y;
    vec3 colour = vTint * (fall + vLight.x) + vec3(0.55, 0.72, 1.0) * shine + vec3(0.16, 0.34, 0.44) * rim * 0.5;
    colour = mix(HAZE, colour, exp(-far * 0.0024));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** A part, painted. `glow` is light of its own, `polish` how much of the moon it gives back. */
function painted(
  geometry: THREE.BufferGeometry,
  colour: string | ((x: number, y: number, z: number) => THREE.Color),
  glow = 0,
  polish = 0,
): THREE.BufferGeometry {
  const made = plain(geometry)
  const at = made.getAttribute('position')
  const [tint, light] = [new Float32Array(at.count * 3), new Float32Array(at.count * 2)]
  const flat = typeof colour === 'string' ? new THREE.Color(colour) : null
  for (let i = 0; i < at.count; i++) {
    const c =
      flat ??
      (colour as (x: number, y: number, z: number) => THREE.Color)(
        at.getX(i),
        at.getY(i),
        at.getZ(i),
      )
    tint.set([c.r, c.g, c.b], i * 3)
    light.set([glow, polish], i * 2)
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', at)
  out.setAttribute('tint', new THREE.BufferAttribute(tint, 3))
  out.setAttribute('light', new THREE.BufferAttribute(light, 2))
  return out
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const drum = (
  r: number,
  long: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z',
  sides = 18,
  r2 = r,
) => {
  const made = new THREE.CylinderGeometry(r2, r, long, sides)
  if (axis === 'x') made.rotateZ(-Math.PI / 2)
  if (axis === 'z') made.rotateX(Math.PI / 2)
  return made.translate(x, y, z)
}

const MIDDLE = (NEAR + FAR) / 2
const WIDE = (NEAR - FAR) / 2 + 0.1
const [PAINT, LINE, STEEL, SNOW, IRON] = ['#6e1a2c', '#e0ab5a', '#4c566b', '#dfe9f5', '#1d2230']
const PITCH = 14.4

/** One coach. The one the game is in has holes where its windows are; the rest have lamps on inside. */
function coach(x: number, ours: boolean): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  const put = (geometry: THREE.BufferGeometry, colour: string, glow = 0, polish = 0) =>
    parts.push(painted(geometry.translate(x, 0, 0), colour, glow, polish))
  const long = 13.7
  for (const side of [1, -1]) {
    const z = MIDDLE + side * WIDE
    const skin = (w: number, h: number, dx: number, y: number, out = 0, colour = PAINT, t = 0.08) =>
      put(box(w, h, t, dx, y, z + side * out), colour, 0, colour === LINE ? 1.2 : 0.5)
    skin(long, SILL + 0.45, 0, (SILL - 0.45) / 2)
    skin(long, 0.95, 0, HEAD + 0.475)
    for (const y of [SILL - 0.1, 0.12, HEAD + 0.16, HEAD + 0.82])
      skin(long, 0.035, 0, y, 0.05, LINE, 0.03)
    for (let i = -3; i <= 4; i++) skin(0.41, HEAD - SILL, (i - 0.5) * 2.05, (SILL + HEAD) / 2)
    for (let i = -3; i <= 3; i++) {
      for (const s of [-1, 1])
        skin(0.05, HEAD - SILL, i * 2.05 + s * 0.82, (SILL + HEAD) / 2, 0.04, LINE, 0.04)
      for (const y of [SILL, HEAD]) skin(1.69, 0.05, i * 2.05, y, 0.04, LINE, 0.04)
      if (ours && Math.abs(i) < 2) continue
      const warm =
        ['#ffb765', '#ffc67d', '#ffa650', '#ffcf94'][Math.abs(i * 7 + Math.round(x)) % 4] ??
        '#ffb765'
      put(
        box(1.64, HEAD - SILL, 0.02, i * 2.05, (SILL + HEAD) / 2, z - side * 0.02),
        ours ? '#8c3323' : warm,
        ours ? 0.34 : 0.95,
      )
      if (ours) continue
      // Curtains, and now and then somebody still up.
      for (const s of [-1, 1])
        put(box(0.3, HEAD - SILL, 0.02, i * 2.05 + s * 0.68, (SILL + HEAD) / 2, z), '#8c3323', 0.42)
      if ((i * 5 + Math.round(x * 3)) % 3 !== 0) continue
      const [at, turn] = [i * 2.05 + 0.24 * Math.sin(i * 9 + x), Math.sin(i * 5 + x) * 0.03]
      const round = (w: number, h: number, dx: number, y: number) =>
        put(
          new THREE.SphereGeometry(1, 14, 10).scale(w, h, 0.03).translate(at + dx, SILL + y, z),
          '#5a2314',
          0.12,
        )
      round(0.095, 0.125, turn, 0.5)
      round(0.05, 0.14, 0, 0.34)
      round(0.25, 0.17, 0, 0.17)
      put(box(0.48, 0.17, 0.05, at, SILL + 0.085, z), '#5a2314', 0.12)
    }
  }
  // The roof is a flat arch with the night's snow on it.
  const roof = new THREE.CylinderGeometry(1, 1, long + 0.1, 14, 1, false, -Math.PI / 2, Math.PI)
  roof.rotateZ(Math.PI / 2).rotateX(-Math.PI / 2)
  const lies = new THREE.Box3().setFromBufferAttribute(
    roof.getAttribute('position') as THREE.BufferAttribute,
  )
  if (lies.max.y < 0.5) roof.rotateX(Math.PI)
  roof.scale(1, 0.72, WIDE + 0.12).translate(0, HEAD + 0.93, MIDDLE)
  put(roof, SNOW, 0, 0.2)
  for (const dx of [-5, -2.4, 2.4, 5])
    put(drum(0.16, 0.34, dx, HEAD + 1.72, MIDDLE, 'y', 8), IRON, 0, 0.3)
  for (const s of [-1, 1]) put(box(0.08, 3.1, WIDE * 2, s * (long / 2), 1.2, MIDDLE), IRON)
  put(box(long, 0.42, WIDE * 1.7, 0, -0.62, MIDDLE), IRON, 0, 0.2)
  for (const dx of [-4.9, -3.5, 3.5, 4.9])
    for (const s of [-1, 1])
      put(drum(0.46, 0.16, dx, -0.9, MIDDLE + s * 1.9, 'z', 16), STEEL, 0, 0.8)
  put(box(0.9, 2.3, 1.6, long / 2 + 0.35, 1.05, MIDDLE), IRON)
  return parts
}

/** The engine: long, round-nosed, and proud of its brass. */
function engine(x: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  const put = (geometry: THREE.BufferGeometry, colour: string, glow = 0, polish = 0) =>
    parts.push(painted(geometry.translate(x, 0, 0), colour, glow, polish))
  const z = MIDDLE
  // Tender, coal and all, then the cab with the fire open.
  put(box(5.2, 2.5, 3.9, -8.6, 0.8, z), PAINT, 0, 0.6)
  put(box(5.24, 0.05, 3.96, -8.6, 1.75, z), LINE, 0, 1)
  put(
    new THREE.IcosahedronGeometry(1, 1).scale(2.2, 0.65, 1.5).translate(-8.6, 2.05, z),
    '#0c0e14',
    0,
    0.7,
  )
  put(box(2.7, 3.1, 4.1, -4.2, 1.35, z), PAINT, 0, 0.6)
  put(box(3.4, 0.14, 4.5, -4.3, 2.98, z), SNOW)
  for (const s of [-1, 1]) {
    put(box(1.1, 0.9, 0.05, -4.2, 2.05, z + s * 2.06), '#ff9440', 1.9)
    put(box(1.2, 0.05, 0.08, -4.2, 1.57, z + s * 2.08), LINE, 0, 1)
  }
  put(drum(1.62, 8.6, 1.4, 1.62, z, 'x', 26), '#1b2740', 0, 0.42)
  for (const dx of [-2.4, -0.2, 2, 4.2]) put(drum(1.66, 0.12, dx, 1.62, z, 'x', 26), LINE, 0, 1.4)
  put(
    new THREE.SphereGeometry(1.62, 22, 12).scale(0.62, 1, 1).translate(5.7, 1.62, z),
    '#141b2c',
    0,
    0.6,
  )
  put(drum(0.62, 0.1, 6.68, 1.62, z, 'x', 20), LINE, 0, 1.2)
  put(drum(0.44, 1.05, 4.7, 3.55, z, 'y', 14, 0.56), IRON, 0, 0.8)
  put(drum(0.62, 0.14, 4.7, 4.1, z, 'y', 14), LINE, 0, 1.4)
  for (const dx of [0.2, 2.4])
    put(
      new THREE.SphereGeometry(0.55, 14, 8).scale(1, 0.85, 1).translate(dx, 3.25, z),
      LINE,
      0,
      1.5,
    )
  put(drum(0.36, 0.42, 6.35, 3.05, z, 'x', 14), IRON, 0, 0.6)
  put(drum(0.31, 0.04, 6.58, 3.05, z, 'x', 14), '#fff0cf', 7)
  // Footplate, buffers, wheels and the rods that turn them.
  put(box(11.6, 0.16, 4.2, 1.0, 0.0, z), IRON, 0, 0.5)
  put(box(11.6, 0.05, 4.26, 1.0, 0.1, z), LINE, 0, 1)
  put(box(0.3, 0.7, 4.2, 6.9, -0.35, z), '#a3242f', 0, 0.5)
  put(
    new THREE.ConeGeometry(2.0, 1.5, 4)
      .rotateY(Math.PI / 4)
      .rotateZ(-Math.PI / 2)
      .scale(1, 0.42, 1)
      .translate(7.4, -0.95, z),
    IRON,
    0,
    0.6,
  )
  for (const s of [-1, 1]) {
    put(drum(0.24, 0.5, 7.2, -0.3, z + s * 1.4, 'x', 12), STEEL, 0, 1)
    for (const dx of [4.2, 5.4])
      put(drum(0.5, 0.16, dx, -0.88, z + s * 1.95, 'z', 16), STEEL, 0, 0.8)
    for (const dx of [-7.2, -8.6, -10])
      put(drum(0.5, 0.16, dx, -0.88, z + s * 1.8, 'z', 16), STEEL, 0, 0.8)
    put(drum(0.42, 1.5, 4.6, -0.3, z + s * 1.95, 'x', 14), PAINT, 0, 1)
  }
  return parts
}

/** What drives it: three spoked wheels a side with a weight on each, and the rod that joins them. */
const WHEEL = 1.06
const DRIVEN = [-2.7, -0.4, 1.9]
function wheel(): THREE.BufferGeometry {
  const parts = [
    painted(
      new THREE.TorusGeometry(WHEEL - 0.07, 0.085, 8, 40).scale(1, 1, 1.3),
      '#a8b3c6',
      0,
      1.5,
    ),
    painted(new THREE.TorusGeometry(WHEEL - 0.2, 0.06, 6, 40), '#8f2032', 0, 0.8),
    painted(drum(0.2, 0.26, 0, 0, 0, 'z', 16), LINE, 0, 1.3),
    painted(drum(0.09, 0.4, 0.42, 0, 0.1, 'z', 10), '#c9d2e0', 0, 1.6),
  ]
  for (let i = 0; i < 12; i++)
    parts.push(
      painted(
        box(WHEEL - 0.2, 0.075, 0.07, (WHEEL - 0.2) / 2, 0, 0).rotateZ((i / 12) * Math.PI * 2),
        '#8f2032',
        0,
        0.8,
      ),
    )
  const weight = new THREE.Shape()
  weight.absarc(0, 0, WHEEL - 0.2, Math.PI - 0.62, Math.PI + 0.62, false)
  parts.push(
    painted(
      new THREE.ExtrudeGeometry(weight, { depth: 0.1, bevelEnabled: false }).translate(0, 0, -0.05),
      '#6d1826',
      0,
      0.8,
    ),
  )
  return mergeGeometries(parts) as THREE.BufferGeometry
}
function rod(): THREE.BufferGeometry {
  const [from, to] = [DRIVEN[0] ?? 0, DRIVEN[2] ?? 0]
  return mergeGeometries([
    painted(box(to - from, 0.13, 0.07, (from + to) / 2, 0, 0), '#d5deeb', 0, 1.8),
    painted(box(to - from, 0.045, 0.09, (from + to) / 2, 0, 0), '#8b97ab', 0, 1),
    ...DRIVEN.map((x) => painted(drum(0.15, 0.14, x, 0, 0, 'z', 14), LINE, 0, 1.4)),
  ]) as THREE.BufferGeometry
}

const DECK = -1.4
const FLOOR = -37
const ARCH = 15

/** One arch of the viaduct, with its length of parapet and a lamp. */
function arch(): THREE.BufferGeometry {
  const [w, r] = [ARCH, 5.3]
  const side = new THREE.Shape(
    [
      [-w / 2, DECK - 0.5],
      [-w / 2, FLOOR - 4],
      [-r, FLOOR - 4],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  )
  side.lineTo(-r, DECK - 8.6)
  side.absarc(0, DECK - 8.6, r, Math.PI, 0, true)
  side.lineTo(r, FLOOR - 4)
  side.lineTo(w / 2, FLOOR - 4)
  side.lineTo(w / 2, DECK - 0.5)
  const stone = new THREE.ExtrudeGeometry(side, {
    depth: 6.6,
    bevelEnabled: false,
    curveSegments: 12,
  }).translate(0, 0, MIDDLE - 3.3)
  const parts = [
    painted(stone, (x, y) =>
      new THREE.Color('#6b7488').multiplyScalar(
        (0.16 + 0.84 * Math.max(0, 1 + (y - DECK) / 24) ** 1.5) *
          (0.72 +
            0.28 * Math.abs(Math.sin(Math.floor(y * 0.6) * 12.9 + Math.floor(x * 0.4) * 7.7))),
      ),
    ),
    painted(box(w, 0.7, 7.4, 0, DECK - 0.35, MIDDLE), '#7b8499'),
    painted(box(w, 0.06, 7.2, 0, DECK + 0.03, MIDDLE), SNOW),
  ]
  for (const s of [-1, 1]) {
    parts.push(painted(box(w, 0.75, 0.36, 0, DECK + 0.35, MIDDLE + s * 3.5), '#6b7488'))
    parts.push(painted(box(w, 0.12, 0.5, 0, DECK + 0.78, MIDDLE + s * 3.5), SNOW))
    for (const x of [-w / 2])
      parts.push(painted(box(1.5, 30, 0.7, x, DECK - 17, MIDDLE + s * 3.5), '#626b80'))
    for (const z of [1.9])
      parts.push(painted(box(w, 0.1, 0.1, 0, DECK + 0.05, MIDDLE + s * z), '#aeb9cc', 0, 1.4))
  }
  return mergeGeometries(parts) as THREE.BufferGeometry
}

const lattice = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function rough(x: number, z: number): number {
  const [i, j] = [Math.floor(x), Math.floor(z)]
  const [u, v] = [x - i, z - j].map((f) => f * f * (3 - 2 * f)) as [number, number]
  const row = (k: number) => lattice(i, k) * (1 - u) + lattice(i + 1, k) * u
  return row(j) * (1 - v) + row(j + 1) * v
}
/** The country: a drowned valley under the bridge, climbing through woods into mountains. */
export function groundAt(x: number, z: number): number {
  const off = Math.max(0, -z - 54) / 78
  const near = Math.max(0, z - 66) / 40
  const ridge = 1 - Math.abs(2 * rough(x * 0.0105 + 4, z * 0.0105) - 1)
  const rise = Math.min(1, off / 3.6)
  return (
    FLOOR -
    5 +
    Math.min(1, off) * 9 +
    Math.min(1, near) * 8 +
    rise ** 1.4 * (12 + 84 * ridge ** 1.7 + 24 * rough(x * 0.045, z * 0.045)) +
    (rough(x * 0.09, z * 0.09) - 0.4) * 7 * Math.min(1, off * 1.4 + near)
  )
}

function country(): THREE.BufferGeometry {
  const land = new THREE.PlaneGeometry(1300, 520, 150, 62)
    .rotateX(-Math.PI / 2)
    .translate(180, 0, -190)
  const at = land.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const [x, z] = [at.getX(i) + (lattice(i, 1) - 0.5) * 5, at.getZ(i) + (lattice(i, 2) - 0.5) * 5]
    at.setXYZ(i, x, groundAt(x, z), z)
  }
  const [snow, rock, wood] = [
    new THREE.Color('#d8e4f4'),
    new THREE.Color('#3d4760'),
    new THREE.Color('#8b9cb6'),
  ]
  const made = plain(land)
  const p = made.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const colours: THREE.Color[] = []
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    const high = (a.y + b.y + c.y) / 3
    const flat = Math.abs(b.sub(a).cross(c.sub(a)).normalize().y)
    colours.push(flat < 0.64 && high > 0 ? rock : high < 2 ? wood : snow)
  }
  let n = 0
  return painted(made, () => colours[Math.floor(n++ / 3)] ?? snow)
}

function fir(): THREE.BufferGeometry {
  const tier = (r: number, h: number, y: number, colour: string) =>
    painted(new THREE.ConeGeometry(r, h, 6).translate(0, y, 0), colour)
  return mergeGeometries([
    tier(1.7, 3.4, 2.2, '#1c3340'),
    tier(1.35, 3, 4, '#2a4653'),
    tier(0.95, 2.6, 5.7, '#5d7c8e'),
    tier(0.5, 1.9, 7.2, '#c3d6e6'),
  ]) as THREE.BufferGeometry
}

/** One in three of them comes out low down, by the wheels. */
const PUFFS = 180
const PUFF_VERTEX = /* glsl */ `
  attribute float seed;
  attribute float leak;
  uniform float time;
  uniform vec3 from;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  void main() {
    float age = fract(time * 0.155 + seed);
    vec3 at = from + vec3(-age * 82.0, 0.35 + 11.0 * pow(age, 0.6), sin(seed * 60.0) * (0.3 + 3.2 * age));
    float size = 1.5 + 8.6 * pow(age, 0.75);
    vAge = age;
    if (leak > 0.5) {
      age = fract(time * 0.8 + seed * 7.0);
      vAge = 0.08 + 0.92 * age;
      at = vec3(from.x - 0.1 - age * 13.0, -0.75 + 1.1 * age * age, from.z + 2.2 + (0.5 + 2.0 * fract(seed * 91.0)) * age);
      size = 0.35 + 2.3 * age;
    }
    float turn = seed * 40.0 + age * 1.6;
    vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * position.xy * size;
    vec4 p = viewMatrix * vec4(at, 1.0);
    p.xy += q;
    vUv = uv; vSeed = seed;
    gl_Position = projectionMatrix * p;
  }
`
const PUFF_FRAGMENT = /* glsl */ `
  uniform float time;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  ${NOISE}
  void main() {
    vec2 q = vUv - 0.5;
    float body = noise(vUv * 3.5 + vSeed * 90.0) * 0.6 + noise(vUv * 8.0 - time * 0.3 + vSeed * 30.0) * 0.4;
    float a = smoothstep(0.5, 0.12, length(q) + (body - 0.5) * 0.34);
    a *= pow(1.0 - vAge, 1.5) * smoothstep(0.0, 0.004, vAge) * 0.6;
    vec3 colour = mix(vec3(0.17, 0.25, 0.36), vec3(0.62, 0.76, 0.92), clamp(body * 0.8 + q.y * 0.7 + 0.12, 0.0, 1.0));
    // The fire below lights the first of it, the sky the rest.
    colour = mix(vec3(1.0, 0.52, 0.22), colour, smoothstep(0.0, 0.06, vAge)) + vec3(0.02, 0.14, 0.09) * vAge;
    gl_FragColor = vec4(colour * 0.8, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
const FLAKES = 2600
const FLAKE_VERTEX = /* glsl */ `
  uniform float time;
  uniform float tall;
  varying float vNear;
  void main() {
    vec3 size = vec3(44.0, 26.0, 44.0);
    vec3 at = position * size + vec3(-time * 15.0, -time * 1.9, 0.0);
    at.z += sin(time * 0.9 + position.x * 40.0) * 0.6;
    at = mod(at - cameraPosition + size * 0.5, size) - size * 0.5 + cameraPosition;
    vec4 p = viewMatrix * vec4(at, 1.0);
    vNear = smoothstep(0.6, 3.0, -p.z) * smoothstep(22.0, 12.0, -p.z) * smoothstep(3.5, 4.4, at.z);
    gl_PointSize = tall * 0.045 / -p.z;
    gl_Position = projectionMatrix * p;
  }
`
const FLAKE_FRAGMENT = /* glsl */ `
  varying float vNear;
  void main() {
    float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vNear;
    gl_FragColor = vec4(vec3(0.80, 0.88, 1.0), a * 0.72);
  }
`
const BEAM_FRAGMENT = /* glsl */ `
  varying vec3 vWorld;
  uniform vec3 from;
  void main() {
    float far = vWorld.x - from.x;
    float a = exp(-far * 0.07) * 0.07 * smoothstep(0.0, 0.6, far);
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a, 1.0);
  }
`

/** Lamplight in the smoke behind our own glass, which is what there is to steer by. */
const GLOW_FRAGMENT = /* glsl */ `
  varying vec3 vWorld;
  uniform float lit;
  void main() {
    vec2 p = vec2(vWorld.x / 3.6, (vWorld.y - ${((SILL + HEAD) / 2).toFixed(2)}) / 1.5);
    float a = exp(-dot(p, p) * 2.2) * lit;
    gl_FragColor = vec4(vec3(1.0, 0.56, 0.24) * a, 1.0);
  }
`

const ENGINE = 37.5
const CHIMNEY = new THREE.Vector3(ENGINE + 4.7, 4.1, MIDDLE)
const LAMP = new THREE.Vector3(ENGINE + 6.6, 3.05, MIDDLE)
/** How fast the country goes by, in metres a second. */
const SPEED = 15

function set() {
  const time = { value: 0 }
  const run = { value: 0 }
  const tall = { value: 1080 }
  const solid = new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: SOLID_VERTEX,
    fragmentShader: SOLID_FRAGMENT,
    side: THREE.DoubleSide,
  })
  const train = [coach(0, true), coach(PITCH, false), engine(ENGINE)]
  for (let i = 1; i <= 6; i++) train.push(coach(-PITCH * i, false))
  const root = new THREE.Group()
  const land = new THREE.Group()
  const things: { dispose: () => void }[] = [solid]
  const add = <T extends THREE.Object3D>(to: THREE.Object3D, thing: T): T => {
    thing.traverse((node) => {
      node.frustumCulled = false
      const mesh = node as THREE.Mesh
      if (mesh.geometry) things.push(mesh.geometry, mesh.material as THREE.Material)
    })
    to.add(thing)
    return thing
  }
  add(root, new THREE.Mesh(mergeGeometries(train.flat()) as THREE.BufferGeometry, solid))
  const wheels = add(root, new THREE.InstancedMesh(wheel(), solid, DRIVEN.length * 2))
  const rods = add(root, new THREE.InstancedMesh(rod(), solid, 2))
  const bridge = add(root, new THREE.InstancedMesh(arch(), solid, 40))
  const place = new THREE.Matrix4()
  for (let i = 0; i < 40; i++) bridge.setMatrixAt(i, place.makeTranslation((i - 22) * ARCH, 0, 0))
  add(land, new THREE.Mesh(country(), solid))
  const wood = add(land, new THREE.InstancedMesh(fir(), solid, 2600))
  const [turn, size, spot] = [new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()]
  const up = new THREE.Vector3(0, 1, 0)
  const ahead = new THREE.Vector3(0, 0, 1)
  let trees = 0
  for (let i = 0; i < 14000 && trees < 2600; i++) {
    const x = -380 + lattice(i, 3) * 900
    const z = lattice(i, 5) < 0.12 ? 70 + lattice(i, 4) * 26 : -52 - lattice(i, 4) ** 1.6 * 190
    const y = groundAt(x, z)
    if (y < FLOOR + 1.2 || y > 42 || rough(x * 0.03 + 9, z * 0.03) < 0.4) continue
    const s = 0.75 + lattice(i, 6) * 1.1
    wood.setMatrixAt(
      trees++,
      place.compose(
        spot.set(x, y - 0.4, z),
        turn.setFromAxisAngle(up, i),
        size.set(s, s * (0.9 + 0.4 * lattice(i, 7)), s),
      ),
    )
  }
  wood.count = trees
  // A village on the far shore with its lamps on.
  const homes: THREE.BufferGeometry[] = []
  for (let i = 0; i < 26; i++) {
    const [x, z] = [60 + (lattice(i, 8) - 0.5) * 120, -72 - lattice(i, 9) * 34]
    const y = groundAt(x, z)
    const w = 3 + lattice(i, 10) * 3
    homes.push(painted(box(w, 3.4, 4, x, y + 1.4, z), '#39435a'))
    homes.push(
      painted(
        new THREE.ConeGeometry(w * 0.86, 2.6, 4).rotateY(Math.PI / 4).translate(x, y + 4.3, z),
        SNOW,
      ),
    )
    for (let k = 0; k < 2; k++)
      homes.push(
        painted(box(0.7, 0.9, 0.1, x + (k - 0.5) * w * 0.5, y + 1.6, z + 2.04), '#ffb35c', 3.2),
      )
  }
  add(land, new THREE.Mesh(mergeGeometries(homes) as THREE.BufferGeometry, solid))
  root.add(land)
  const shader = (fragmentShader: string, more: Partial<THREE.ShaderMaterialParameters> = {}) =>
    new THREE.ShaderMaterial({
      uniforms: { time, run, tall },
      vertexShader: BACKDROP,
      fragmentShader,
      ...more,
    })
  add(
    root,
    new THREE.Mesh(
      new THREE.SphereGeometry(900, 32, 20),
      shader(SKY_FRAGMENT, { side: THREE.BackSide, depthWrite: false }),
    ),
  ).renderOrder = -10
  add(
    root,
    new THREE.Mesh(
      new THREE.PlaneGeometry(1500, 420).rotateX(-Math.PI / 2).translate(150, FLOOR, -110),
      shader(WATER_FRAGMENT),
    ),
  )
  const beam = new THREE.ConeGeometry(7, 46, 28, 1, true).rotateZ(Math.PI / 2).rotateX(Math.PI)
  add(
    root,
    new THREE.Mesh(
      beam.translate(LAMP.x + 23, LAMP.y - 1, LAMP.z),
      shader(BEAM_FRAGMENT, {
        uniforms: { from: { value: LAMP } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    ),
  ).renderOrder = 4
  const lit = { value: 0 }
  add(
    root,
    new THREE.Mesh(
      new THREE.PlaneGeometry(12, 6).translate(0, (SILL + HEAD) / 2, NEAR + 0.2),
      shader(GLOW_FRAGMENT, {
        uniforms: { lit },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  ).renderOrder = 4
  const puffs = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  puffs.index = quad.index
  for (const name of ['position', 'uv']) puffs.setAttribute(name, quad.getAttribute(name))
  puffs.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: PUFFS }, (_, i) => i / PUFFS),
      1,
    ),
  )
  puffs.setAttribute(
    'leak',
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: PUFFS }, (_, i) => (i % 3 === 0 ? 1 : 0)),
      1,
    ),
  )
  puffs.instanceCount = PUFFS
  add(
    root,
    new THREE.Mesh(
      puffs,
      shader(PUFF_FRAGMENT, {
        uniforms: { time, from: { value: CHIMNEY } },
        vertexShader: PUFF_VERTEX,
        transparent: true,
        depthWrite: false,
      }),
    ),
  ).renderOrder = 5
  const flakes = new THREE.BufferGeometry()
  flakes.setAttribute(
    'position',
    new THREE.BufferAttribute(
      Float32Array.from({ length: FLAKES * 3 }, (_, i) => lattice(i, 21)),
      3,
    ),
  )
  add(
    root,
    new THREE.Points(
      flakes,
      shader(FLAKE_FRAGMENT, { vertexShader: FLAKE_VERTEX, transparent: true, depthWrite: false }),
    ),
  ).renderOrder = 6
  return {
    root,
    seek(t: number, height: number) {
      time.value = t + 20
      run.value = t * SPEED
      tall.value = height
      lit.value = 0.34 * smooth((t - 3) / 3) * (1 - smooth((t - 8) / (THROUGH - 8.1)))
      land.position.x = 40 - t * SPEED
      bridge.position.x = -((t * SPEED) % ARCH)
      const spin = (-t * SPEED) / WHEEL
      for (const [k, s] of [-1, 1].entries()) {
        // The two sides are set a quarter turn apart, so that it can always start.
        const at = spin + k * (Math.PI / 2)
        turn.setFromAxisAngle(ahead, at)
        for (const [i, x] of DRIVEN.entries())
          wheels.setMatrixAt(
            k * DRIVEN.length + i,
            place.compose(spot.set(ENGINE + x, -0.32, MIDDLE + s * 1.98), turn, size.set(1, 1, s)),
          )
        rods.setMatrixAt(
          k,
          place.makeTranslation(
            ENGINE + Math.cos(at) * 0.42,
            -0.32 + Math.sin(at) * 0.42,
            MIDDLE + s * 2.24,
          ),
        )
      }
      wheels.instanceMatrix.needsUpdate = true
      rods.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const thing of new Set(things)) thing.dispose()
    },
  }
}

/** Films the way in, `t` seconds along it. Mounted after whatever else holds the camera, so it has the last word. */
export function Arrival({ at }: { at: () => number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  const made = useMemo(set, [])
  const inside = useRef<{ colour: THREE.Color; near: number; far: number } | null>(null)
  useEffect(
    () => () => {
      const fog = scene.fog as THREE.Fog | null
      if (fog !== null && inside.current !== null) {
        fog.color.copy(inside.current.colour)
        fog.near = inside.current.near
        fog.far = inside.current.far
      }
      scene.traverse((node) => {
        if (node.userData.pane === 'near') node.visible = true
      })
      made.dispose()
    },
    [made, scene],
  )
  useFrame(() => {
    const t = Math.min(ARRIVAL, Math.max(0, at()))
    const { at: from, aim, fov } = arrivalAt(t)
    camera.position.set(from[0] ?? 0, from[1] ?? 0, from[2] ?? 0)
    camera.far = 1200
    camera.near = 0.08
    camera.fov = fov
    camera.lookAt(aim[0] ?? 0, aim[1] ?? 0, aim[2] ?? 0)
    camera.updateProjectionMatrix()
    made.seek(t, gl.domElement.height)
    const out = camera.position.z > NEAR - 0.02
    made.root.visible = out
    scene.traverse((node) => {
      if (node.userData.pane === 'near') node.visible = !out
    })
    const fog = scene.fog as THREE.Fog | null
    if (fog === null) return
    inside.current ??= { colour: fog.color.clone(), near: fog.near, far: fog.far }
    // The room's own smoke is only as deep as the room: from out here it would hide all of it.
    const k = 1 - smooth((t - 8) / (ARRIVAL - 8))
    fog.near = inside.current.near + k * 60
    fog.far = inside.current.far + k * 240
  }, -0.5)
  return <primitive object={made.root} />
}
