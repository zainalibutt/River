'use client'

import { useFrame } from '@react-three/fiber'
import { type RefObject, useCallback, useMemo, useState } from 'react'
import * as THREE from 'three'
import type { Clock } from './character'
import { TOUCHES, type Touch, type TouchPose, touchAt } from './keepsake-acts'
import { handFor, homeOf } from './keepsake-carry'
import type { KeepsakeId } from './keepsakes'
import { mayPerform, shutsAfter } from './manners-gate'
import type { Pose } from './motion'
import { createRig } from './rig'
import type { Act } from './stage'

interface Playing {
  name: Touch
  at: number
  stop: number
}

export function useTouches(
  id: KeepsakeId | null,
  seat: number,
  clock: RefObject<Clock>,
  acts: readonly Act[],
  ready: () => boolean,
  preview?: Touch,
) {
  const [next, setNext] = useState({ id, index: 0 })
  const state = useMemo(() => {
    const where = id === null ? null : homeOf(seat, id)
    const home = where && new THREE.Vector3(where.x, where.y, where.z)
    return {
      home,
      playing: preview ? ({ name: preview, at: 0, stop: Infinity } as Playing) : null,
      action: null as TouchPose | null,
    }
  }, [id, seat, preview])
  const hands = useMemo(() => ({ carry: null as ReturnType<typeof handFor> | null }), [])
  // Take the joints once, before the first seated pose.
  const owner = useCallback(
    (group: THREE.Group | null) => {
      hands.carry = group ? handFor(createRig(group)) : null
    },
    [hands],
  )
  const onPose = (pose: Pose) => {
    if (state.action && state.home) hands.carry?.(pose, state.home, state.action)
  }
  const choices = id && TOUCHES[id]
  const index = next.id === id ? next.index : 0
  const name = choices?.[index % choices.length]
  const play = () => {
    const { now } = clock.current
    if (!name || state.playing || !ready() || !mayPerform(acts, seat, now)) return
    state.playing = { name, at: now, stop: Infinity }
    setNext({ id, index: index + 1 })
  }
  useFrame(() => {
    const run = state.playing
    if (!run) return
    const { now } = clock.current
    const age = now - run.at
    const shut = shutsAfter(acts, seat, run.at)
    if (!ready() || now >= shut) run.stop = Math.min(run.stop, age)
    state.action = touchAt(run.name, age, run.stop)
    if (!preview && !state.action) state.playing = null
  }, -0.6)
  return { state, owner, onPose, play, description: name ?? '', ready }
}
export type TouchControl = ReturnType<typeof useTouches>
