import type { SocialEvent } from '@river/server/wire'
import { describe, expect, it } from 'vitest'
import {
  bubblesWithout,
  feedWithout,
  MUTED_KEY,
  MUTES_KEPT,
  readMutes,
  unheard,
  withMute,
  withoutMute,
  writeMutes,
} from './mutes'
import type { SeatBubble, SocialFeedEntry } from './social'

const quiet = new Set(['rude', 'bot:nyx'])
const at = { sentAtMs: 1 }

describe('what a mute hides', () => {
  it.each<SocialEvent>([
    { kind: 'chat', playerId: 'rude', text: 'hello', ...at },
    { kind: 'chat', playerId: 'bot:nyx', text: 'hello', ...at },
    { kind: 'emote', playerId: 'rude', emote: 'laugh', ...at },
    { kind: 'speaking', playerId: 'rude', speaking: true },
  ])('leaves out $kind from $playerId, and from nobody else', (event) => {
    expect(unheard(event, quiet)).toBe(true)
    expect(unheard({ ...event, playerId: 'kind' }, quiet)).toBe(false)
  })

  it.each<SocialEvent>([
    { kind: 'peeked', playerId: 'rude', holding: true, ...at },
    { kind: 'avatarVo', playerId: 'rude', trigger: 'allIn', ...at },
    { kind: 'avatarVo', playerId: 'rude', trigger: 'win', ...at },
    { kind: 'emoteInterrupted', playerId: 'rude' },
    { kind: 'speaking', playerId: 'rude', speaking: false },
    { kind: 'look', playerId: 'rude', look: {} as never },
  ])('never leaves out $kind, which is play or the end of something', (event) => {
    expect(unheard(event, quiet)).toBe(false)
  })

  it('takes down the lines already on show, and leaves what tells how the hand went', () => {
    const line = (id: string, playerId: string, kind: SocialFeedEntry['kind']) =>
      ({ id, playerId, kind, name: playerId, text: id, self: false, atMs: 0 }) as const
    const feed = [
      line('1', 'rude', 'chat'),
      line('2', 'rude', 'emote'),
      line('3', 'rude', 'vo'),
      line('4', 'kind', 'chat'),
    ]
    expect(feedWithout(feed, quiet).map(({ id }) => id)).toEqual(['3', '4'])
    expect(feedWithout(feed, new Set())).toBe(feed)
  })

  it('takes down their speech bubble', () => {
    const bubble = (playerId: string, seat: number): SeatBubble => ({
      id: seat,
      playerId,
      seat,
      text: 'so',
      kind: 'chat',
      until: 1,
    })
    const up = [bubble('rude', 1), bubble('kind', 2)]
    expect(bubblesWithout(up, quiet).map(({ playerId }) => playerId)).toEqual(['kind'])
  })
})

describe('the list of the muted', () => {
  it('is kept, and can be undone', () => {
    const held = new Map<string, string>()
    const storage = {
      getItem: (key: string) => held.get(key) ?? null,
      setItem: (key: string, value: string) => void held.set(key, value),
    }
    expect(readMutes(storage)).toEqual([])
    writeMutes(storage, withMute(withMute(withMute([], 'a'), 'b'), 'a'))
    expect(readMutes(storage)).toEqual(['b', 'a'])
    writeMutes(storage, withoutMute(readMutes(storage), 'b'))
    expect(readMutes(storage)).toEqual(['a'])
    held.set(MUTED_KEY, '{"not":"a list"}')
    expect(readMutes(storage)).toEqual([])
    held.set(MUTED_KEY, '["a",7,"",null]')
    expect(readMutes(storage)).toEqual(['a'])
  })

  it('lets go of the oldest when it is full', () => {
    let muted: readonly string[] = []
    for (let n = 0; n <= MUTES_KEPT; n += 1) muted = withMute(muted, `guest-${n}`)
    expect(muted).toHaveLength(MUTES_KEPT)
    expect(muted[0]).toBe('guest-1')
    expect(muted.at(-1)).toBe(`guest-${MUTES_KEPT}`)
  })

  it('does without storage where it is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readMutes(blocked)).toEqual([])
    expect(() => writeMutes(blocked, ['a'])).not.toThrow()
  })
})
