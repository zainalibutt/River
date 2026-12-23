import type { Beat, Stand } from './motion'

export interface Told {
  beats: readonly Beat[]
  stands: readonly Stand[]
}

/** How long what somebody did is kept in mind, in seconds: longer than anything of theirs can hang on it. */
const MINDED = 90
/** News may be told a little after its moment. Any later, and the table has already gone on without it. */
const LATE = 2

/**
 * What somebody has done so far, with fresh news of it.
 *
 * What they are doing now follows from what happened before: a glass was put down because they were called.
 * The table forgets a hand when the next is dealt, and thinks better of idle talk, but nobody can undo what
 * they have been seen to do. So what had begun by `now` stays, and nothing is slipped in behind it;
 * `told` is when the news before this came.
 */
function remembered(had: Told, news: Told, told: number, now: number): Told {
  // A clock that has been turned back has nothing to remember.
  if (now < told) return news
  const same = (a: Beat, b: Beat) => a.at === b.at && a.gesture === b.gesture
  const began = had.beats.filter(({ at }) => at <= now && at > now - MINDED)
  const late = (at: number) => told > 0 && at < told - LATE
  const beats = [
    ...began.filter((beat) => !news.beats.some((other) => same(beat, other))),
    ...news.beats.filter((beat) => !late(beat.at) || had.beats.some((other) => same(beat, other))),
  ]
  const stands = [
    ...had.stands
      .filter(({ up, down }) => up <= now && down > now - MINDED)
      .filter(({ up }) => !news.stands.some((other) => other.up === up))
      .map((stand) => (stand.down > now ? { ...stand, down: now } : stand)),
    ...news.stands,
  ]
  return {
    beats: beats.sort((a, b) => a.at - b.at),
    stands: stands.sort((a, b) => a.up - b.up),
  }
}

/** One player's own memory of the evening. */
export class Memory {
  private had: Told = { beats: [], stands: [] }
  private told = 0

  take(news: Told, now: number): Told {
    this.had = remembered(this.had, news, this.told, now)
    this.told = now
    return this.had
  }
}
