'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { tableSound } from '@/lib/table-sound'
import { room } from './acoustics'
import type { Clock } from './character'
import { ghostAt, hitsLamp, LENGTH, lightsUp, pressed, untilMidnight } from './secret'
import { ghostMaterial, ghostSheets } from './secret-glass'
import { haunt } from './secret-sound'
import { AIR } from './smoke'
import type { Mood } from './train'

/** Further than this, in pixels, and it was the room being turned, not the lamp being touched. */
const STEADY = 6
/** How far down the room goes: the sconces glow on, and the table keeps all its own light. */
const DOWN = 0.78
const COLD = new THREE.Color('#8ff5e2')

/** Something outside, once in a while, for whoever knows to ask the lamp. */
export function Secret({
  clock,
  mood,
  start,
  calm: decisions,
  onCall,
}: {
  clock: RefObject<Clock>
  mood?: RefObject<Mood> | undefined
  /** When it was last called, on the table's own clock. */
  start: number | null
  /** When the viewer is deciding: the room keeps its lights then, whatever is outside. */
  calm: readonly (readonly [from: number, to: number])[]
  onCall: (at: number) => void
}) {
  const canvas = useThree((s) => s.gl.domElement)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const mesh = useRef<THREE.Mesh>(null)
  const made = useMemo(() => ({ sheets: ghostSheets(), glass: ghostMaterial() }), [])
  useEffect(
    () => () => {
      made.sheets.dispose()
      made.glass.dispose()
    },
    [made],
  )
  const calm = useRef(false)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => {
      calm.current = query.matches
    }
    read()
    query.addEventListener('change', read)
    return () => query.removeEventListener('change', read)
  }, [])

  const showing = useRef(start)
  showing.current = start
  useEffect(() => {
    const call = () => {
      const { now } = clock.current
      const was = showing.current
      if (was !== null && now >= was && now < was + LENGTH) return
      onCall(now)
    }

    // It only watches: every press still goes on to whatever it was meant for.
    let from: { id: number; x: number; y: number } | null = null
    let presses: number[] = []
    let touched = Number.NEGATIVE_INFINITY
    const ray = new THREE.Raycaster()
    const down = (e: PointerEvent) => {
      from = e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
    }
    const up = (e: PointerEvent) => {
      const began = from
      from = null
      if (began === null || began.id !== e.pointerId || e.target !== canvas) return
      if (Math.hypot(e.clientX - began.x, e.clientY - began.y) > STEADY) return
      const at = canvas.getBoundingClientRect()
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - at.left) / at.width) * 2 - 1,
          1 - ((e.clientY - at.top) / at.height) * 2,
        ),
        camera,
      )
      const { origin, direction } = ray.ray
      if (!hitsLamp(origin.toArray(), direction.toArray())) return
      touched = e.timeStamp
      const next = pressed(presses, e.timeStamp)
      presses = next.presses
      if (next.rung) call()
    }
    // Two of three quick presses are a double click, which would send a turned camera home.
    const twice = (e: MouseEvent) => {
      if (e.target === canvas && e.timeStamp - touched < 80) e.stopPropagation()
    }
    canvas.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('dblclick', twice, true)

    let timer = 0
    const wait = () => {
      timer = window.setTimeout(() => {
        // A machine that slept through it has missed it.
        const late = 86_400_000 - untilMidnight(new Date())
        if (late < 60_000 && document.visibilityState === 'visible') call()
        wait()
      }, untilMidnight(new Date()) + 40)
    }
    wait()
    return () => {
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('dblclick', twice, true)
      window.clearTimeout(timer)
    }
  }, [canvas, camera, clock, onCall])

  const ghost = () => (start === null ? null : ghostAt(clock.current.now - start, calm.current))

  // After the camera has said how dark the room is, and before the room is told.
  const dimmed = useRef<{ was: number; set: number } | null>(null)
  useFrame(() => {
    if (mood === undefined) return
    const down = (ghost()?.dim ?? 0) * DOWN * lightsUp(decisions, clock.current.now)
    if (down === 0 && dimmed.current === null) return
    const was = mood.current.dim === dimmed.current?.set ? dimmed.current.was : mood.current.dim
    const set = Math.max(was, down)
    mood.current.dim = set
    dimmed.current = down === 0 ? null : { was, set }
  }, -0.5)

  const moon = useRef<{ light: THREE.DirectionalLight; colour: THREE.Color } | null>(null)
  const heard = useRef<{ last: number | null; stop: (() => void) | null }>({
    last: null,
    stop: null,
  })
  useEffect(
    () => () => {
      heard.current.stop?.()
      moon.current?.light.color.copy(moon.current.colour)
    },
    [],
  )
  useFrame(() => {
    if (mesh.current === null) return
    const { now } = clock.current
    const g = ghost()
    mesh.current.visible = g !== null

    const { last } = heard.current
    heard.current.last = now
    if (start !== null && last !== null && last <= start && now >= start && now - last < 1) {
      const out = tableSound.output()
      if (out !== null && out.context.state === 'running' && !tableSound.isMuted()) {
        heard.current.stop?.()
        heard.current.stop = haunt(out.context, room(out.context, out.master).far, calm.current)
      }
    }

    if (g === null) {
      if (moon.current !== null) {
        moon.current.light.color.copy(moon.current.colour)
        moon.current = null
      }
      return
    }
    const { uniforms } = made.glass
    const set = (name: string, value: number) => {
      const uniform = uniforms[name]
      if (uniform !== undefined) uniform.value = value
    }
    set('time', now)
    for (const name of ['sky', 'train', 'front', 'hand', 'hat'] as const) set(name, g[name])

    // The moon at the windows is already a light in the room; tonight it has company.
    if (moon.current === null)
      scene.traverse((node) => {
        const light = node as THREE.DirectionalLight
        if (light.isDirectionalLight) moon.current = { light, colour: light.color.clone() }
      })
    const held = moon.current
    if (held === null) return
    const own = held.light.userData.base as number | undefined
    if (own === undefined) return
    const wave = 0.85 + 0.15 * Math.sin(now * 0.9)
    held.light.color.copy(held.colour).lerp(COLD, 0.7 * g.sky)
    held.light.intensity = own * (1 - 0.62 * (mood?.current.dim ?? 0)) * (1 + 2.4 * g.sky * wave)
  })

  return (
    <mesh
      ref={mesh}
      name={AIR}
      geometry={made.sheets}
      material={made.glass}
      visible={false}
      frustumCulled={false}
      // Under the smoke, which is in the room, and over the country, which is not.
      renderOrder={-10}
    />
  )
}
