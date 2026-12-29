import { describe, expect, it } from 'vitest'
import { gathered } from '@/components/room-table/chat-panel'
import { enamelOf } from '@/components/room-table/enamel'
import type { SocialFeedEntry } from '@/lib/social'

const line = (id: string, playerId: string, kind: SocialFeedEntry['kind'] = 'chat') =>
  ({ id, playerId, kind, name: playerId, text: id, self: false, atMs: 0 }) satisfies SocialFeedEntry

describe('what has been said', () => {
  it('puts lines from the same person under one name', () => {
    const said = gathered([line('1', 'a'), line('2', 'a'), line('3', 'b'), line('4', 'a')])
    expect(said.map(({ lines }) => lines.map(({ id }) => id))).toEqual([['1', '2'], ['3'], ['4']])
  })

  it('gives anything done a line of its own, and starts again after it', () => {
    const said = gathered([line('1', 'a'), line('2', 'a', 'emote'), line('3', 'a')])
    expect(said.map(({ doing }) => doing)).toEqual([false, true, false])
  })

  it('keeps a person to one colour', () => {
    expect(enamelOf('bot:nyx')).toBe(enamelOf('bot:nyx'))
    for (const id of ['', 'a', 'bot:midas', '\u{1F0A1}']) expect(enamelOf(id)).toBeLessThan(6)
  })
})
