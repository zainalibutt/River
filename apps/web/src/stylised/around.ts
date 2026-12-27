/**
 * Looking round the room.
 *
 * A drag turns the camera about the table, the wheel brings it nearer, and it stays where it is put
 * until a double click sends it back to the chair. It never leaves the carriage. While the viewer
 * has it the director does not: nothing takes the camera out of somebody's hand.
 */

import { type Frame, overHeads, type Shot } from './director'
import type { Spot } from './stage'

interface Turn {
  /** Radians about the table, radians up, and nearer or further. */
  yaw: number
  pitch: number
  zoom: number
}

export interface Around extends Turn {
  /** Whether the viewer has the camera. */
  held: boolean
  /** Where it has got to on the way to where the drag has asked for. */
  now: Turn & { w: number }
}

export const facingTable = (): Around => ({
  yaw: 0,
  pitch: 0,
  zoom: 1,
  held: false,
  now: { yaw: 0, pitch: 0, zoom: 1, w: 0 },
})

/** What it turns about: just over the middle of the felt. */
const PIVOT: Spot = [0, 0.92, -0.05]
/** The inside of the carriage a camera may use, clear of the panelling and the lamp. */
export const ROOM = {
  left: 2.75,
  right: 2.4,
  bar: 1.8,
  back: -1.72,
  front: 2.85,
  low: 0.95,
  high: 2.3,
}
const [FLAT, STEEP] = [0.06, 1.2]
/** Pixels dragged, as an angle. */
const TURN = 0.0052

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))

export function drag(around: Around, dx: number, dy: number): void {
  around.held = true
  around.yaw -= dx * TURN
  around.pitch = clamp(around.pitch + dy * TURN * 0.7, -0.75, 0.95)
}
export function nearer(around: Around, by: number): void {
  around.held = true
  around.zoom = clamp(around.zoom * Math.exp(by * 0.0011), 0.38, 1.25)
}
export function letGo(around: Around): void {
  around.held = false
  // The short way home, however many times round it has been.
  around.now.yaw -= Math.round(around.now.yaw / (2 * Math.PI)) * 2 * Math.PI
  around.yaw = 0
  around.pitch = 0
  around.zoom = 1
}

/** Brings the camera a frame closer to where it was asked to be. */
export function follow(around: Around, dt: number): void {
  const { now } = around
  const k = 1 - Math.exp(-dt * (around.held ? 11 : 4.5))
  now.yaw += (around.yaw - now.yaw) * k
  now.pitch += (around.pitch - now.pitch) * k
  now.zoom += (around.zoom - now.zoom) * k
  now.w += ((around.held ? 1 : 0) - now.w) * k
  if (!around.held && now.w < 0.0005) now.w = 0
}

/** The view from where the viewer has turned to, starting from their own chair. */
export function turned(chair: Shot, { yaw, pitch, zoom }: Turn): Shot {
  const [dx, dy, dz] = [chair.at[0] - PIVOT[0], chair.at[1] - PIVOT[1], chair.at[2] - PIVOT[2]]
  const whole = Math.hypot(dx, dy, dz)
  const far = whole * zoom
  const up = clamp(Math.asin(dy / whole) + pitch, FLAT, STEEP)
  const round = Math.atan2(dx, dz) + yaw
  const [ux, uy, uz] = [
    Math.sin(round) * Math.cos(up),
    Math.sin(up),
    Math.cos(round) * Math.cos(up),
  ]
  // The corner by the bar has people standing in it.
  const right = ROOM.right - (ROOM.right - ROOM.bar) * clamp((0.05 - uz) / 0.25, 0, 1)
  // Shorter where the wall is nearer, so it slides along the panelling and never through it.
  const reach = Math.min(
    far,
    Math.abs(ux) < 1e-4 ? far : (ux < 0 ? ROOM.left : right) / Math.abs(ux),
    uz > 1e-4 ? (ROOM.front - PIVOT[2]) / uz : uz < -1e-4 ? (ROOM.back - PIVOT[2]) / uz : far,
  )
  // Turned a little way it still looks where the chair looks; further round, at the table itself.
  const own = Math.max(0, 1 - Math.hypot(yaw, pitch) / 0.9) * clamp((zoom - 0.38) / 0.62, 0, 1)
  return {
    at: overHeads([
      PIVOT[0] + ux * reach,
      clamp(PIVOT[1] + uy * Math.max(reach, far * 0.75), ROOM.low, ROOM.high),
      PIVOT[2] + uz * reach,
    ]),
    aim: [
      PIVOT[0] + (chair.aim[0] - PIVOT[0]) * own,
      PIVOT[1] + (chair.aim[1] - PIVOT[1]) * own,
      PIVOT[2] + (chair.aim[2] - PIVOT[2]) * own,
    ],
    fov: chair.fov,
  }
}

/** What the director wants, given up to the viewer by as much as they have taken it. */
export function mixed(filmed: Frame, own: Shot, w: number): Frame {
  if (w <= 0) return filmed
  const to = (a: Spot, b: Spot): Spot => [
    a[0] + (b[0] - a[0]) * w,
    a[1] + (b[1] - a[1]) * w,
    a[2] + (b[2] - a[2]) * w,
  ]
  return {
    at: to(filmed.at, own.at),
    aim: to(filmed.aim, own.aim),
    fov: filmed.fov + (own.fov - filmed.fov) * w,
    focus: to(filmed.focus, own.aim),
    blur: filmed.blur * (1 - w),
    dim: filmed.dim * (1 - w),
  }
}
