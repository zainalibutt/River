import { describe, expect, it } from 'vitest'
import { BUBBLE_MS, bubbleFor, type SeatBubble, withBubble } from './social'

const seatOf = (playerId: string) => (playerId === 'bot:mira' ? 3 : playerId === 'alice' ? 0 : null)

describe('lines said at the table', () => {
  it('puts a bot’s line up at its seat for a few seconds', () => {
    const bubble = bubbleFor(
      { kind: 'chat', playerId: 'bot:mira', text: '  Not again.  ', sentAtMs: 1 },
      seatOf,
      7,
      1_000,
    )
    expect(bubble).toEqual({
      id: 7,
      playerId: 'bot:mira',
      seat: 3,
      text: 'Not again.',
      kind: 'chat',
      until: 1_000 + BUBBLE_MS,
    })
  })

  it('names an emote rather than showing its code', () => {
    const bubble = bubbleFor(
      { kind: 'emote', playerId: 'alice', emote: 'tableKnock', sentAtMs: 1 },
      seatOf,
      1,
      0,
    )
    expect(bubble?.text).toBe('KNOCK')
  })

  it('puts nothing up for somebody without a seat', () => {
    expect(
      bubbleFor({ kind: 'chat', playerId: 'watcher', text: 'hi', sentAtMs: 1 }, seatOf, 1, 0),
    ).toBeNull()
  })

  it('keeps one bubble per seat, the newest', () => {
    const said = (id: number, playerId: string, seat: number, until: number) =>
      ({ id, playerId, seat, text: 'so', kind: 'chat', until }) satisfies SeatBubble
    const first = said(1, 'bot:mira', 3, 5_000)
    const other = said(2, 'alice', 0, 5_000)
    const second = said(3, 'bot:mira', 3, 6_000)
    expect(
      withBubble(withBubble([first], other, 100), second, 200).map((entry) => entry.id),
    ).toEqual([2, 3])
  })
})
