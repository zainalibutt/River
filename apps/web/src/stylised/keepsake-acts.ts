import { MathUtils, Quaternion, Vector3 } from 'three'
import { type KeepsakeId, STILL, TOWARD } from './keepsakes'
import { INSPECT, type Inspecting, inspecting } from './pistol-inspect'

export const TOUCHES = {
  bourbon: ['Swirl', 'To the lamp'],
  'pocket-watch': ['Snap', 'Wind'],
  mirror: ['Tilt', 'Hair'],
  pistol: ['Inspect'],
} as const satisfies Record<KeepsakeId, readonly string[]>
export type Touch = (typeof TOUCHES)[KeepsakeId][number]
export const LENGTH: Record<Touch, number> = {
  Swirl: 1.5,
  'To the lamp': 1.6,
  Snap: 0.9,
  Wind: 1.5,
  Tilt: 1.2,
  Hair: 1.8,
  Inspect: INSPECT,
}

const ease = MathUtils.smoothstep
const tau = Math.PI * 2

// A short ease at each end leaves time for the long way back from the temple.
function returning(x: number) {
  const edge = 0.055
  const ramp = (s: number) => (s < edge ? (s * s) / (2 * edge) : s - edge / 2) / (1 - edge)
  return x < 0.5 ? 1 - ramp(Math.max(0, x)) : ramp(1 - x)
}

/** Freeze the touch when play resumes and bring the hand and the object back together. */
export function touchAt(name: Touch, age: number, stop = Infinity) {
  const end = LENGTH[name]
  if (age < 0 || age >= (stop < end ? stop + 0.3 : end)) return null
  const t = Math.min(age, stop)
  const left = returning((age - stop) / 0.3)
  const reach = ease(t, 0, 0.26) * (1 - ease(t, end - 0.3, end))
  const moved = { ...STILL }
  const offset = new Vector3()
  let lift = 0
  let free: Inspecting | null = null
  const pulse = (a: number, b: number, c: number, d: number) => ease(t, a, b) * (1 - ease(t, c, d))
  switch (name) {
    case 'Swirl': {
      const round = 3 * MathUtils.clamp((t - 0.26) / 0.94, 0, 1)
      moved.stir = pulse(0.26, 0.37, 1.09, 1.2) * left
      moved.round = round + (Math.round(round / 3) * 3 - round) * (1 - left)
      const r = moved.stir * 0.012
      offset.set(Math.sin(round * tau) * r, 0, Math.cos(round * tau) * r)
      break
    }
    case 'To the lamp':
      lift = pulse(0.26, 0.6, 1.1, 1.45)
      offset.set(0.154, 0.358, -0.084).multiplyScalar(lift * left)
      break
    case 'Snap':
      moved.lid = pulse(0.26, 0.33, 0.54, 0.62) * left
      break
    case 'Wind': {
      lift = pulse(0.26, 0.56, 1.02, 1.26)
      offset.set(0.202, 0.19, -0.17).multiplyScalar(lift * left)
      const turns = MathUtils.clamp((t - 0.55) / 0.49, 0, 1) * 6
      moved.crown = Math.floor(turns) + ease(turns % 1, 0, 0.78)
      break
    }
    case 'Tilt':
      moved.tilt = 9 * pulse(0.26, 0.54, 0.63, 0.9) * left
      break
    case 'Inspect': {
      free = inspecting(t, TOWARD)
      // Wherever it had got to, it goes straight back into its cup.
      const home = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), TOWARD)
      free.at.multiplyScalar(left)
      free.finger.multiplyScalar(left)
      free.turned.copy(home.slerp(free.turned, left))
      free.near *= left
      moved.spin = (free.stand * left) / tau
      moved.open = free.open * left
      break
    }
  }
  const w =
    name === 'Hair'
      ? pulse(0, 0.65, 1.36, 1.8)
      : name === 'Inspect'
        ? pulse(0, 0.62, 5.98, INSPECT)
        : reach
  return { name, t, moved, offset, lift, free, w: w * left }
}
export type TouchPose = NonNullable<ReturnType<typeof touchAt>>
