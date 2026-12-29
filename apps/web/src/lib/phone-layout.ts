import { PORTRAIT, type TableGeometry } from './table-2d-geometry'

export const PHONE_HEADER_HEIGHT = 64
export const PHONE_DOCK_HEIGHT = 178
export const PHONE_STATUS_HEIGHT = 32
export const PHONE_SAFE_RESERVE = 44
/** Below this there is no room between one plate and the next for a face to stand. */
const PHONE_ROOM_FOR_FACES = 470

export function phoneViewport(width: number, height: number): boolean {
  return width < 1024 && height > width
}

/** The same question of the window as it is now. */
export function phoneWindow(): boolean {
  return phoneViewport(window.innerWidth, window.innerHeight)
}

export function phoneKeyboardInset(
  height: number,
  visibleHeight: number,
  offsetTop: number,
): number {
  return Math.max(0, height - visibleHeight - offsetTop)
}

export function phoneGeometry(width: number, height: number): TableGeometry {
  const tableHeight = Math.max(
    280,
    height - PHONE_HEADER_HEIGHT - PHONE_DOCK_HEIGHT - PHONE_STATUS_HEIGHT - PHONE_SAFE_RESERVE,
  )
  const close = tableHeight < PHONE_ROOM_FOR_FACES
  return {
    ...PORTRAIT,
    close,
    stage: { width, height: tableHeight },
    a: (width - 112) / 2,
    // The dealer stands over the head; below the foot a short screen has nothing to spare.
    b: (tableHeight - (close ? 68 : 100)) / 2,
    rail: 12,
    centre: { x: width / 2, y: tableHeight / 2 + (close ? 15 : 0) },
    tilt: 12,
    perspective: 2600,
    eye: { x: width / 2, y: tableHeight / 3 },
    // As small as a name and a stack can be read, and no smaller than a fingertip.
    placard: { width: close ? 98 : 84, height: 44 },
    boardCard: { width: 36, height: 50 },
    boardGap: 4,
    holeCard: { width: 18, height: 25 },
  }
}
