'use client'

import { useProgress } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { REHEARSED as MOMENTS } from './arriving'
import { castSurface, houseCloth } from './character'
import { REHEARSED } from './lens'
import { journey } from './loading'

/**
 * Gets a room ready to be seen before a single picture of it is. Nothing is drawn until every shader
 * has been built, which the graphics driver does on its own threads; a room drawn sooner stops dead
 * for each one in turn, half a minute of it on a first visit.
 */

/** Milliseconds of each frame given to handing out work, so that the page stays awake. */
const SLICE = 10
/** Whole pictures drawn behind the curtain before it goes up: the way in, from where it is filmed. */
export const REHEARSALS = MOMENTS.length
/** In milliseconds. Surfaces that make no headway for this long are drawn regardless: late for one of them beats never. */
const ENOUGH = 15_000

type Built = { isReady?: () => boolean }
type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[] }

const frame = () =>
  new Promise<void>((done) => {
    // A page nobody is looking at has no frames, and can get on with it all the same.
    if (document.visibilityState === 'hidden') window.setTimeout(done, 16)
    else window.requestAnimationFrame(() => done())
  })

/** Every picture the scene is painted with, wherever a material keeps it. */
function pictures(scene: THREE.Scene): THREE.Texture[] {
  const found = new Set<THREE.Texture>()
  const keep = (value: unknown) => {
    const texture = value as THREE.Texture | null
    if (texture?.isTexture && !(texture as THREE.DepthTexture).isDepthTexture && texture.image)
      if (!('isRenderTargetTexture' in texture && texture.isRenderTargetTexture)) found.add(texture)
  }
  scene.traverse((node) => {
    for (const material of [(node as Drawn).material ?? []].flat()) {
      for (const value of Object.values(material)) keep(value)
      const { uniforms } = material as THREE.ShaderMaterial
      for (const uniform of Object.values(uniforms ?? {})) keep(uniform?.value)
    }
    keep((node as THREE.SpotLight).map)
  })
  return [...found]
}

/** Shows everything that is hidden or out of the picture for one frame, so that all of it has been drawn once. */
function reveal(scene: THREE.Scene): () => void {
  const undo: (() => void)[] = []
  const lights = new Set<THREE.Object3D>()
  scene.traverse((node) => {
    if ((node as THREE.Light).isLight) for (let n = node; n.parent; n = n.parent) lights.add(n)
  })
  scene.traverse((node) => {
    // Another lamp lit would mean building every surface in the room again.
    if (!node.visible && !lights.has(node)) {
      node.visible = true
      undo.push(() => {
        node.visible = false
      })
    }
    if (node.frustumCulled) {
      node.frustumCulled = false
      undo.push(() => {
        node.frustumCulled = true
      })
    }
  })
  return () => {
    for (const put of undo) put()
  }
}

/** A layer that nothing else is drawn on. */
const SENT = 9
/** How many surfaces are sent at once: looking through the room for them costs something each time. */
const FEW = 6

/** Has the shapes of some of them sent to the graphics card, which only drawing them does. */
function send(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  eye: THREE.Camera,
  some: THREE.Object3D[],
) {
  const put = reveal(scene)
  const { mask } = eye.layers
  const { sortObjects } = gl
  const { autoUpdate } = gl.shadowMap
  // Under the same lamps, or every surface would be built again for want of them.
  const seen = [...some]
  scene.traverse((node) => {
    if ((node as THREE.Light).isLight) seen.push(node)
  })
  for (const node of seen) node.layers.enable(SENT)
  eye.layers.set(SENT)
  // Put in order, each would be measured as it lies now, and be taken for that size ever after.
  gl.sortObjects = false
  gl.shadowMap.autoUpdate = false
  try {
    gl.render(scene, eye)
  } finally {
    gl.sortObjects = sortObjects
    gl.shadowMap.autoUpdate = autoUpdate
    eye.layers.mask = mask
    for (const node of seen) node.layers.disable(SENT)
    put()
  }
}

/** Which side of a surface the lamp's shadow is taken from. */
const SHADOWED = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
} as const

/**
 * Kept as long as the room is drawn, and not only while it is made ready: a build nothing is using is
 * thrown away, and the next plain thing to throw a shadow may not come till somebody sits down.
 */
const DEPTHS = new WeakMap<THREE.WebGLRenderer, Map<string, THREE.Material>>()

/** What a surface is drawn with when only its depth is wanted: by its lamp, and by the lens. */
function depthsOf(surface: THREE.Object3D, made: Map<string, THREE.Material>): THREE.Material[] {
  const mesh = surface as THREE.Mesh
  if (!mesh.isMesh) return []
  const as = (key: string, make: () => THREE.Material) => {
    const kept = made.get(key) ?? make()
    made.set(key, kept)
    return kept
  }
  const lens = as('lens', () => {
    const depth = new THREE.MeshDepthMaterial()
    depth.depthPacking = THREE.RGBADepthPacking
    depth.blending = THREE.NoBlending
    return depth
  })
  const own = [mesh.material].flat().map((material) => {
    const side = material.shadowSide ?? SHADOWED[material.side]
    const { map, alphaTest } = material as THREE.MeshStandardMaterial
    return as(`${side} ${map?.uuid} ${map ? map.channel : 0} ${alphaTest > 0}`, () => {
      const depth = new THREE.MeshDepthMaterial({ side, map: map ?? null, alphaTest })
      return depth
    })
  })
  return [lens, ...own]
}

/** Goes up when the graphics card has really finished what it was given. */
async function drawn(gl: WebGL2RenderingContext, stop: () => boolean): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (fence === null) return
  gl.flush()
  while (!stop() && !gl.isContextLost()) {
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) break
    await frame()
  }
  gl.deleteSync(fence)
}

export function Warming({
  seated,
  onWarm,
  onFail,
}: {
  /** Everybody is in their chair, so the scene is complete. */
  seated: boolean
  onWarm: () => void
  onFail: (why: Error) => void
}) {
  const get = useThree((s) => s.get)
  const showing = useRef<'nothing' | 'asked' | (() => void)>('nothing')
  // After everything else has decided what it looks like, and just before the picture is taken.
  useFrame(() => {
    if (showing.current === 'asked') showing.current = reveal(get().scene)
  }, 0.9)

  useEffect(() => {
    let over = false
    const canvas = get().gl.domElement
    const lost = () => fail('the graphics card let go of the page')
    const fail = (why: string) => {
      if (over) return
      over = true
      onFail(new Error(`The carriage could not be opened: ${why}`))
    }
    canvas.addEventListener('webglcontextlost', lost)

    const warm = async () => {
      const { gl, scene, camera, advance } = get()
      const context = gl.getContext() as WebGL2RenderingContext
      // Whoever is at the bar comes in by their own door. Two frames more, for the fog and the like.
      while (!over && useProgress.getState().active) await frame()
      for (let i = 0; i < 3; i++) await frame()

      const depths = DEPTHS.get(gl) ?? new Map<string, THREE.Material>()
      DEPTHS.set(gl, depths)
      // Each surface as it is seen, which is the same build for the screen and for the lens; and then
      // for its depth alone.
      const surfaces: THREE.Object3D[] = []
      // An empty table has nothing on it so plain as a cup, which throws a shadow as soon as it comes.
      const cup = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshDepthMaterial())
      cup.visible = false
      scene.add(cup)
      scene.traverse((node) => {
        if ((node as Drawn).material !== undefined) surfaces.push(node)
      })
      const lens = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
      const jobs = [
        ...surfaces.map((surface) => ({ surface, as: null as THREE.Material | null })),
        // Nyx or Midas may sit down once the room is open, in cloth that nobody else wears.
        ...surfaces
          .filter((surface) => (surface as THREE.Mesh).material === castSurface())
          .map((surface) => ({ surface, as: houseCloth() as THREE.Material | null })),
        ...surfaces.flatMap((surface) => depthsOf(surface, depths).map((as) => ({ surface, as }))),
      ]
      const waiting = () =>
        (gl.info.programs ?? []).filter((program) => (program as Built).isReady?.() === false)
          .length
      let given = 0
      REHEARSED.ahead()
      const until = async (all: boolean) => {
        const left = waiting()
        journey.tell('light', Math.max(0, given - left), jobs.length)
        if (!all || left === 0) return left
        await frame()
        return left
      }
      while (!over && given < jobs.length) {
        const from = performance.now()
        const target = gl.getRenderTarget()
        while (given < jobs.length && performance.now() - from < SLICE) {
          const job = jobs[given++]
          if (job === undefined || job.surface.parent === null) continue
          const depth = (job.as as THREE.MeshDepthMaterial | null)?.isMeshDepthMaterial === true
          gl.setRenderTarget(depth ? lens : null)
          const drawn = job.surface as Drawn
          const { material } = drawn
          if (job.as !== null) drawn.material = job.as
          // The lamp knows nothing of the fog that darkens the room, and that alone makes it another build.
          const { fog } = scene
          if ((job.as as THREE.MeshDepthMaterial | null)?.depthPacking === THREE.BasicDepthPacking)
            scene.fog = null
          gl.compile(job.surface, camera, scene)
          scene.fog = fog
          if (material !== undefined) drawn.material = material
        }
        gl.setRenderTarget(target)
        await until(false)
        await frame()
      }
      // Built by the driver, on its own threads, in its own time. What is asked after is whatever is
      // there now, so a surface put away meanwhile is not waited for.
      let [least, since] = [Number.POSITIVE_INFINITY, performance.now()]
      while (!over && performance.now() - since < ENOUGH) {
        const left = await until(true)
        if (left === 0) break
        if (left < least) [least, since] = [left, performance.now()]
      }
      // A build is only finished with when it is first asked about, and the page waits for that. So each is
      // asked now, a few to a frame, and not all of them by the first picture.
      let from = performance.now()
      for (const program of [...(gl.info.programs ?? [])]) {
        if (over) break
        if ((program as Built).isReady?.() === false) continue
        program.getUniforms()
        if (performance.now() - from < SLICE) continue
        await frame()
        from = performance.now()
      }
      cup.removeFromParent()
      cup.geometry.dispose()
      cup.material.dispose()
      journey.tell('light', 1, 1)
      lens.dispose()

      const paint = pictures(scene)
      for (let i = 0; i < paint.length && !over; ) {
        const from = performance.now()
        while (i < paint.length && performance.now() - from < SLICE)
          gl.initTexture(paint[i++] as THREE.Texture)
        journey.tell('paint', i, paint.length)
        await frame()
      }
      // And the shapes, or the first whole picture stops for all of them at once.
      const shapes = surfaces.filter((surface) => surface !== cup)
      for (let i = 0; i < shapes.length && !over; ) {
        const from = performance.now()
        while (i < shapes.length && performance.now() - from < SLICE) {
          send(gl, scene, camera, shapes.slice(i, i + FEW))
          i += FEW
        }
        await frame()
      }
      journey.tell('paint', 1, 1)

      for (let i = 0; i < REHEARSALS && !over; i++) {
        // All of it, once as the eye sees it and once through the lens.
        if (i < 2) showing.current = 'asked'
        REHEARSED.through = i === 1
        advance(get().clock.elapsedTime + 1 / 60)
        if (typeof showing.current === 'function') showing.current()
        showing.current = 'nothing'
        REHEARSED.through = false
        await drawn(context, () => over)
        journey.tell('first', i + 1, REHEARSALS)
        await frame()
      }
      // On a page nobody is looking at nothing is painted, and that is not waited for.
      while (!over && !journey.painted && document.visibilityState === 'visible') await frame()
      if (over) return
      over = true
      onWarm()
    }
    if (seated) warm().catch((why) => fail(String(why)))
    return () => {
      over = true
      canvas.removeEventListener('webglcontextlost', lost)
    }
  }, [get, seated, onWarm, onFail])
  return null
}
