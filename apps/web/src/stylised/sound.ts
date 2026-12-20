/**
 * What the carriage sounds like.
 *
 * Two layers. The table: every card and chip makes its sound at the moment it is drawn landing,
 * worked out from the same public acts that move it, so a sound can never say more than the
 * felt shows. The train: a rail rhythm, a low rumble and the odd creak of the panelling, made
 * in the browser rather than fetched, and played through the game's own sound so its mute
 * silences them too.
 */

import type { SoundEffect } from '@/lib/table-sound'
import { type Act, contact, HERO, SEATS } from './stage'

export interface Hit {
  at: number
  effect: SoundEffect
  volume: number
}

/** Every sound a hand makes, in time order. Pure: the same acts give the same score. */
export function score(hand: readonly Act[]): Hit[] {
  const hits: Hit[] = []
  const add = (at: number, effect: SoundEffect, volume = 1) => hits.push({ at, effect, volume })
  for (const act of hand) {
    switch (act.kind) {
      case 'deal': {
        const seats = act.places?.length ?? SEATS.length + 1
        // Two rounds off the top, one card a beat, as the cards are drawn leaving the hand.
        for (let n = 0; n < seats * 2; n++) add(act.at + n * 0.16 + 0.2, 'card_deal', 0.7)
        break
      }
      case 'board':
        for (let i = 0; i < act.count; i++) {
          add(act.at + i * 0.14 + 0.45, 'card_slide', 0.6)
          add(act.at + 0.62 + i * 0.11, 'card_flip', 0.8)
        }
        break
      case 'check':
        add(act.at + 0.35, 'check_tap', act.seat === HERO ? 0.9 : 0.55)
        break
      case 'fold':
        add(contact(act).release, 'card_slide', 0.5)
        break
      case 'bet':
        add(contact(act).release, 'chip_bet', 0.75)
        break
      case 'allin':
        add(contact(act).release, 'chip_push', 1)
        add(contact(act).release + 0.12, 'chip_stack', 0.7)
        break
      case 'reveal':
        add(contact(act).release - 0.2, 'card_flip', 0.9)
        break
      case 'gather':
        add(act.at + 0.5, 'chip_push', 0.6)
        break
      case 'win':
        if (act.big) add(act.at + 0.1, 'showdown_hush', 0.8)
        add(contact(act).grip, 'pot_push', act.big ? 1 : 0.8)
        add(contact(act).release, 'chip_stack', 0.8)
        if (act.seat === HERO) add(contact(act).release + 0.1, 'win_chime', 0.9)
        break
      default:
        break
    }
  }
  return hits.sort((a, b) => a.at - b.at)
}

/** The hits that fall in (from, to]; a long jump (a tab come back, a seek) plays none of them. */
export function due(hits: readonly Hit[], from: number, to: number): Hit[] {
  if (to - from > 0.5 || to <= from) return []
  return hits.filter((hit) => hit.at > from && hit.at <= to)
}

/** Wheels over a rail joint: two pairs of knocks, the bogie at each end of the carriage. */
export const JOINT_EVERY = 1.62
const KNOCKS = [0, 0.11, 0.86, 0.97]

/**
 * The train's own sound, built on a context the game already unlocked.
 * Returns a function to stop it.
 */
export function startTrain(
  context: AudioContext,
  out: AudioNode,
  level = 1,
  quiet: () => boolean = () => false,
): () => void {
  const bus = context.createGain()
  bus.gain.value = 0
  bus.gain.linearRampToValueAtTime(0.5 * level, context.currentTime + 3)
  bus.connect(out)

  // A second of noise, looped, is all three layers need.
  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const data = noise.getChannelData(0)
  let brown = 0
  for (let i = 0; i < data.length; i++) {
    brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02
    data[i] = brown * 3.5
  }
  const source = (rate = 1) => {
    const node = context.createBufferSource()
    node.buffer = noise
    node.loop = true
    node.playbackRate.value = rate
    return node
  }

  // The rumble: the floor, the bogies, the air past the windows.
  const rumble = source()
  const low = context.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 140
  const swell = context.createGain()
  swell.gain.value = 0.55
  const sway = context.createOscillator()
  sway.frequency.value = 0.09
  const swayDepth = context.createGain()
  swayDepth.gain.value = 0.12
  sway.connect(swayDepth).connect(swell.gain)
  rumble.connect(low).connect(swell).connect(bus)
  rumble.start()
  sway.start()

  // The joints, scheduled a little ahead so the timing never depends on the frame rate.
  const knock = (at: number, strength: number) => {
    const hit = source(0.7 + Math.random() * 0.15)
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 180 + Math.random() * 40
    band.Q.value = 3
    const env = context.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(0.9 * strength, at + 0.006)
    env.gain.exponentialRampToValueAtTime(0.001, at + 0.16)
    hit.connect(band).connect(env).connect(bus)
    hit.onended = () => env.disconnect()
    hit.start(at, Math.random())
    hit.stop(at + 0.2)
  }
  // Panelling working against itself: a slow, narrow, falling squeak, now and then.
  const creak = (at: number) => {
    const hit = source(1)
    const band = context.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 28
    const pitch = 520 + Math.random() * 380
    band.frequency.setValueAtTime(pitch, at)
    band.frequency.exponentialRampToValueAtTime(pitch * 0.82, at + 0.7)
    const env = context.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(0.5, at + 0.25)
    env.gain.linearRampToValueAtTime(0, at + 0.8)
    hit.connect(band).connect(env).connect(bus)
    hit.onended = () => env.disconnect()
    hit.start(at, Math.random())
    hit.stop(at + 0.85)
  }

  let next = context.currentTime + 0.5
  let creakAt = context.currentTime + 6 + Math.random() * 8
  const timer = setInterval(() => {
    const now = context.currentTime
    const ahead = now + 0.6
    // A throttled or hidden tab comes back to the next joint, not a pile of missed ones.
    if (next < now) next += Math.ceil((now - next) / JOINT_EVERY) * JOINT_EVERY
    if (creakAt < now) creakAt = now + 9 + Math.random() * 14
    // Muted, or nobody looking: nothing new is scheduled, and the rumble alone hums on at zero.
    if (quiet()) return
    while (next < ahead) {
      for (const [i, offset] of KNOCKS.entries()) knock(next + offset, i % 2 === 0 ? 1 : 0.7)
      next += JOINT_EVERY
    }
    if (creakAt < ahead) {
      creak(creakAt)
      creakAt += 9 + Math.random() * 14
    }
  }, 200)

  return () => {
    clearInterval(timer)
    bus.gain.cancelScheduledValues(context.currentTime)
    bus.gain.setTargetAtTime(0, context.currentTime, 0.3)
    setTimeout(() => {
      rumble.stop()
      sway.stop()
      bus.disconnect()
    }, 1500)
  }
}
