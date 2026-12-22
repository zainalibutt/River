'use client'

/**
 * The air in the carriage: haze that shows only where the lamp finds it, and cigars left burning
 * on the rail. All of it is a function of the clock, like everything else in the room.
 */

import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Clock, Lit } from './character'
import { OUTSIDE } from './outside'
import { DISH } from './props'
import { ashAt } from './stage'
import { smokeTexture } from './surfaces'

/** The lens measures its distances without these: there is nothing in smoke to focus on. */
export const AIR = 'air'

/**
 * How much of the haze to lay on. The screen blends in the eye's own scale and the lens in light,
 * where the same veil comes out far thicker, so whoever draws the picture says which it is.
 */
export const VEIL = { value: 1 }
export const THROUGH_LENS = 0.19

/** Sheets of haze across the carriage, back to front, in metres. More look no thicker. */
const SHEETS = [-1.25, -0.85, -0.5, -0.18, 0.14, 0.46, 0.8]
const WIDE = 4.6
const TALL = 1.75

const HAZE_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const HAZE_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float veil;
  uniform vec4 passing;
  uniform sampler2D noise;
  varying vec3 vWorld;
  void main() {
    vec3 p = vWorld;
    // Two sheets of the same noise sliding past each other never look like either.
    vec2 q = vec2(p.x * 0.30 + p.z * 0.71, p.y * 0.42 - p.z * 0.37);
    float a = texture2D(noise, q + vec2(time * 0.011, -time * 0.017)).r;
    float b = texture2D(noise, q * 2.3 + vec2(-time * 0.016 + a * 0.12, -time * 0.026)).r;
    float drift = smoothstep(0.30, 0.86, a * 0.66 + b * 0.42);
    // The lamp's own light: a long lamp, so the beam is wider than it is deep.
    float down = 2.02 - p.y;
    float across = length(vec2(max(abs(p.x) - 0.42, 0.0), p.z)) / (0.24 + max(down, 0.0) * 0.86);
    float beam = (1.0 - smoothstep(0.25, 1.15, across)) * smoothstep(-0.02, 0.16, down) / (0.55 + down * down * 1.7);
    // What hangs in the rest of the room, thickest under the ceiling.
    float room = 0.16 * smoothstep(0.8, 2.0, p.y);
    float edge = 1.0 - smoothstep(1.6, 2.25, abs(p.x));
    edge *= smoothstep(0.80, 1.02, p.y);
    // Moonlight comes in through three windows and down across the carriage, where there is smoke to show it.
    vec3 back = p + vec3(0.30, 0.62, -1.0) * ((p.z + 1.95) / 1.0);
    float pane = 1.0 - smoothstep(0.62, 0.86, abs(back.x - clamp(floor(back.x / 2.05 + 0.5), -1.0, 1.0) * 2.05));
    pane *= smoothstep(0.92, 1.12, back.y) * (1.0 - smoothstep(1.78, 2.02, back.y));
    // Every shaft fades out above the table and to either side, not where the sheet ends.
    float low = smoothstep(0.80, 1.12, p.y) * (1.0 - smoothstep(1.55, 2.26, abs(p.x)));
    float moon = pane * exp(-(p.z + 1.95) * 0.75) * (0.25 + drift) * low;
    // A lamp going by outside throws its own, and they swing across the room as it goes.
    float to = (-1.95 - p.z) / (passing.z - p.z);
    vec2 glass = mix(p.xy, passing.xy, to);
    float shaft = 1.0 - smoothstep(0.52, 0.86, abs(glass.x - clamp(floor(glass.x / 2.05 + 0.5), -1.0, 1.0) * 2.05));
    shaft *= smoothstep(0.94, 1.16, glass.y) * (1.0 - smoothstep(1.74, 2.0, glass.y));
    shaft *= passing.w * low * exp(-(p.z + 1.95) * 0.42) * (0.35 + drift);
    float k = (beam * (0.30 + drift * 0.8) + room * drift) * edge + moon * 1.9 + shaft * 1.25;
    vec3 warm = mix(vec3(0.30, 0.36, 0.50), vec3(1.0, 0.74, 0.47), clamp(beam * 2.2 - moon * 1.2 + shaft * 5.0, 0.0, 1.0));
    warm = mix(warm, vec3(1.0, 0.58, 0.26), clamp(shaft * 2.5, 0.0, 0.8));
    gl_FragColor = vec4(warm * 0.62, clamp(k * 0.13 * veil, 0.0, 0.5));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const PLUME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Turned to the eye about the upright only: smoke goes up whoever is looking.
    vec4 foot = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 to = normalize(cameraPosition.xz - foot.xz);
    vec3 w = foot.xyz + vec3(to.y, 0.0, -to.x) * position.x + vec3(0.0, position.y, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`
const PLUME_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float seed;
  uniform sampler2D noise;
  varying vec2 vUv;
  float strand(float side, float h) {
    // A straight thread first; it starts to curl a hand's breadth up, and then opens out.
    float loose = smoothstep(0.10, 0.75, h);
    float bend = texture2D(noise, vec2(seed + side * 0.31, h * 0.55 - time * 0.055)).r - 0.5;
    float curl = texture2D(noise, vec2(seed + side * 0.17 + 0.5, h * 1.5 - time * 0.13)).r - 0.5;
    float x = (vUv.x - 0.5) - side * 0.035 * loose - bend * 0.95 * loose - curl * 0.30 * loose;
    float wide = mix(0.010, 0.145, loose);
    return exp(-x * x / (wide * wide)) * mix(1.0, 0.34, loose);
  }
  void main() {
    float h = vUv.y;
    float torn = texture2D(noise, vec2(vUv.x * 0.7 + seed, h * 0.9 - time * 0.10)).r;
    float k = strand(-1.0, h) + 0.7 * strand(1.0, h);
    k *= mix(1.0, smoothstep(0.25, 0.8, torn) * 1.5, smoothstep(0.15, 0.7, h));
    k *= smoothstep(0.0, 0.03, h) * (1.0 - smoothstep(0.55, 1.0, h));
    k *= smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
    gl_FragColor = vec4(vec3(0.62, 0.60, 0.60), clamp(k * 0.38, 0.0, 0.5));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const RISES = 0.72
const SPREADS = 0.42

/** A brass dish with a cigar across its lip, its lit end inward. */
function buildAsh() {
  const dish = new THREE.LatheGeometry([...DISH], 20)
  const lay = (g: THREE.BufferGeometry, along: number) =>
    g
      .rotateZ(Math.PI / 2)
      .translate(along, 0, 0)
      .rotateZ(0.16)
      .translate(0.02, 0.022, 0)
  const leaf = lay(new THREE.CylinderGeometry(0.0085, 0.0078, 0.088, 10), 0.026)
  const band = lay(new THREE.CylinderGeometry(0.0088, 0.0088, 0.011, 10), 0.044)
  const ash = lay(new THREE.CylinderGeometry(0.0082, 0.0074, 0.013, 9), -0.0245)
  const ember = lay(new THREE.CylinderGeometry(0.0086, 0.0086, 0.0024, 9), -0.0172)
  const brass = mergeGeometries([dish, band])
  dish.dispose()
  band.dispose()
  return { brass, leaf, ash, ember }
}

function Cigar({
  at,
  turn,
  seed,
  noise,
  clock,
}: {
  at: readonly [number, number, number]
  turn: number
  seed: number
  noise: THREE.Texture
  clock: RefObject<Clock>
}) {
  const made = useMemo(() => {
    // No two burn alike.
    const rises = RISES * (1 - 0.7 * seed)
    const smoke = new THREE.PlaneGeometry(SPREADS, rises).translate(0, rises / 2, 0)
    return {
      ...buildAsh(),
      smoke,
      plume: new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, seed: { value: seed }, noise: { value: noise } },
        vertexShader: PLUME_VERTEX,
        fragmentShader: PLUME_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
      lit: new THREE.MeshBasicMaterial({ color: '#ff5a1e' }),
    }
  }, [seed, noise])
  useEffect(
    () => () => {
      for (const thing of Object.values(made)) thing.dispose()
    },
    [made],
  )
  useFrame(() => {
    const t = clock.current.now
    if (made.plume.uniforms.time) made.plume.uniforms.time.value = t
    // It glows and dulls on its own, as they do when nobody is drawing on them.
    made.lit.color.setRGB(1.5 + 0.7 * Math.sin(t * 0.9 + seed * 9), 0.32, 0.07)
  })
  return (
    <group position={[at[0], at[1], at[2]]} rotation-y={turn}>
      <mesh geometry={made.brass} castShadow>
        <meshStandardMaterial color="#a87a3a" metalness={1} roughness={0.32} side={2} />
      </mesh>
      <mesh geometry={made.leaf} castShadow>
        <meshStandardMaterial color="#3b2013" roughness={0.75} />
      </mesh>
      <mesh geometry={made.ash}>
        <meshStandardMaterial color="#8f8a84" roughness={1} />
      </mesh>
      <mesh geometry={made.ember} material={made.lit} />
      <mesh
        name={AIR}
        geometry={made.smoke}
        material={made.plume}
        position={[-0.01, 0.024, 0]}
        frustumCulled={false}
        renderOrder={3}
      />
    </group>
  )
}

/** Seconds a breath of smoke takes to go to nothing. */
const HANGS = 4.2
const BREATH_VERTEX = /* glsl */ `
  uniform float age;
  uniform vec3 to;
  varying vec2 vUv;
  varying float vThick;
  void main() {
    vUv = uv;
    float gone = 1.0 - exp(-age * 1.1);
    vec4 at = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    at.xyz += to * (0.05 + 0.42 * gone) + vec3(0.0, 0.05 * age * age * 0.35, 0.0);
    vec4 eye = viewMatrix * at;
    eye.xy += position.xy * (0.045 + 0.34 * gone);
    // A camera close to it looks through it: from across the table it is a cloud, from beside it a haze.
    vThick = mix(0.2, 1.0, smoothstep(0.9, 3.3, -eye.z));
    gl_Position = projectionMatrix * eye;
  }
`
const BREATH_FRAGMENT = /* glsl */ `
  uniform float age;
  uniform float time;
  uniform sampler2D noise;
  varying vec2 vUv;
  varying float vThick;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float torn = texture2D(noise, vUv * 0.32 + vec2(time * 0.012, age * 0.05)).r;
    float fine = texture2D(noise, vUv * 0.9 - vec2(age * 0.07, 0.0)).r;
    float edge = length(p) + (torn - 0.5) * 1.5 + (fine - 0.5) * 0.5;
    float k = smoothstep(0.85, 0.05, edge) * smoothstep(1.0, 0.72, length(p));
    float life = smoothstep(0.0, 0.5, age) * pow(max(0.0, 1.0 - age / ${HANGS.toFixed(1)}), 1.6);
    gl_FragColor = vec4(vec3(0.54, 0.50, 0.47), min(0.7, k * life * 1.1) * vThick);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** What comes off a cigar in somebody's hand, and what they breathe out after drawing on it. */
export function HeldSmoke({
  lit,
  clock,
  facing,
  since,
}: {
  lit: Lit
  clock: RefObject<Clock>
  facing: number
  /** Seconds since they last began to breathe out, or less than nothing. */
  since: (t: number) => number
}) {
  const plume = useRef<THREE.Mesh>(null)
  const breath = useRef<THREE.Mesh>(null)
  const made = useMemo(() => {
    const noise = smokeTexture()
    const flat = { transparent: true, depthWrite: false }
    return {
      noise,
      rising: new THREE.PlaneGeometry(SPREADS * 0.7, RISES * 0.75).translate(0, RISES * 0.375, 0),
      sheet: new THREE.PlaneGeometry(1, 1),
      thread: new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, seed: { value: 0.62 }, noise: { value: noise } },
        vertexShader: PLUME_VERTEX,
        fragmentShader: PLUME_FRAGMENT,
        ...flat,
      }),
      cloud: new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          age: { value: 0 },
          to: { value: new THREE.Vector3(Math.sin(facing) * 0.8, 0.5, Math.cos(facing) * 0.8) },
          noise: { value: noise },
        },
        vertexShader: BREATH_VERTEX,
        fragmentShader: BREATH_FRAGMENT,
        ...flat,
      }),
    }
  }, [facing])
  useEffect(
    () => () => {
      for (const thing of Object.values(made)) thing.dispose()
    },
    [made],
  )
  useFrame(() => {
    const t = clock.current.now
    plume.current?.position.copy(lit.at)
    breath.current?.position.copy(lit.mouth)
    if (made.thread.uniforms.time) made.thread.uniforms.time.value = t
    const age = since(t)
    if (breath.current !== null) breath.current.visible = age > 0 && age < HANGS
    if (made.cloud.uniforms.time) made.cloud.uniforms.time.value = t
    if (made.cloud.uniforms.age) made.cloud.uniforms.age.value = age
  })
  return (
    <>
      <mesh
        name={AIR}
        ref={plume}
        geometry={made.rising}
        material={made.thread}
        frustumCulled={false}
        renderOrder={3}
      />
      <mesh
        name={AIR}
        ref={breath}
        geometry={made.sheet}
        material={made.cloud}
        frustumCulled={false}
        renderOrder={4}
      />
    </>
  )
}

/** The corners of the picture fall away, as they do in a room with one lamp. */
function Corners() {
  const made = useMemo(
    () => ({
      sheet: new THREE.PlaneGeometry(2, 2),
      dark: new THREE.ShaderMaterial({
        vertexShader:
          'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader:
          'varying vec2 vAt; void main() { float d = length(vAt * vec2(0.86, 0.78)); gl_FragColor = vec4(0.012, 0.008, 0.012, 0.58 * smoothstep(0.56, 1.24, d)); }',
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const thing of Object.values(made)) thing.dispose()
    },
    [made],
  )
  return (
    <mesh
      name={AIR}
      geometry={made.sheet}
      material={made.dark}
      frustumCulled={false}
      renderOrder={9}
    />
  )
}

export function Smoke({ clock }: { clock: RefObject<Clock> }) {
  const made = useMemo(() => {
    const sheets = SHEETS.map((z) => new THREE.PlaneGeometry(WIDE, TALL).translate(0, 1.6, z))
    const haze = mergeGeometries(sheets)
    for (const sheet of sheets) sheet.dispose()
    const noise = smokeTexture()
    return {
      haze,
      noise,
      air: new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          veil: VEIL,
          passing: OUTSIDE.passing,
          noise: { value: noise },
        },
        vertexShader: HAZE_VERTEX,
        fragmentShader: HAZE_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    }
  }, [])
  useEffect(
    () => () => {
      for (const thing of Object.values(made)) thing.dispose()
    },
    [made],
  )
  useFrame(() => {
    if (made.air.uniforms.time) made.air.uniforms.time.value = clock.current.now
  })
  return (
    <>
      <mesh
        name={AIR}
        geometry={made.haze}
        material={made.air}
        frustumCulled={false}
        renderOrder={2}
      />
      <Corners />
      {ashAt().map(({ at, turn }, i) => (
        <Cigar
          key={at.join()}
          at={at}
          turn={turn}
          seed={i * 0.37}
          noise={made.noise}
          clock={clock}
        />
      ))}
    </>
  )
}
