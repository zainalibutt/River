'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { tableSound } from '@/lib/table-sound'
import { room } from './acoustics'
import { FAR, HALF, HEAD, NEAR, SILL } from './carriage'
import type { Clock } from './character'
import { finished } from './lens'
import { FLAT } from './light'
import { journey } from './loading'
import { OUTSIDE } from './outside'
import { LENGTH, lightsUp } from './secret'
import { HERO, HERO_AT } from './stage'
import type { Mood } from './train'
import { printAt, tunnelAt, type Tunnel as Under } from './tunnel'
import { under } from './tunnel-sound'

/** The plane the glass gives the room back from, just inside the country. */
const GLASS = FAR - 0.04
/** How big its picture of the room is, and how far down the room's own lights go. */
const [WIDE, HIGH] = [1120, 630]
const DOWN = 0.5

const SHEET_VERTEX = /* glsl */ `
  uniform mat4 seenBy;
  varying vec4 vSeen;
  varying vec3 vAt;
  void main() {
    vec4 at = modelMatrix * vec4( position, 1.0 );
    vAt = at.xyz;
    vSeen = seenBy * at;
    gl_Position = projectionMatrix * viewMatrix * at;
  }`
const SHEET_FRAGMENT = /* glsl */ `
  uniform sampler2D seen;
  uniform float from, to, since, lampAt, bright, glass;
  varying vec4 vSeen;
  varying vec3 vAt;
  float speck( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    vec4 n = fract( sin( vec4( 0.0, 1.0, 57.0, 58.0 ) + dot( i, vec2( 1.0, 57.0 ) ) ) * 43758.5453 );
    return mix( mix( n.x, n.y, f.x ), mix( n.z, n.w, f.x ), f.y );
  }
  void main() {
    // The mouth of it is a ragged edge of stone, going by.
    float rough = 0.10 * speck( vec2( vAt.y * 9.0, 3.0 ) );
    if ( vAt.x + rough < from || vAt.x + rough > to ) discard;
    float edge = exp( -4.0 * abs( vAt.x + rough - from ) ) + exp( -4.0 * abs( vAt.x + rough - to ) );
    // Brick at a distance the eye can only follow for as long as a lamp is on it.
    vec2 wall = vec2( vAt.x + since * 19.0, vAt.y );
    float streak = 0.55 * speck( vec2( wall.x * 0.5, wall.y * 24.0 ) ) + 0.45 * speck( vec2( wall.x * 1.6, wall.y * 60.0 ) );
    float near = ( vAt.x - lampAt ) / 1.15;
    float lit = bright * exp( -near * near ) * exp( -1.8 * abs( vAt.y - 1.75 ) );
    vec3 colour = vec3( 0.020, 0.024, 0.032 ) + vec3( 0.030, 0.034, 0.042 ) * streak;
    colour += vec3( 1.0, 0.62, 0.30 ) * lit * ( 0.16 + 0.5 * streak );
    float core = ( vAt.x - lampAt ) / 0.42;
    colour += vec3( 1.0, 0.80, 0.52 ) * bright * exp( -core * core - 420.0 * ( vAt.y - 1.80 ) * ( vAt.y - 1.80 ) );
    colour += vec3( 0.16, 0.18, 0.22 ) * edge;
    vec3 back = texture2D( seen, vSeen.xy / vSeen.w ).rgb;
    // Old glass: it swims a little, and is darker than the room.
    colour += glass * back * 0.78 * ( 1.0 - 0.45 * lit );
    gl_FragColor = vec4( colour, 1.0 );
  }`

/** A palm and five fingers in the frost, from outside. */
const PRINT_FRAGMENT = /* glsl */ `
  uniform float much;
  varying vec3 vAt;
  uniform vec3 middle;
  float rod( vec2 p, vec2 a, vec2 b, float r ) {
    vec2 d = b - a, q = p - a;
    return length( q - d * clamp( dot( q, d ) / dot( d, d ), 0.0, 1.0 ) ) - r;
  }
  void main() {
    vec2 p = ( vAt.xy - middle.xy ) / 0.105;
    p = mat2( 0.96, 0.28, -0.28, 0.96 ) * p;
    float d = length( ( p - vec2( 0.0, -0.28 ) ) / vec2( 0.92, 1.0 ) ) - 0.40;
    d = min( d, rod( p, vec2( -0.30, 0.12 ), vec2( -0.42, 0.74 ), 0.082 ) );
    d = min( d, rod( p, vec2( -0.10, 0.18 ), vec2( -0.13, 0.94 ), 0.088 ) );
    d = min( d, rod( p, vec2( 0.10, 0.17 ), vec2( 0.16, 0.90 ), 0.086 ) );
    d = min( d, rod( p, vec2( 0.29, 0.08 ), vec2( 0.44, 0.66 ), 0.076 ) );
    d = min( d, rod( p, vec2( 0.34, -0.36 ), vec2( 0.80, 0.06 ), 0.088 ) );
    float grain = 0.75 + 0.25 * fract( sin( dot( floor( vAt.xy * 900.0 ), vec2( 12.9, 78.2 ) ) ) * 43758.5 );
    float on = smoothstep( 0.035, -0.05, d ) * ( 0.55 + 0.45 * smoothstep( -0.22, 0.0, d ) );
    // Where the hand was dragged off.
    float drag = smoothstep( 0.09, -0.02, abs( p.x + 0.13 ) - 0.05 ) * smoothstep( -0.6, -0.8, p.y ) * smoothstep( -2.0, -0.7, p.y );
    float halo = 0.35 * smoothstep( 1.25, 0.1, length( p * vec2( 0.9, 0.8 ) ) );
    gl_FragColor = vec4( vec3( 0.74, 0.88, 0.98 ), much * grain * ( 0.62 * max( on, 0.6 * drag ) + 0.32 * halo ) );
  }`

/** What the dead are drawn in: the dark, with cold light along every edge of them. */
export function spirit(): THREE.MeshLambertMaterial {
  const made = new THREE.MeshLambertMaterial({ color: '#02060a', flatShading: false })
  made.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      float facing = abs( dot( normal, normalize( vViewPosition ) ) );
      float along = pow( 1.0 - facing, 2.6 );
      totalEmissiveRadiance += vec3( 0.42, 1.0, 0.94 ) * along * 1.5 + vec3( 0.006, 0.026, 0.034 );`,
    )
  }
  made.customProgramCacheKey = () => 'river-spirit'
  return made
}

/** Somebody in a long coat and a tall hat, with nothing of a face but where the eyes would be. */
export function strangerOf(dark: THREE.Material) {
  const lathe = (points: readonly (readonly [number, number])[], round: number) =>
    new THREE.LatheGeometry(
      points.map(([x, y]) => new THREE.Vector2(x, y)),
      round,
    )
  const cloak = lathe([[0.36, 0], [0.33, 0.35], [0.27, 0.8], [0.25, 1.1], [0.27, 1.28], [0.235, 1.4], [0.13, 1.47], [0.075, 1.5], [0.07, 1.56]], 18).scale(1, 1, 0.62) // biome-ignore format: a profile
  const collar = lathe([[0.1, 1.44], [0.15, 1.5], [0.165, 1.6]], 14).scale(1, 1, 0.8) // biome-ignore format: a profile
  const head = new THREE.SphereGeometry(0.098, 18, 14).scale(0.92, 1.22, 1).translate(0, 1.63, 0.01)
  const body = new THREE.Mesh(mergeGeometries([cloak, collar, head]) as THREE.BufferGeometry, dark)
  const hat = new THREE.Mesh(
    lathe([[0, 0.24], [0.108, 0.24], [0.112, 0.22], [0.098, 0.02], [0.1, 0.012], [0.175, 0.004], [0.178, -0.004], [0, -0.004]], 22), // biome-ignore format: a profile
    dark,
  )
  const arm = new THREE.Mesh(
    mergeGeometries([
      new THREE.CapsuleGeometry(0.05, 0.24, 4, 10).translate(0, -0.12, 0),
      new THREE.SphereGeometry(0.045, 10, 8).scale(1, 1.3, 0.6).translate(0, -0.3, 0),
    ]) as THREE.BufferGeometry,
    dark,
  )
  const ember = new THREE.MeshBasicMaterial({ color: '#ff7a3c', toneMapped: false })
  const eyes = new THREE.Mesh(
    mergeGeometries(
      [-0.036, 0.036].map((x) => new THREE.SphereGeometry(0.0095, 8, 6).translate(x, 1.645, 0.1)),
    ) as THREE.BufferGeometry,
    ember,
  )
  const root = new THREE.Group()
  root.add(body, hat, arm, eyes)
  root.visible = false
  return {
    root,
    pose({ stranger, hat: lifted, since }: Pick<Under, 'stranger' | 'hat' | 'since'>) {
      // He comes up out of the dark behind the chair, and leans in.
      root.position.set(
        HERO_AT.x + 0.44,
        -0.35 * (1 - stranger),
        HERO_AT.z + 0.62 - 0.16 * stranger,
      )
      root.rotation.set(-0.03 - 0.05 * lifted, Math.PI - 0.12, 0.012 * Math.sin(since * 1.3))
      hat.position.set(-0.02 * lifted, 1.715 + 0.15 * lifted, -0.01 + 0.03 * lifted)
      hat.rotation.set(0.3 * lifted, 0, 0.35 * lifted)
      arm.position.set(-0.23, 1.33, 0.06)
      arm.rotation.set(-0.25 - 0.55 * lifted, 0, -0.18 - 2.35 * lifted)
      eyes.visible = stranger > 0.6
    },
    dispose() {
      ember.dispose()
      for (const part of [body, hat, arm, eyes]) part.geometry.dispose()
    },
  }
}

const [point, forward, target] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const wall = new THREE.Plane()
const [cut, corner] = [new THREE.Vector4(), new THREE.Vector4()]
/** The eye that would see through the glass what is seen in it, with everything this side of the glass cut off. */
function across(eye: THREE.Camera, into: THREE.PerspectiveCamera, seenBy: THREE.Matrix4) {
  point.setFromMatrixPosition(eye.matrixWorld)
  forward.set(0, 0, -1).transformDirection(eye.matrixWorld).add(point)
  into.up.set(0, 1, 0).transformDirection(eye.matrixWorld)
  into.up.z *= -1
  into.position.set(point.x, point.y, 2 * GLASS - point.z)
  into.lookAt(target.set(forward.x, forward.y, 2 * GLASS - forward.z))
  into.updateMatrixWorld()
  into.projectionMatrix.copy((eye as THREE.PerspectiveCamera).projectionMatrix)
  seenBy
    .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(into.projectionMatrix)
    .multiply(into.matrixWorldInverse)
  // The curtains and the wall itself are nearer to it than the room is: its near plane is laid past them.
  wall.setFromNormalAndCoplanarPoint(target.set(0, 0, 1), point.set(0, 0, FAR + 0.34))
  wall.applyMatrix4(into.matrixWorldInverse)
  cut.set(wall.normal.x, wall.normal.y, wall.normal.z, wall.constant)
  const { elements: p } = into.projectionMatrix
  corner.set(
    (Math.sign(cut.x) + p[8]) / p[0],
    (Math.sign(cut.y) + p[9]) / p[5],
    -1,
    (1 + p[10]) / p[14],
  )
  cut.multiplyScalar(2 / cut.dot(corner))
  p[2] = cut.x
  p[6] = cut.y
  p[10] = cut.z + 1
  p[14] = cut.w
  into.projectionMatrixInverse.copy(into.projectionMatrix).invert()
}

export function Tunnel({
  clock,
  mood,
  calm: decisions,
  called = null,
  quiet = null,
}: {
  clock: RefObject<Clock>
  mood?: RefObject<Mood> | undefined
  /** When the viewer is deciding: the room keeps its lights then. */
  calm: readonly (readonly [from: number, to: number])[]
  called?: number | null
  /** When the other train was last called: one thing at a time. */
  quiet?: number | null
}) {
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  const sheets = useRef<THREE.Group>(null)
  const print = useRef<THREE.Mesh>(null)
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const made = useMemo(() => {
    const seen = new THREE.WebGLRenderTarget(WIDE, HIGH, { type: THREE.HalfFloatType, samples: 2 })
    finished(seen)
    const sheet = new THREE.ShaderMaterial({
      uniforms: {
        seen: { value: seen.texture },
        seenBy: { value: new THREE.Matrix4() },
        ...Object.fromEntries(
          ['from', 'to', 'since', 'lampAt', 'bright', 'glass'].map((name) => [name, { value: 0 }]),
        ),
      },
      vertexShader: SHEET_VERTEX,
      fragmentShader: SHEET_FRAGMENT,
      toneMapped: false,
    })
    // The windows behind the viewer have the hill outside them too, and nothing in them.
    const plain = sheet.clone()
    plain.uniforms.seen = { value: null }
    const hand = new THREE.ShaderMaterial({
      uniforms: {
        much: { value: 0 },
        middle: { value: new THREE.Vector3(-1.62, 1.52, 0) },
        seenBy: { value: new THREE.Matrix4() },
      },
      vertexShader: SHEET_VERTEX,
      fragmentShader: PRINT_FRAGMENT,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    const dead = spirit()
    /** All that is left of anybody's eyes. */
    const eyes = new THREE.MeshBasicMaterial({ color: '#c9fff4', toneMapped: false })
    return { seen, sheet, plain, hand, dead, eyes, stranger: strangerOf(dead) }
  }, [])
  useEffect(
    () => () => {
      made.seen.dispose()
      for (const thing of [made.sheet, made.plain, made.hand, made.dead, made.eyes]) thing.dispose()
      made.stranger.dispose()
    },
    [made],
  )

  const now = (): Under | null => {
    const t = clock.current.now
    if (quiet !== null && t >= quiet && t < quiet + LENGTH) return null
    const u = tunnelAt(t, called)
    return u !== null && still ? { ...u, lamp: { x: 0, bright: 0 }, living: 0 } : u
  }
  const dimmed = useRef<{ was: number; set: number } | null>(null)
  useFrame(() => {
    if (mood === undefined) return
    const down = (now()?.dark ?? 0) * DOWN * lightsUp(decisions, clock.current.now)
    if (down === 0 && dimmed.current === null) return
    const was = mood.current.dim === dimmed.current?.set ? dimmed.current.was : mood.current.dim
    const set = Math.max(was, down)
    mood.current.dim = set
    dimmed.current = down === 0 ? null : { was, set }
  }, -0.45)

  const heard = useRef<{ last: number | null; stop: (() => void) | null }>({ last: null, stop: null }) // biome-ignore format: one thing
  useEffect(() => () => heard.current.stop?.(), [])

  const eye = useMemo(() => new THREE.PerspectiveCamera(), [])
  const swapped = useRef<{ mesh: THREE.Mesh; was: THREE.Material | THREE.Material[] }[]>([])
  /** Everybody but the viewer, as they are in the glass. */
  const haunt = () => {
    scene.traverse((node) => {
      if (node.userData.person === undefined || node.userData.person === HERO) return
      node.traverse((part) => {
        const mesh = part as THREE.Mesh
        if (!mesh.isMesh) return
        swapped.current.push({ mesh, was: mesh.material })
        mesh.material = mesh.name.endsWith('_eyes') ? made.eyes : made.dead
      })
    })
  }
  const restore = () => {
    for (const { mesh, was } of swapped.current) mesh.material = was
    swapped.current = []
  }

  // Built behind the curtain, once everybody is in their chair: a tunnel is no time to wait for a shader,
  // and nor is the way in.
  const ready = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, whenever the people have come
  useEffect(() => {
    let looked = 0
    const timer = window.setInterval(() => {
      if (ready.current) return window.clearInterval(timer)
      const people: THREE.Object3D[] = []
      scene.traverse((node) => {
        if (node.userData.person !== undefined && node.userData.person !== HERO) people.push(node)
      })
      if (people.length === 0 || (people.length < 3 && looked++ < 6)) return
      window.clearInterval(timer)
      ready.current = true
      haunt()
      made.stranger.root.visible = true
      const drawn = gl.getRenderTarget()
      gl.setRenderTarget(made.seen)
      try {
        // Only what is seen nowhere else: the room itself is being built as it is, and once is enough.
        for (const one of [...people, made.stranger.root]) gl.compile(one, eye, scene)
      } finally {
        gl.setRenderTarget(drawn)
        made.stranger.root.visible = false
        restore()
      }
    }, 400)
    return () => window.clearInterval(timer)
  }, [])

  /** Takes the picture that is in the glass, with nothing in it that is drawn on the glass. */
  const draw = (camera: THREE.Camera, u: Under) => {
    const sheet = sheets.current
    if (sheet === null) return
    camera.updateMatrixWorld()
    across(camera, eye, made.sheet.uniforms.seenBy?.value as THREE.Matrix4)
    const { root, pose } = made.stranger
    pose(u)
    const [target, shade, up] = [gl.getRenderTarget(), gl.shadowMap.autoUpdate, sheet.visible]
    root.visible = u.stranger > 0 && u.living < 0.5
    sheet.visible = false
    if (u.living < 0.5) haunt()
    gl.shadowMap.autoUpdate = false
    gl.setRenderTarget(made.seen)
    gl.clear()
    gl.render(scene, eye)
    gl.setRenderTarget(target)
    gl.shadowMap.autoUpdate = shade
    restore()
    root.visible = false
    sheet.visible = up
  }
  /** Pictures of it taken while the room is being made ready: what is used for the first time is late. */
  const tried = useRef(0)

  // After everybody has moved, the camera too, and before the room is drawn.
  useFrame(({ camera }) => {
    const { now: t } = clock.current
    const u = now()
    const last = heard.current.last
    heard.current.last = t
    if (u !== null && last !== null && last <= t - u.since && t - last < 1) {
      const out = tableSound.output()
      if (out !== null && out.context.state === 'running' && !tableSound.isMuted()) {
        heard.current.stop?.()
        heard.current.stop = under(out.context, room(out.context, out.master).far, still)
      }
    }
    if (print.current !== null) {
      const much = printAt(t, called)
      print.current.visible = much > 0.004
      if (made.hand.uniforms.much) made.hand.uniforms.much.value = much
    }
    if (sheets.current === null) return
    if (journey.progress.phase === 'loading' && tried.current < 6) {
      const seen = tunnelAt(6, tried.current++ % 2 ? 0 : 5.5)
      if (seen !== null) draw(camera, seen)
    }
    sheets.current.visible = u !== null
    if (u === null) return
    ready.current = true
    for (const { uniforms } of [made.sheet, made.plain]) {
      const set = (name: string, value: number) => {
        const uniform = uniforms[name]
        if (uniform !== undefined) uniform.value = value
      }
      set('from', u.from)
      set('to', u.to)
      set('since', u.since)
      set('lampAt', u.lamp.x)
      set('bright', u.lamp.bright)
    }
    const { glass } = made.sheet.uniforms
    if (glass !== undefined) glass.value = u.dark
    if (made.plain.uniforms.glass) made.plain.uniforms.glass.value = 0

    // No moon under a hill; and the lamps on the wall come in at the windows as a post beside the line does.
    OUTSIDE.moon.value *= 1 - u.dark
    if (u.lamp.bright > 0)
      OUTSIDE.passing.value.set(u.lamp.x, 1.95, FAR - 1.1, 0.85 * u.lamp.bright)
    else if (u.dark > 0.9) OUTSIDE.passing.value.w = 0
    scene.traverse((node) => {
      const light = node as THREE.DirectionalLight
      if (light.isDirectionalLight) light.intensity *= 1 - 0.92 * u.dark
    })

    if (u.dark > 0) draw(camera, u)
  }, 0.7)

  const size = [HALF * 2, HEAD - SILL + 0.2] as const
  return (
    <>
      <group ref={sheets} visible={false}>
        <mesh material={made.sheet} position={[0, (SILL + HEAD) / 2, GLASS]} frustumCulled={false}>
          <planeGeometry args={[...size]} />
        </mesh>
        <mesh
          material={made.plain}
          position={[0, (SILL + HEAD) / 2, NEAR + 0.04]}
          rotation-y={Math.PI}
          frustumCulled={false}
        >
          <planeGeometry args={[...size]} />
        </mesh>
      </group>
      <mesh
        ref={print}
        name={FLAT}
        visible={false}
        material={made.hand}
        position={[-1.62, 1.44, FAR - 0.03]}
        renderOrder={-9}
      >
        <planeGeometry args={[0.36, 0.44]} />
      </mesh>
      <primitive object={made.stranger.root} />
    </>
  )
}
