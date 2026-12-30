'use client'

import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Clock } from './character'
import { drawnTo, LEANS_IN, leaningIn } from './director'
import { type KeepsakeId, NAMES } from './keepsakes'
import { mayPerform, shutFor } from './manners-gate'
import type { Act, Spot } from './stage'

const HOLD = 0.35
const seconds = () => performance.now() / 1000

export class Press {
  down: number | null = null
  back = 0
  from = 0
  clicked = false

  begin(t: number) {
    if (this.down !== null) return
    this.down = t
    this.clicked = false
  }

  amount(t: number) {
    return this.down === null
      ? this.from * Math.max(0, 1 - (t - this.back) / LEANS_IN.back)
      : THREE.MathUtils.clamp((t - this.down - HOLD) / LEANS_IN.there, 0, 1)
  }

  end(t: number, cancel = false) {
    if (this.down === null) return
    this.clicked = !cancel && t - this.down < HOLD
    this.from = this.amount(t)
    this.back = t
    this.down = null
  }
}

export function KeepsakeButton({
  id,
  seat,
  clock,
  acts,
  thing,
  description,
  play,
  ready,
  near,
}: {
  id: KeepsakeId | 'cigar'
  seat: number
  clock: RefObject<Clock>
  acts: readonly Act[]
  thing: Spot
  description: string
  play: () => void
  ready: () => boolean
  /** Where it has been taken to be looked at, and how far the eye has come after it. */
  near?: () => { k: number; thing: Spot } | null
}) {
  const button = useRef<HTMLButtonElement>(null)
  const press = useMemo(() => new Press(), [])
  const spans = useMemo(() => shutFor(acts, seat), [acts, seat])
  const cancel = () => press.end(seconds(), true)
  useEffect(() => {
    const lost = () => press.end(seconds(), true)
    window.addEventListener('blur', lost)
    return () => window.removeEventListener('blur', lost)
  }, [press])
  const allowed = () => ready() && mayPerform(acts, seat, clock.current.now)
  useFrame(({ camera }) => {
    const { now } = clock.current
    const shut = !ready() || spans.some(([a, b]) => now >= a && now < b)
    if (button.current && button.current.disabled !== shut) button.current.disabled = shut
    if (shut) cancel()
    const held = near?.() ?? null
    const k = held === null ? press.amount(seconds()) : held.k
    if (k <= 0 || !(camera instanceof THREE.PerspectiveCamera)) return
    const aim = camera.getWorldDirection(new THREE.Vector3()).add(camera.position)
    const from = { at: camera.position.toArray(), aim: aim.toArray(), fov: camera.fov }
    const shot = held === null ? leaningIn(from, thing, k) : drawnTo(from, held.thing, k)
    camera.position.set(...shot.at)
    camera.lookAt(...shot.aim)
    camera.fov = shot.fov
    camera.updateProjectionMatrix()
  }, -0.5)
  return (
    <Html center position={thing} zIndexRange={[2, 1]}>
      <button
        ref={button}
        type="button"
        className="rc-icon"
        aria-label={id === 'cigar' ? 'Cigar' : NAMES[id]}
        aria-description={`${description}. Hold to look closer.`}
        style={{
          background: 'transparent',
          border: 0,
          width: id === 'pistol' ? 76 : 44,
          height: id === 'pistol' ? 64 : 44,
          touchAction: 'none',
          userSelect: 'none',
        }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || !allowed()) return
          e.currentTarget.setPointerCapture(e.pointerId)
          press.begin(seconds())
        }}
        onPointerUp={(e) => {
          if (e.isPrimary && e.button === 0) press.end(seconds())
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onBlur={cancel}
        onKeyDown={(e) => {
          if (e.key !== ' ' && e.key !== 'Enter') return
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat && allowed()) press.begin(seconds())
        }}
        onKeyUp={(e) => {
          if (e.key !== ' ' && e.key !== 'Enter') return
          e.preventDefault()
          e.stopPropagation()
          press.end(seconds())
          if (press.clicked && allowed()) play()
          press.clicked = false
        }}
        onClick={(e) => {
          if ((e.detail === 0 || press.clicked) && allowed()) play()
          press.clicked = false
        }}
      />
    </Html>
  )
}
