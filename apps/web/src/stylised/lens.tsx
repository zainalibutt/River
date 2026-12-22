'use client'

/**
 * The camera's lens: depth of field for the moments the director asks for, and nothing at all
 * the rest of the time. While everything is sharp the scene is drawn straight to the screen,
 * so the seat the viewer plays from costs what it always did.
 */

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { drag, facingTable, follow, letGo, mixed, nearer, turned } from './around'
import type { Clock } from './character'
import { chair, cuesFor, deciding, shotAt } from './director'
import { AIR, THROUGH_LENS, VEIL } from './smoke'
import type { Act } from './stage'
import type { Mood } from './train'

export interface LensState {
  /** Distance to the sharp plane, in metres. */
  focus: number
  /** 0 to 1. */
  blur: number
}

/** Below this nothing is drawn through the lens. */
const SHARP = 0.02

export function Lens({ lens }: { lens: RefObject<LensState> }) {
  const { gl, scene, camera, size } = useThree()
  const chain = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    const composer = new EffectComposer(gl, target)
    composer.addPass(new RenderPass(scene, camera))
    const bokeh = new BokehPass(scene, camera, { focus: 1.6, aperture: 0, maxblur: 0.008 })
    // It draws the room again for its depths, every surface solid: smoke would be a wall.
    const draw = bokeh.render.bind(bokeh)
    bokeh.render = (...given: Parameters<typeof draw>) => {
      const air: THREE.Object3D[] = []
      scene.traverseVisible((node) => {
        if (node.name === AIR) air.push(node)
      })
      for (const node of air) node.visible = false
      draw(...given)
      for (const node of air) node.visible = true
    }
    composer.addPass(bokeh)
    composer.addPass(new OutputPass())
    return { composer, bokeh }
  }, [gl, scene, camera])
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

  // Every material has three builds: for the screen, for the lens's picture (no tone mapping
  // there, the last pass does it) and for its depth. Each is compiled the first time it is drawn,
  // which on a big pot is a dropped half second. So whenever something arrives in the room, all
  // of it is compiled all three ways, the first two in the background, the last by one draw.
  const seen = useRef({ frame: 0, meshes: -1 })
  useFrame(() => {
    const { blur, focus } = lens.current
    // Set before any draw through the lens, a warming one included: sharp means wide shut.
    const open = blur < SHARP ? 0 : blur
    const uniforms = chain.bokeh.uniforms as Record<string, THREE.IUniform<number>>
    if (uniforms.focus) uniforms.focus.value = focus
    // Wider open with the blur, but the subject's own depth (a face, a row of cards) stays sharp.
    if (uniforms.aperture) uniforms.aperture.value = 0.02 * open
    if (uniforms.maxblur) uniforms.maxblur.value = 0.032 * open
    if (seen.current.frame++ % 30 === 0) {
      let meshes = 0
      scene.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) meshes++
      })
      if (meshes !== seen.current.meshes) {
        seen.current.meshes = meshes
        const before = gl.getRenderTarget()
        gl.setRenderTarget(chain.composer.renderTarget1)
        void gl.compileAsync(scene, camera).catch(() => undefined)
        gl.setRenderTarget(null)
        void gl.compileAsync(scene, camera).catch(() => undefined)
        gl.setRenderTarget(before)
        // This one is seen too, so the haze is laid on for the lens, or it flashes.
        VEIL.value = THROUGH_LENS
        chain.composer.render()
        return
      }
    }
    VEIL.value = blur < SHARP ? 1 : THROUGH_LENS
    if (blur < SHARP) {
      gl.render(scene, camera)
      return
    }
    chain.composer.render()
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
    lens.current.focus = Math.hypot(
      shot.focus[0] - shot.at[0],
      shot.focus[1] - shot.at[1],
      shot.focus[2] - shot.at[2],
    )
  }, -1)
  return <Lens lens={lens} />
}
