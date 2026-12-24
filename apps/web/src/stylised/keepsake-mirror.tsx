'use client'

/**
 * The glass of the Honest Mirror: a true reflection, of its owner and the carriage behind them.
 *
 * What may be seen in it is said thing by thing, and not what may not: only what has been put on its own
 * layer is ever drawn for it. No card, no chip and nobody else is, so nothing can be read in it that
 * could not be read without it.
 */

import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { arch, LOOKING } from './keepsakes'

/** The layer the glass looks at. */
const SEEN = 7
/** Its picture, and how many of them it draws in a second. */
const [WIDE, HIGH, OFTEN] = [320, 360, 30]

const SHADER = {
  name: 'river-looking-glass',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    mist: { value: 0 },
    wipe: { value: 0 },
    sheen: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vSeen;
    varying vec2 vAt;
    void main() {
      vSeen = textureMatrix * vec4( position, 1.0 );
      vAt = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float mist;
    uniform float wipe;
    uniform float sheen;
    varying vec4 vSeen;
    varying vec2 vAt;
    const vec2 HALF = vec2( ${LOOKING.wide}, ${LOOKING.high} );
    // How far in from the edge of the arch, in metres.
    float within( vec2 p ) {
      float spring = HALF.y - HALF.x;
      if ( p.y > spring ) return HALF.x - length( p - vec2( 0.0, spring ) );
      vec2 q = abs( vec2( p.x, min( p.y, 0.0 ) ) ) - ( HALF - ${LOOKING.corner} );
      return ${LOOKING.corner} - length( max( q, 0.0 ) ) - min( max( q.x, q.y ), 0.0 );
    }
    float speck( vec2 p ) {
      vec2 i = floor( p ), f = fract( p );
      f = f * f * ( 3.0 - 2.0 * f );
      vec4 n = fract( sin( vec4( 0.0, 1.0, 57.0, 58.0 ) + dot( i, vec2( 1.0, 57.0 ) ) ) * 43758.5453 );
      return mix( mix( n.x, n.y, f.x ), mix( n.z, n.w, f.x ), f.y );
    }
    // Two strokes of a cuff: across the upper half one way, and across the lower the other.
    float wiped( vec2 p ) {
      float wave = 0.002 * sin( p.y * 260.0 );
      float upper = smoothstep( -0.004, 0.004, mix( -0.06, 0.06, clamp( wipe, 0.0, 1.0 ) ) - p.x + wave );
      float lower = smoothstep( -0.004, 0.004, p.x + wave - mix( 0.06, -0.06, clamp( wipe - 1.0, 0.0, 1.0 ) ) );
      float part = smoothstep( -0.012, -0.004, p.y );
      return max( upper * part, lower * ( 1.0 - part ) );
    }
    void main() {
      float in0 = within( vAt );
      vec2 out0 = -normalize( vec2( within( vAt + vec2( 0.0005, 0.0 ) ) - within( vAt - vec2( 0.0005, 0.0 ) ),
                                    within( vAt + vec2( 0.0, 0.0005 ) ) - within( vAt - vec2( 0.0, 0.0005 ) ) ) + 1e-6 );
      // The bevel is ground at a slant, so it shows what is a little to the side of what it should.
      float cut = 1.0 - smoothstep( 0.0042, 0.0046, in0 );
      vec2 at = vSeen.xy / vSeen.w;
      vec2 step0 = vec2( length( dFdx( at ) ), length( dFdy( at ) ) ) / max( 1e-6, length( vec2( length( dFdx( vAt ) ), length( dFdy( vAt ) ) ) ) );
      vec2 slant = at - out0 * vec2( -1.0, 1.0 ) * step0 * 0.016;
      vec3 seen = texture2D( tDiffuse, mix( at, slant, cut ) ).rgb;
      float on = mist * ( 1.0 - wiped( vAt ) );
      on *= smoothstep( 1.25, 0.2, length( ( vAt - vec2( 0.0, -0.004 ) ) / HALF ) + 0.35 * ( speck( vAt * 900.0 ) - 0.5 ) );
      if ( on > 0.001 ) {
        vec3 soft = vec3( 0.0 );
        for ( int i = 0; i < 8; i ++ ) {
          float a = float( i ) * 0.785;
          soft += texture2D( tDiffuse, at + vec2( cos( a ), sin( a ) ) * step0 * 0.009 ).rgb;
        }
        seen = mix( seen, soft * 0.125 * 0.55 + vec3( 0.17, 0.165, 0.155 ), on * 0.92 );
      }
      // The lamp runs across it when it is tipped, and a line of light lives in the edge of the bevel.
      float off = ( vAt.x + vAt.y * 0.35 - sheen ) / 0.011;
      float band = exp( -off * off );
      seen += vec3( 1.0, 0.82, 0.58 ) * band * 0.5 * step( -0.079, sheen ) * step( sheen, 0.079 );
      float line = smoothstep( 0.0007, 0.0, abs( in0 - 0.0044 ) );
      seen += vec3( 1.0, 0.86, 0.66 ) * line * ( 0.05 + 0.12 * max( 0.0, out0.y ) );
      seen *= mix( 0.55, 1.0, smoothstep( 0.0, 0.0012, in0 ) );
      gl_FragColor = vec4( seen * color, 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

const corner = new THREE.Vector3()
const crop = new THREE.Matrix4()
/**
 * The same eye with everything but the glass cut away. A glass is a hundredth of what is on the screen, and
 * its picture would otherwise be of the whole of that with a few points of it where they are wanted.
 */
function close(glass: THREE.Object3D, eye: THREE.Camera, into: THREE.PerspectiveCamera) {
  let [x0, x1, y0, y1] = [1, -1, 1, -1]
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      corner.set(x * LOOKING.wide, y * LOOKING.high, 0).applyMatrix4(glass.matrixWorld)
      corner.applyMatrix4(eye.matrixWorldInverse).applyMatrix4(eye.projectionMatrix)
      ;[x0, x1] = [Math.min(x0, corner.x), Math.max(x1, corner.x)]
      ;[y0, y1] = [Math.min(y0, corner.y), Math.max(y1, corner.y)]
    }
  // In the glass, left is right.
  const [sx, sy] = [1.86 / Math.max(1e-4, x1 - x0), 1.86 / Math.max(1e-4, y1 - y0)]
  crop.set(
    ...([sx, 0, 0, ((x0 + x1) / 2) * sx] as const),
    ...([0, sy, 0, (-(y0 + y1) / 2) * sy] as const),
    ...([0, 0, 1, 0, 0, 0, 0, 1] as const),
  )
  into.far = (eye as THREE.PerspectiveCamera).far
  into.matrixWorld.copy(eye.matrixWorld)
  into.matrixWorldInverse.copy(eye.matrixWorldInverse)
  into.projectionMatrix.copy(crop).multiply(eye.projectionMatrix)
  into.projectionMatrixInverse.copy(into.projectionMatrix).invert()
}

export interface Looking {
  glass: Reflector
  /** What it may show from now on: its owner, the walls, and every light there is. */
  show: (roots: readonly THREE.Object3D[]) => void
  /** Breath, wiping, and how far across it the lamp is, in metres; and whether it is to be kept as it is. */
  set: (mist: number, wipe: number, sheen: number, kept: boolean) => void
  /** How long the last few pictures took to ask for, in thousandths of a second. */
  cost: () => number
  dispose: () => void
}

export function makeLooking(): Looking {
  const pane = new THREE.ShapeGeometry(arch(0.0002), 32)
  const glass = new Reflector(pane, {
    color: 0xf2f6f4,
    textureWidth: WIDE,
    textureHeight: HIGH,
    clipBias: 0.0005,
    multisample: 4,
    shader: SHADER,
  })
  glass.position.z = 0.0008
  glass.name = 'looking-glass'
  const material = glass.material as THREE.ShaderMaterial
  const say = (name: string, value: number) => {
    const uniform = material.uniforms[name]
    if (uniform !== undefined) uniform.value = value
  }
  const draw = glass.onBeforeRender
  const near = new THREE.PerspectiveCamera()
  let [last, still, spent] = [Number.NEGATIVE_INFINITY, false, 0]
  glass.onBeforeRender = (...given) => {
    const now = performance.now()
    if (last > 0 && (still || now - last < 1000 / OFTEN - 2)) return
    last = now
    const [gl, scene, camera, ...rest] = given
    const own = (
      glass as unknown as { getReflectionCamera: (from: THREE.Camera) => THREE.Camera }
    ).getReflectionCamera(near)
    own.layers.set(SEEN)
    close(glass, camera, near)
    draw.apply(glass, [gl, scene, near, ...rest])
    spent += (performance.now() - now - spent) * 0.1
  }
  let shown: THREE.Object3D[] = []
  const hide = () => {
    for (const node of shown) node.layers.disable(SEEN)
    shown = []
  }
  return {
    glass,
    show: (roots) => {
      hide()
      for (const root of roots)
        root.traverse((node) => {
          node.layers.enable(SEEN)
          shown.push(node)
        })
    },
    set: (mist, wipe, sheen, kept) => {
      say('mist', mist)
      say('wipe', wipe)
      say('sheen', sheen)
      still = kept
    },
    cost: () => spent,
    dispose: () => {
      hide()
      pane.dispose()
      glass.dispose()
    },
  }
}

const [a, b] = [new THREE.Vector3(), new THREE.Vector3()]
/**
 * Which way the glass has to face for an eye to see a face in it: half way between the two of them. Given
 * back as how far round it is and how far back it leans, in radians. Everything in one frame.
 */
export function facingBoth(
  glass: THREE.Vector3,
  face: THREE.Vector3,
  eye: THREE.Vector3,
): { round: number; back: number } {
  a.copy(face).sub(glass).normalize()
  b.copy(eye).sub(glass).normalize()
  a.add(b).normalize()
  return { round: Math.atan2(a.x, a.z), back: Math.asin(Math.min(1, Math.max(-1, a.y))) }
}
