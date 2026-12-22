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
import { FLIGHT, pitchedAt, STREET, streetOf } from './dealing'
import { LIFTED } from './motion'
import { type Act, contact, fromSeat, HERO, SEATS, standsFor, tempo } from './stage'
import type { Voice } from './voices'

export interface Hit {
  at: number
  /** A recording the rest of the game uses too, or a voice made here for as long as it is needed. */
  effect: SoundEffect | `made:${Voice}`
  volume: number
  pan: number
  length: number
}

/** Every sound a hand makes, in time order. Pure: the same acts give the same score. */
export function score(hand: readonly Act[]): Hit[] {
  const hits: Hit[] = []
  let pan = 0
  const add = (at: number, effect: Hit['effect'], volume = 1, length = 0) =>
    hits.push({ at, effect, volume, pan, length })
  /** Chips on their way over the felt: touched, dragged, knocking together, and still. */
  const drag = (from: number, to: number, weight: number) => {
    add(from, 'made:click', 0.35 * weight)
    add(from + 0.02, 'made:slide', 0.3 * weight, to - from)
    add(from + 0.05, 'made:rattle', 0.26 * weight, (to - from) * 0.85)
    add(to, 'made:settle', 0.4 * weight)
  }
  for (const act of hand) {
    // Each heard from where it happens; the viewer's own things are in front of them.
    pan = 'seat' in act && act.seat !== HERO ? fromSeat(act.seat, 0, 0, 0.7)[0] * 0.5 : 0
    switch (act.kind) {
      case 'deal': {
        // Two rounds off the top, one card a beat, and a beat's rest for an empty chair, as they are drawn.
        for (const place of act.places ?? [...SEATS.map((seat) => seat.index), HERO])
          for (const round of [0, 1]) {
            const leaves = act.at + pitchedAt(place, round)
            pan = place === HERO ? 0 : fromSeat(place, 0, 0, 0.7)[0] * 0.5
            add(leaves + 0.02, 'made:flick', 0.26)
            add(leaves + 0.04, 'card_deal', 0.34)
            add(leaves + 0.06, 'made:glide', 0.2, FLIGHT * 0.8)
            add(leaves + FLIGHT * 0.86, 'made:land', 0.2)
          }
        break
      }
      case 'board':
        {
          const s = STREET[streetOf(act.from)]
          add(act.at + 0.04, 'card_slide', 0.35)
          for (let i = 0; i < act.count; i++) {
            add(act.at + s.lay + i * s.each, 'made:flick', 0.24)
            add(act.at + s.lay + i * s.each, 'card_deal', 0.4)
          }
          add(act.at + (s.turn + s.turned) / 2, 'card_flip', 0.9)
          add(act.at + s.turned, 'made:land', 0.35)
          add(act.at + s.out, 'card_slide', 0.6)
          for (let i = 0; i < act.count; i++)
            add(act.at + s.out + i * s.fan + s.glide * 0.8, 'made:land', 0.3)
        }
        break
      case 'check': {
        // Two raps, each as the knuckles come down.
        const quick = act.seat === HERO ? 1 : tempo(act.seat)
        for (const [rap, loud] of [
          [0.4, 1],
          [0.66, 0.8],
        ] as const)
          add(act.at + rap / quick, 'made:knock', loud * (act.seat === HERO ? 0.6 : 0.42))
        break
      }
      case 'fold':
        add(contact(act).release - 0.05, 'made:whisk', 0.3, 0.16)
        add(contact(act).release, 'card_slide', 0.4)
        add(contact(act).release + 0.42, 'made:land', 0.22)
        break
      case 'bet':
        drag(contact(act).grip, contact(act).release, act.big ? 1 : 0.75)
        add(contact(act).release, 'chip_bet', act.big ? 0.6 : 0.45)
        break
      case 'allin':
        drag(contact(act).grip, contact(act).release, 1.35)
        add(contact(act).grip + 0.05, 'chip_push', 0.6)
        add(contact(act).release + 0.06, 'chip_stack', 0.7)
        break
      case 'reveal':
        add(contact(act).grip, 'made:whisk', 0.28, 0.2)
        add(contact(act).release - 0.2, 'card_flip', 0.9)
        add(contact(act).release + 0.08, 'made:land', 0.35)
        break
      case 'gather':
        drag(act.at + 0.05, act.at + 0.88, 0.8)
        add(act.at + 0.5, 'chip_push', 0.35)
        break
      case 'win':
        if (act.big) add(act.at + 0.1, 'showdown_hush', 0.8)
        drag(contact(act).grip, contact(act).release, act.big ? 1.3 : 1)
        add(contact(act).grip, 'pot_push', act.big ? 0.8 : 0.6)
        add(contact(act).release, 'chip_stack', 0.8)
        if (act.seat === HERO) add(contact(act).release + 0.1, 'win_chime', 0.9)
        break
      case 'look':
        add(act.at + LIFTED.from, 'made:whisk', 0.12, 0.18)
        break
      case 'mood':
        // Only the sound of paper being lifted: everybody at the table sees it done.
        if (act.gesture === 'peek' && act.seat !== HERO)
          add(act.at + 0.6 / tempo(act.seat), 'made:whisk', 0.09, 0.18)
        break
      default:
        break
    }
  }
  // A chair going back as somebody gets up, and taking them again.
  for (const seat of new Set(hand.flatMap((act) => (act.kind === 'allin' ? [act.seat] : []))))
    for (const { up, down } of standsFor(seat, hand)) {
      pan = seat === HERO ? 0 : fromSeat(seat, 0, 0, 0)[0] * 0.5
      add(up + 0.1, 'made:scrape', 0.4, 0.75)
      if (Number.isFinite(down)) add(down + 0.4, 'made:scrape', 0.3, 0.6)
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
