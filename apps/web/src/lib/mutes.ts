import type { SocialEvent } from '@river/server/wire'
import type { SeatBubble, SocialFeedEntry } from './social'

/**
 * Whose talk this browser leaves out, by player id. Nobody else is ever told of it.
 *
 * It covers what somebody says and the gestures they choose to make. It never covers what
 * tells how the hand is played: a look at their cards, a bet called out, or who took the pot.
 */
export const MUTED_KEY = 'river:muted-players'

/** Guests come and go under new ids, so the list lets go of its oldest rather than grow for ever. */
export const MUTES_KEPT = 200

type Quiet = ReadonlySet<string>

export function readMutes(storage: Pick<Storage, 'getItem'>): readonly string[] {
  try {
    const held: unknown = JSON.parse(storage.getItem(MUTED_KEY) ?? '[]')
    if (!Array.isArray(held)) return []
    return held
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64)
      .slice(-MUTES_KEPT)
  } catch {
    return []
  }
}

export function writeMutes(storage: Pick<Storage, 'setItem'>, muted: readonly string[]): void {
  try {
    storage.setItem(MUTED_KEY, JSON.stringify(muted))
  } catch {
    // Storage is blocked or full: the mutes last as long as the page.
  }
}

export function withMute(muted: readonly string[], playerId: string): readonly string[] {
  return [...muted.filter((id) => id !== playerId), playerId].slice(-MUTES_KEPT)
}

export function withoutMute(muted: readonly string[], playerId: string): readonly string[] {
  return muted.filter((id) => id !== playerId)
}

/** Whether something that has just happened at the table is somebody muted having their say. */
export function unheard(event: SocialEvent, quiet: Quiet): boolean {
  if (!quiet.has(event.playerId)) return false
  // The end of an emote or of speaking gets through, so that one begun before the mute still stops.
  return (
    event.kind === 'chat' || event.kind === 'emote' || (event.kind === 'speaking' && event.speaking)
  )
}

/** The feed without what they said or did. Lines the table wrote about their play stay. */
export function feedWithout(
  feed: readonly SocialFeedEntry[],
  quiet: Quiet,
): readonly SocialFeedEntry[] {
  return feed.some((entry) => entry.kind !== 'vo' && quiet.has(entry.playerId))
    ? feed.filter((entry) => entry.kind === 'vo' || !quiet.has(entry.playerId))
    : feed
}

export function bubblesWithout(
  bubbles: readonly SeatBubble[],
  quiet: Quiet,
): readonly SeatBubble[] {
  return bubbles.some((bubble) => quiet.has(bubble.playerId))
    ? bubbles.filter((bubble) => !quiet.has(bubble.playerId))
    : bubbles
}
