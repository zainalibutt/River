'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useMemo, useRef } from 'react'
import type * as THREE from 'three'
import { Lens, type LensState } from './lens'

/**
 * A camera on a tripod, for the pictures and the film the front page is made of. On the workbench
 * only (?free=1): whoever is filming says each frame where it stands, by window.riverFilm, and the
 * lens is the room's own.
 */
export interface FilmFrame {
  at: [number, number, number]
  aim: [number, number, number]
  fov: number
  /** Which part of the picture's width what is aimed at stands left or right of its middle. */
  shift?: number
  focus?: number
  blur?: number
}

export function FilmCamera({ lens }: { lens?: RefObject<LensState> }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  const own = useRef<LensState>({ focus: 1.6, blur: 0 })
  const glass = useMemo(() => lens ?? own, [lens])
  useFrame(() => {
    const frame = (window as { riverFilm?: FilmFrame }).riverFilm
    if (frame === undefined) return
    camera.position.set(...frame.at)
    camera.fov = frame.fov
    camera.near = 0.05
    camera.lookAt(...frame.aim)
    const { width, height } = size
    camera.setViewOffset(width, height, -(frame.shift ?? 0) * width, 0, width, height)
    camera.updateProjectionMatrix()
    glass.current.focus = frame.focus ?? 1.6
    glass.current.blur = frame.blur ?? 0
  }, -0.5)
  return lens === undefined ? <Lens lens={own} /> : null
}
