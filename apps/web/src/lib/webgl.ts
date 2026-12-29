import { useSyncExternalStore } from 'react'
import { phoneWindow } from './phone-layout'
import { THREE_D } from './three-d'

let drawable: boolean | null = null

/**
 * Whether this browser can draw the 3D room, which needs WebGL 2. Without it the loading screen
 * would wait for a picture that never comes.
 *
 * It is found out once, by asking for a context and giving it straight back, since a browser
 * keeps only so many. Where the build has no 3D room nothing is asked for.
 */
export function canDrawRoom(
  offered: boolean = THREE_D,
  canvas: () => Pick<HTMLCanvasElement, 'getContext'> = () => document.createElement('canvas'),
): boolean {
  if (!offered || typeof window === 'undefined') return false
  if (drawable !== null) return drawable
  try {
    const context = canvas().getContext('webgl2') as WebGL2RenderingContext | null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    drawable = context !== null
  } catch {
    drawable = false
  }
  return drawable
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/** A phone's table is always flat, so a phone is never put to the trouble of the question. */
const offeredHere = () => THREE_D && (phoneWindow() || canDrawRoom())
/** The server cannot ask, and its page must match the browser's first drawing of it. */
const offeredByBuild = () => THREE_D

/** Whether to offer the 3D table in this window. */
export function useRoomOffered(): boolean {
  return useSyncExternalStore(subscribe, offeredHere, offeredByBuild)
}
