'use client'

/**
 * The camera's lens: depth of field for the moments the director asks for, and none at all the rest
 * of the time. While everything is sharp the scene is drawn straight to the screen. Either way the
 * picture is then finished as film would leave it: a little light spilt round the lamps and the
 * brass, the corners down, and grain.
 */

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { drag, facingTable, follow, letGo, mixed, nearer, turned } from './around'
import type { Clock } from './character'
import { chair, cuesFor, deciding, shotAt } from './director'
import { FLAT } from './light'
import type { Act } from './stage'
import type { Mood } from './train'

export interface LensState {
  /** Distance to the sharp plane, in metres. */
  focus: number
  /** 0 to 1. */
  blur: number
}

/**
 * Set by whoever is getting the room ready, for a picture through the lens that needs no lens; and what
 * they ask of it first, which hands what finishes a picture to the graphics card with everything else.
 */
export const REHEARSED = { through: false, ahead: () => {} }

/** Below this nothing is drawn through the lens. */
const SHARP = 0.02

/**
 * What the lens blurs. The room is drawn for it just as for the screen, so that one build of each
 * surface does for both; and light has to be added up as light, or a lamp out of focus goes dull.
 * So each look at the picture is turned back into light, and the sum into a picture again.
 */
const IN_LIGHT = /* glsl */ `
vec4 asLight( sampler2D from, vec2 at ) {
  vec4 c = texture2D( from, at );
  return vec4( mix( pow( c.rgb * 0.9478672986 + 0.0521327014, vec3( 2.4 ) ), c.rgb * 0.0773993808, vec3( lessThanEqual( c.rgb, vec3( 0.04045 ) ) ) ), c.a );
}
void main() {`
const AS_SEEN = 'gl_FragColor = sRGBTransferOETF( col / 41.0 );'

/** Marks a target as holding a finished picture: the room is drawn into it as it is on the screen. */
export function finished(target: THREE.WebGLRenderTarget) {
  target.texture.colorSpace = THREE.SRGBColorSpace
  ;(target as THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean }).isXRRenderTarget = true
}

const QUAD = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`
/** What is bright and amber: a lampshade, a brass rail. Not a shirt, a card, a cheek or red hair. */
const SPILT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform vec2 texel;
vec3 lit( vec2 at ) {
  vec3 c = texture2D( from, at ).rgb;
  float amber = smoothstep( 0.30, 0.52, c.r - c.b ) * smoothstep( 0.50, 0.72, c.g );
  return c * amber * smoothstep( 0.74, 0.96, c.r );
}
void main() {
  gl_FragColor = vec4( 0.25 * ( lit( vUv + texel ) + lit( vUv - texel ) + lit( vUv + vec2( texel.x, -texel.y ) ) + lit( vUv + vec2( -texel.x, texel.y ) ) ), 1.0 );
}`
const SOFTENED = /* glsl */ `
varying vec2 vUv;
uniform sampler2D from;
uniform vec2 texel;
void main() {
  vec3 c = texture2D( from, vUv ).rgb * 0.227;
  c += ( texture2D( from, vUv + texel * 1.385 ).rgb + texture2D( from, vUv - texel * 1.385 ).rgb ) * 0.316;
  c += ( texture2D( from, vUv + texel * 3.231 ).rgb + texture2D( from, vUv - texel * 3.231 ).rgb ) * 0.0703;
  gl_FragColor = vec4( c, 1.0 );
}`
/** Laid over the picture: the colour is added to it, and what is under it is kept by the alpha. */
const FINISHED = /* glsl */ `
varying vec2 vUv;
uniform sampler2D close;
uniform sampler2D wide;
uniform float spill;
uniform float corners;
uniform float grain;
uniform float seed;
float luck( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 + seed );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
void main() {
  vec2 off = ( vUv - 0.5 ) * vec2( 1.0, 0.86 );
  float down = 1.0 - corners * smoothstep( 0.30, 0.74, length( off ) );
  float n = luck( floor( gl_FragCoord.xy ) ) - 0.5;
  vec3 glow = texture2D( close, vUv ).rgb * 0.55 + texture2D( wide, vUv ).rgb * vec3( 1.0, 0.80, 0.58 );
  gl_FragColor = vec4( glow * spill + max( 0.0, n ) * 0.35 * grain, down * ( 1.0 - 0.5 * grain + n * grain ) );
}`

/**
 * The finishing of a picture already on the screen. It works from a copy of what was drawn, so the seat
 * the viewer plays from is lit, blended and printed exactly as it is without it, and no surface needs
 * a second build. Seven small draws, all but the last at a quarter of the size or less.
 */
class Finish {
  private readonly picture = new THREE.FramebufferTexture(1, 1)
  private readonly small = [0, 1, 2, 3].map(
    () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
  )
  private readonly quad = new FullScreenQuad()
  private readonly spilt = this.pass(SPILT)
  private readonly softened = this.pass(SOFTENED)
  private readonly laid = new THREE.ShaderMaterial({
    vertexShader: QUAD,
    fragmentShader: FINISHED,
    uniforms: {
      close: { value: null },
      wide: { value: null },
      spill: { value: 0 },
      corners: { value: 0 },
      grain: { value: 0 },
      seed: { value: 0 },
    },
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.SrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  })
  private readonly full = new THREE.Vector2()

  private pass(fragmentShader: string) {
    return new THREE.ShaderMaterial({
      vertexShader: QUAD,
      fragmentShader,
      uniforms: { from: { value: null }, texel: { value: new THREE.Vector2() } },
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    })
  }

  private fit(gl: THREE.WebGLRenderer) {
    const { x, y } = gl.getDrawingBufferSize(this.full)
    const image = this.picture.image as { width: number; height: number }
    if (image.width === x && image.height === y) return
    this.picture.dispose()
    image.width = x
    image.height = y
    this.picture.minFilter = this.picture.magFilter = THREE.LinearFilter
    this.small.forEach((target, i) => {
      const by = i < 2 ? 4 : 12
      target.setSize(Math.max(1, Math.round(x / by)), Math.max(1, Math.round(y / by)))
    })
  }

  private through(
    gl: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    from: THREE.Texture,
    to: THREE.WebGLRenderTarget | undefined,
    x: number,
    y: number,
  ) {
    if (to === undefined) return
    ;(material.uniforms.from as THREE.IUniform).value = from
    ;(material.uniforms.texel as THREE.IUniform<THREE.Vector2>).value.set(x, y)
    this.quad.material = material
    gl.setRenderTarget(to)
    this.quad.render(gl)
  }

  /** `open` is how far the lens is: a moment that is filmed has more of all of it than a seat. */
  lay(gl: THREE.WebGLRenderer, open: number) {
    this.fit(gl)
    const [near, nearer, far, farther] = this.small
    if (near === undefined || nearer === undefined || far === undefined || farther === undefined)
      return
    gl.setRenderTarget(null)
    gl.copyFramebufferToTexture(this.picture)
    this.through(gl, this.spilt, this.picture, near, 1 / this.full.x, 1 / this.full.y)
    this.through(gl, this.softened, near.texture, nearer, 1 / near.width, 0)
    this.through(gl, this.softened, nearer.texture, near, 0, 1 / near.height)
    this.through(gl, this.softened, near.texture, farther, 1 / far.width, 0)
    this.through(gl, this.softened, farther.texture, far, 0, 1 / far.height)
    const u = this.laid.uniforms as Record<string, THREE.IUniform>
    if (u.close) u.close.value = near.texture
    if (u.wide) u.wide.value = far.texture
    if (u.spill) u.spill.value = 0.3 + 0.22 * open
    if (u.corners) u.corners.value = 0.16 + 0.28 * open
    if (u.grain) u.grain.value = 0.016 + 0.012 * open
    // Twenty-four pictures a second, whatever the screen does.
    if (u.seed) u.seed.value = (Math.floor(performance.now() / 41.7) % 97) * 0.137
    this.quad.material = this.laid
    gl.setRenderTarget(null)
    const clears = gl.autoClear
    gl.autoClear = false
    this.quad.render(gl)
    gl.autoClear = clears
  }

  /** Has all of it built, each for where it is drawn to, along with whatever else goes `over` the screen. */
  ahead(gl: THREE.WebGLRenderer, over: THREE.Material) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry().deleteAttribute('normal'))
    const [eye, target] = [new THREE.Camera(), gl.getRenderTarget()]
    for (const material of [this.spilt, this.softened, this.laid, over]) {
      const small = material === this.spilt || material === this.softened
      gl.setRenderTarget(small ? (this.small[0] ?? null) : null)
      sheet.material = material
      gl.compile(sheet, eye)
    }
    gl.setRenderTarget(target)
    sheet.geometry.dispose()
  }

  dispose() {
    this.picture.dispose()
    for (const target of this.small) target.dispose()
    for (const material of [this.spilt, this.softened, this.laid]) material.dispose()
    this.quad.dispose()
  }
}

export function Lens({ lens }: { lens: RefObject<LensState> }) {
  const { gl, scene, camera, size } = useThree()
  const chain = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    const composer = new EffectComposer(gl, target)
    finished(composer.renderTarget1)
    finished(composer.renderTarget2)
    composer.addPass(new RenderPass(scene, camera))
    const bokeh = new BokehPass(scene, camera, { focus: 1.6, aperture: 0, maxblur: 0.008 })
    const { materialBokeh } = bokeh
    materialBokeh.fragmentShader = materialBokeh.fragmentShader
      .replaceAll('texture2D( tColor,', 'asLight( tColor,')
      .replace('void main() {', IN_LIGHT)
      .replace('gl_FragColor = col / 41.0;', AS_SEEN)
    materialBokeh.toneMapped = false
    // It draws the room again for its depths, every surface solid: a sheet of shade would be a wall.
    const draw = bokeh.render.bind(bokeh)
    bokeh.render = (...given: Parameters<typeof draw>) => {
      const flat: THREE.Object3D[] = []
      scene.traverseVisible((node) => {
        if (node.name === FLAT) flat.push(node)
      })
      for (const node of flat) node.visible = false
      draw(...given)
      for (const node of flat) node.visible = true
    }
    composer.addPass(bokeh)
    return { composer, bokeh }
  }, [gl, scene, camera])
  const finish = useMemo(() => new Finish(), [])
  useEffect(() => () => finish.dispose(), [finish])
  useEffect(() => {
    REHEARSED.ahead = () => finish.ahead(gl, chain.bokeh.materialBokeh)
    return () => {
      REHEARSED.ahead = () => {}
    }
  }, [gl, chain, finish])
  // A picture is several draws now: what is counted is all of them, not the last.
  useEffect(() => {
    const was = gl.info.autoReset
    gl.info.autoReset = false
    return () => {
      gl.info.autoReset = was
    }
  }, [gl])
  useEffect(() => {
    chain.composer.setPixelRatio(gl.getPixelRatio())
    chain.composer.setSize(size.width, size.height)
  }, [chain, gl, size])
  useEffect(
    () => () => {
      // The composer frees its own targets, not its passes'.
      for (const pass of chain.composer.passes) pass.dispose()
      chain.composer.dispose()
    },
    [chain],
  )

  // Nothing is built here. The way in builds every surface, and its depth, before the room is shown,
  // and then asks for one picture through the lens, however sharp, so that all of it has been used.
  useFrame(() => {
    const { blur, focus } = lens.current
    gl.info.reset()
    // Set before any draw through the lens, a warming one included: sharp means wide shut.
    const open = blur < SHARP ? 0 : blur
    const uniforms = chain.bokeh.uniforms as Record<string, THREE.IUniform<number>>
    if (uniforms.focus) uniforms.focus.value = focus
    // Wider open with the blur, but the subject's own depth (a face, a row of cards) stays sharp.
    if (uniforms.aperture) uniforms.aperture.value = 0.02 * open
    if (uniforms.maxblur) uniforms.maxblur.value = 0.032 * open
    if (blur < SHARP && !REHEARSED.through) gl.render(scene, camera)
    else chain.composer.render()
    finish.lay(gl, open)
  }, 1)
  return null
}

/**
 * Films a hand: puts the camera where the director says, sets the room's lights and the lens.
 * The hand is only what the table has been told, so nothing here can know more than the viewer.
 */
/** The viewer's hold on the camera, for whoever has a button to give it back. */
export interface View {
  turned: boolean
  home: () => void
  changed?: (turned: boolean) => void
}

export function Filming({
  view,
  hand,
  clock,
  still,
  mood,
}: {
  hand: readonly Act[]
  clock: RefObject<Clock>
  still: boolean
  mood: RefObject<Mood>
  view?: RefObject<View> | undefined
}) {
  const cues = useMemo(() => cuesFor(hand), [hand])
  const calm = useMemo(() => deciding(hand), [hand])
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const canvas = useThree((s) => s.gl.domElement)
  const lens = useRef<LensState>({ focus: 1.6, blur: 0 })
  const around = useRef(facingTable())
  useEffect(() => {
    let from: { id: number; x: number; y: number } | null = null
    const down = (e: PointerEvent) => {
      if (e.button === 0) from = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const move = (e: PointerEvent) => {
      if (from === null || e.pointerId !== from.id) return
      drag(around.current, e.clientX - from.x, e.clientY - from.y)
      from = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const up = () => {
      from = null
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      nearer(around.current, Math.max(-120, Math.min(120, e.deltaY)))
    }
    const home = () => letGo(around.current)
    if (view !== undefined) view.current.home = home
    canvas.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('dblclick', home)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('dblclick', home)
    }
  }, [canvas, view])
  useFrame((_, dt) => {
    follow(around.current, Math.min(dt, 0.1))
    if (view !== undefined && view.current.turned !== around.current.held) {
      view.current.turned = around.current.held
      view.current.changed?.(around.current.held)
    }
    const { now } = around.current
    const filmed = shotAt(cues, clock.current.now, still, calm)
    const shot = mixed(filmed, turned(chair(), now), now.w)
    camera.position.set(...shot.at)
    camera.near = 0.05
    camera.far = 60
    camera.fov = shot.fov
    camera.lookAt(...shot.aim)
    camera.updateProjectionMatrix()
    mood.current.dim = shot.dim
    lens.current.blur = shot.blur
    // How far in front of the lens, not how far away: what is sharp is a plane.
    const ahead = shot.aim.map((value, i) => value - (shot.at[i] ?? 0))
    lens.current.focus =
      ahead.reduce((sum, value, i) => sum + value * ((shot.focus[i] ?? 0) - (shot.at[i] ?? 0)), 0) /
      Math.hypot(...ahead)
  }, -1)
  return <Lens lens={lens} />
}
