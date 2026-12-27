/**
 * The train as it is from outside: a black iron engine and the coaches behind it, built elsewhere and
 * brought in as files, and the one surface all of it has. It is close to the camera for five seconds and
 * is what those seconds are about, so it has light of its own kinds: the moon along its edges, the
 * northern lights lying in its iron, and lanterns on whatever is near them.
 */

import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { TRAIN_FILES } from '@/lib/night-train'

export interface TrainParts {
  engine: THREE.BufferGeometry
  wheel: THREE.BufferGeometry
  rod: THREE.BufferGeometry
  coach: THREE.BufferGeometry
  /** The one the game is in, which has holes where its windows are. */
  ours: THREE.BufferGeometry
}

/** One named part of a file, with its colours and finish called what the surface calls them. */
function part(scene: THREE.Object3D, name: string): THREE.BufferGeometry {
  scene.updateMatrixWorld(true)
  let found: THREE.Mesh | null = null
  scene.getObjectByName(name)?.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) found ??= node as THREE.Mesh
  })
  if (found === null) throw new Error(`The train has no ${name}`)
  const { geometry, matrixWorld } = found as THREE.Mesh
  const made = new THREE.BufferGeometry()
  made.setIndex(geometry.getIndex())
  const [at, facing] = [geometry.getAttribute('position'), geometry.getAttribute('normal')]
  made.setAttribute('position', at as THREE.BufferAttribute)
  made.setAttribute('normal', facing as THREE.BufferAttribute)
  made.setAttribute('paint', geometry.getAttribute('color') as THREE.BufferAttribute)
  made.setAttribute('finish', geometry.getAttribute('uv') as THREE.BufferAttribute)
  if (!matrixWorld.equals(new THREE.Matrix4())) made.applyMatrix4(matrixWorld)
  made.computeBoundingSphere()
  return made
}

let coming: Promise<TrainParts> | null = null
/** Long enough for a slow line, and not so long that the table is kept waiting for a view, in milliseconds. */
const ENOUGH = 25_000
export function trainParts(): Promise<TrainParts> {
  coming ??= (async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const late = new Promise<never>((_, fail) => {
      setTimeout(() => fail(new Error('The train is late')), ENOUGH)
    })
    const [engine, coach] = await Promise.race([
      Promise.all([loader.loadAsync(TRAIN_FILES.engine), loader.loadAsync(TRAIN_FILES.coach)]),
      late,
    ])
    return {
      engine: part(engine.scene, 'engine'),
      wheel: part(engine.scene, 'wheel'),
      rod: part(engine.scene, 'rod'),
      coach: part(coach.scene, 'coach'),
      ours: part(coach.scene, 'ours'),
    }
  })()
  // One that did not come may come the next time.
  coming.catch(() => {
    coming = null
  })
  return coming
}

/** The train once it has come, `null` until then, or `false` if it will not. */
export function useTrainParts(wanted: boolean): TrainParts | false | null {
  const [parts, setParts] = useState<TrainParts | false | null>(null)
  useEffect(() => {
    if (!wanted) return
    let over = false
    trainParts().then(
      (came) => over || setParts(came),
      () => over || setParts(false),
    )
    return () => {
      over = true
    }
  }, [wanted])
  return parts
}

/** Lamps that light what is near them: where, how far they reach, and their colour. */
export interface Lantern {
  at: readonly [number, number, number]
  reach: number
  colour: string
  much: number
}

const VERTEX = /* glsl */ `
  attribute vec4 paint;
  attribute vec2 finish;
  varying vec3 vWorld;
  varying vec3 vFacing;
  varying vec4 vPaint;
  varying vec2 vFinish;
  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 facing = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      facing = mat3(instanceMatrix) * facing;
    #endif
    p = modelMatrix * p;
    vFacing = facing;
    vWorld = p.xyz;
    vPaint = paint;
    vFinish = finish;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`
const FRAGMENT = (lanterns: number) => /* glsl */ `
  uniform float time;
  uniform vec3 lanternAt[${lanterns}];
  uniform vec4 lanternLit[${lanterns}];
  varying vec3 vWorld;
  varying vec3 vFacing;
  varying vec4 vPaint;
  varying vec2 vFinish;
  const vec3 MOON = normalize(vec3(-0.52, 0.50, -0.70));
  const vec3 FILL = normalize(vec3(0.35, 0.40, 0.85));
  const vec3 AHEAD = normalize(vec3(0.86, 0.34, 0.38));
  const vec3 HAZE = vec3(0.050, 0.092, 0.150);
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // What polished iron has in it out here: snow below, haze along the hills, the lights over them, the dark above.
  vec3 around(vec3 d, float rough) {
    float soft = 0.05 + 0.5 * rough;
    vec3 snow = mix(vec3(0.20, 0.27, 0.38), vec3(0.40, 0.50, 0.64), smoothstep(-0.9, -0.1, d.y));
    vec3 over = mix(HAZE * 1.5, vec3(0.012, 0.022, 0.050), smoothstep(0.0, 0.7, d.y));
    float veil = smoothstep(0.05, 0.05 + soft + 0.12, d.y) * smoothstep(0.95, 0.45, d.y);
    float fold = mix(noise(d.xz * vec2(5.0, 3.0) + vec2(time * 0.10, 0.0)), 0.5, rough);
    over += vec3(0.05, 0.46, 0.33) * veil * (0.25 + 1.1 * fold * fold);
    vec3 seen = mix(snow, over, smoothstep(-soft, soft * 0.6, d.y + 0.03));
    // Light a long way off behind the moon, too broad to be its own spot.
    seen += vec3(0.42, 0.52, 0.72) * pow(max(dot(d, MOON), 0.0), mix(14.0, 4.0, rough)) * 0.8;
    return seen;
  }
  float shine(vec3 n, vec3 l, vec3 eye, float rough) {
    vec3 h = normalize(l + eye);
    float a = rough * rough, a2 = a * a;
    float nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = max(dot(n, eye), 0.02);
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float k = (rough + 1.0) * (rough + 1.0) / 8.0;
    return min(a2 / (3.1416 * d * d) * nl / (4.0 * (nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)), 9.0);
  }
  void main() {
    vec3 ray = vWorld - cameraPosition;
    float far = length(ray);
    vec3 eye = -ray / far;
    vec3 n = normalize(vFacing);
    if (dot(n, eye) < -0.25) n = -n;
    float made = vFinish.x, glow = vFinish.y, open = vPaint.a;
    float metal = smoothstep(0.7, 1.0, made);
    float rough = made < 0.5 ? mix(0.85, 0.34, made * 2.0) : made < 1.0 ? mix(0.34, 0.40, made * 2.0 - 1.0) : mix(0.40, 0.22, min(made * 2.0 - 2.0, 1.0));
    // No two plates of it were rolled alike.
    float worn = noise(vWorld.xy * 3.1 + vWorld.z * 2.0) * 0.6 + noise(vWorld.xy * 11.0 - vWorld.z * 7.0) * 0.4;
    rough = clamp(rough + (worn - 0.5) * 0.22 * step(0.2, made), 0.16, 1.0);
    // Edges finer than a point of the picture would only glitter.
    vec3 turn = fwidth(n);
    rough = sqrt(clamp(rough * rough + 0.45 * dot(turn, turn), 0.0, 1.0));
    vec3 tint = vPaint.rgb;
    // What would be painted red is ink, what would be gilt is old silver, and what would be ruby burns cold.
    float grey = dot(tint, vec3(0.3, 0.59, 0.11));
    if (glow > 0.2 && tint.g < tint.r * 0.4) tint = vec3(0.10, 0.50, 0.66) * tint.r * 1.15;
    else if (glow < 0.2) {
      float red = smoothstep(1.35, 2.4, tint.r / max(tint.g, 0.004)) * (1.0 - metal);
      tint = mix(tint, vec3(0.62, 0.60, 0.92) * grey * 0.8, red);
      tint = mix(tint, vec3(0.86, 0.95, 1.08) * grey * 0.78, metal * 0.82);
      tint = mix(tint, vec3(0.80, 0.90, 1.10) * grey * 0.7, (1.0 - metal) * (1.0 - red) * 0.6);
    }
    // A lamp seen through a pane is the colour of its flame, however bright.
    if (glow > 0.2 && glow < 1.9 && tint.g > tint.r * 0.4) tint *= vec3(0.84, 0.25, 0.14);
    vec3 f0 = mix(vec3(0.05), max(tint * 1.5, vec3(0.10, 0.115, 0.14)), metal);
    float nv = max(dot(n, eye), 0.0);
    vec3 f = f0 + (max(vec3(1.0 - rough * 0.8), f0) - f0) * pow(1.0 - nv, 5.0);

    vec3 fall = mix(vec3(0.050, 0.066, 0.098), vec3(0.070, 0.150, 0.180), n.y * 0.5 + 0.5) * 1.25 * open;
    float moon = max(dot(n, MOON), 0.0);
    fall += vec3(0.62, 0.74, 1.0) * moon * 0.95 * mix(open, 1.0, 0.5);
    fall += vec3(0.42, 0.62, 0.82) * max(dot(n, FILL), 0.0) * 0.26 * open;
    fall += vec3(0.30, 0.66, 0.66) * max(dot(n, AHEAD), 0.0) * 0.24 * open;
    vec3 colour = tint * fall * (1.0 - 0.72 * metal);
    float shut = mix(open * open, 1.0, 0.22 * open);
    colour += around(reflect(-eye, n), rough) * f * shut * 1.35;
    colour += vec3(0.78, 0.88, 1.0) * f * shine(n, MOON, eye, rough) * 3.4 * mix(open, 1.0, 0.4);
    colour += vec3(0.42, 0.66, 0.80) * f * shine(n, FILL, eye, max(rough, 0.3)) * 0.7 * open;
    colour += vec3(0.30, 0.70, 0.72) * f * shine(n, AHEAD, eye, max(rough, 0.3)) * 0.8 * open;
    for (int i = 0; i < ${lanterns}; i++) {
      vec3 to = lanternAt[i] - vWorld;
      float d2 = dot(to, to), reach = lanternLit[i].w;
      if (d2 > reach * reach * 9.0) continue;
      vec3 l = to / sqrt(d2 + 0.0001);
      float much = 1.0 / (1.0 + 4.0 * d2 / (reach * reach)) * smoothstep(9.0, 4.0, d2 / (reach * reach));
      colour += lanternLit[i].rgb * much * open * (tint * max(dot(n, l) * 0.8 + 0.2, 0.0) + f * shine(n, l, eye, max(rough, 0.3)) * 0.9);
    }
    // Hoar on whatever has lain flat all night.
    float hoar = smoothstep(0.55, 0.95, n.y) * smoothstep(0.42, 0.72, worn) * open * step(glow, 0.05) * 0.30;
    colour = mix(colour, vec3(0.52, 0.64, 0.80) * (0.34 + 0.85 * moon), hoar);
    colour += tint * glow * (1.0 + 0.05 * sin(time * 7.0 + vWorld.x * 3.0));
    float deep = 1.0 - exp(-far * 0.0021);
    colour = mix(colour, HAZE + vec3(0.10, 0.13, 0.17) * pow(max(dot(-eye, MOON), 0.0), 6.0), deep);
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function trainSurface(
  time: { value: number },
  lanterns: readonly Lantern[],
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      time,
      lanternAt: { value: lanterns.map(({ at }) => new THREE.Vector3(...at)) },
      lanternLit: {
        value: lanterns.map(({ colour, much, reach }) => {
          const { r, g, b } = new THREE.Color(colour)
          return new THREE.Vector4(r * much, g * much, b * much, reach)
        }),
      },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(lanterns.length),
    side: THREE.DoubleSide,
  })
}
