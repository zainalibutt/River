'use client'

/** Draws somebody's own thing on the rail beside them. */

import { useFrame, useThree } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { carriage } from './carriage-sound'
import type { Clock } from './character'
import { chair, deciding, HOMEWARD } from './director'
import { KeepsakeButton } from './keepsake-button'
import { homeOf } from './keepsake-carry'
import { facingBoth, makeLooking } from './keepsake-mirror'
import type { TouchControl } from './keepsake-play'
import {
  dropKeepsake,
  type KeepsakeId,
  LOOKING,
  live,
  makeKeepsake,
  STILL,
  TOWARD,
} from './keepsakes'
import { AT_REST, KNOCKS } from './pistol-inspect'
import { type Act, fromSeat, HERO, HERO_AT, SEATS } from './stage'

/** The middle of a seated face, in its own frame. */
const FACE = new THREE.Vector3(0, 1.23, 0.1)
/** Nearer than this, whoever is looking has leant in, and the glass is turned to them. */
const LEANT = 0.6
/** How far of the way to it the eye goes after a thing in the hand: the table is still there round it. */
const AFTER = 0.2
/** How often it is asked again who is there to be seen in the glass, in frames. */
const AGAIN = 60

const NOBODY: readonly Act[] = []
const [glassAt, eyeAt, seen] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]

/** What the glass may show: every light, and what is under these two names. */
const mayShow = (node: THREE.Object3D) =>
  (node as THREE.Light).isLight || node.name === 'carriage' || node.name === 'owner'

export function Keepsake({
  id,
  seat,
  clock,
  acts = NOBODY,
  control,
}: {
  id: KeepsakeId
  seat: number
  clock: RefObject<Clock>
  acts?: readonly Act[]
  control: TouchControl
}) {
  const scene = useThree((s) => s.scene)
  const { made, looking } = useMemo(() => {
    const made = makeKeepsake(id)
    const looking = id === 'mirror' ? makeLooking() : null
    if (looking !== null) made.parts.leaf?.add(looking.glass)
    return { made, looking }
  }, [id])
  const state = useMemo(() => ({ frame: new THREE.Group(), frames: 0, heard: 0 }), [])
  const calm = useMemo(() => deciding(acts), [acts])
  useEffect(
    () => () => {
      looking?.dispose()
      dropKeepsake(made)
    },
    [made, looking],
  )
  const home = homeOf(seat, id)
  /** What is taken off the rail to be looked at brings the eye with it. */
  const near = () => {
    const free = control.state.action?.free
    if (!free || home === null) return null
    const { x, y, z } = free.finger
    return { k: free.near * AFTER, thing: fromSeat(seat, home.x + x, home.y + y, home.z + z) }
  }
  useFrame(({ camera }) => {
    if (home === null) return
    const { now } = clock.current
    const { frame } = state
    const own = seat === HERO ? HERO_AT : (SEATS[seat] ?? HERO_AT)
    frame.position.set(own.x, 0, own.z)
    frame.rotation.y = own.facing
    for (const part of [made.whole, made.stays]) {
      part?.position.set(home.x, home.y, home.z)
      part?.rotation.set(0, TOWARD, 0)
    }
    if (id === 'pistol') made.whole.quaternion.copy(AT_REST)
    const action = control.state.action
    // Heard as it is come to, and not over again if the clock is held.
    const age = action?.free ? action.t : 0
    for (const [at, what, loud] of KNOCKS)
      if (at > state.heard && at <= age) carriage[what](0.12, loud)
    state.heard = age
    const moved = action?.moved ?? STILL
    if (action) made.whole.position.add(action.offset)
    if (action?.free) {
      made.whole.position.add(action.free.at)
      made.whole.quaternion.copy(action.free.turned)
    }
    const hanging = THREE.MathUtils.smoothstep(action?.offset.y ?? 0, 0, 0.14)
    made.parts.chain?.rotation.set(-Math.PI * 0.5 * hanging, 0, -0.86 * hanging, 'ZXY')
    live(made, moved, now, new Date())
    if (looking === null) return
    if (state.frames++ % AGAIN === 0) {
      const all: THREE.Object3D[] = []
      scene.traverse((node) => {
        if (mayShow(node)) all.push(node)
      })
      looking.show(all)
    }
    // Kept as it was from when the camera is home until its owner has decided.
    const kept = calm.some(([from, to]) => now > from + HOMEWARD + 0.1 && now < to)
    looking.set(0, 0, 0.094 - moved.tilt * 0.021, kept)
    frame.updateMatrixWorld()
    glassAt.set(home.x, home.y + LOOKING.up, home.z)
    const near = camera.position.distanceTo(frame.localToWorld(seen.copy(glassAt))) < LEANT
    if (near) eyeAt.copy(camera.position)
    else eyeAt.set(...chair().at)
    const { round, back } = facingBoth(glassAt, FACE, frame.worldToLocal(eyeAt))
    made.whole.rotation.y = round
    made.parts.leaf?.rotation.set(-back - THREE.MathUtils.degToRad(moved.tilt), 0, 0)
  })
  if (home === null) return null
  return (
    <>
      <KeepsakeButton
        id={id}
        seat={seat}
        clock={clock}
        acts={acts}
        thing={fromSeat(seat, home.x, home.y + 0.05, home.z)}
        play={control.play}
        description={control.description}
        ready={control.ready}
        near={near}
      />
      <primitive object={state.frame}>
        <primitive object={made.whole} />
        {made.stays === null ? null : <primitive object={made.stays} />}
      </primitive>
    </>
  )
}
