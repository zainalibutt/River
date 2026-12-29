import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChatPanel } from '@/components/room-table/chat-panel'
import { PersonCard } from '@/components/room-table/person-card'
import type { SocialFeedEntry } from '@/lib/social'

const nothing = () => {}

function card(state: { muted?: boolean; blocked?: boolean; canBlock?: boolean }) {
  return createElement(PersonCard, {
    person: { playerId: 'ava', name: 'Ava' },
    muted: false,
    blocked: false,
    canBlock: false,
    back: 'Back to the talk',
    onBack: nothing,
    onMute: nothing,
    onBlock: async () => true,
    onReport: async () => ({ kind: 'recorded' }) as const,
    ...state,
  })
}
const drawn = (state: Parameters<typeof card>[0]) => renderToStaticMarkup(card(state))

function panel(open: boolean) {
  const said = (id: string, playerId: string, self: boolean): SocialFeedEntry => ({
    id,
    playerId,
    self,
    kind: 'chat',
    name: playerId,
    text: `${playerId} speaks`,
    atMs: 0,
  })
  return renderToStaticMarkup(
    createElement(ChatPanel, {
      feed: [said('1', 'ava', false), said('2', 'me', true)],
      people: [
        { playerId: 'ava', name: 'ava' },
        { playerId: 'rude', name: 'rude' },
      ],
      quiet: new Set(['rude']),
      card: open ? card({}) : null,
      onPerson: nothing,
      speaking: new Set<string>(),
      censor: (text: string) => text,
      stopped: null,
      connected: true,
      draft: '',
      onDraft: nothing,
      onSay: nothing,
      onClose: nothing,
    }),
  )
}

describe('somebody’s card', () => {
  it('offers a mute and a report to everybody, and a block to an account', () => {
    expect(drawn({})).toMatch(/>Mute<.*>Report</)
    expect(drawn({})).not.toContain('>Block<')
    expect(drawn({ canBlock: true })).toContain('>Block<')
  })

  it('undoes each where it was done', () => {
    expect(drawn({ muted: true })).toContain('>Unmute<')
    expect(drawn({ blocked: true, canBlock: true })).toContain('>Unblock<')
  })

  it('opens from a name in the talk that is not your own', () => {
    const names = panel(false).match(/class="person-name">[^<]*/g)
    expect(names).toEqual(['class="person-name">ava'])
  })

  it('can still be reached for somebody muted, who has no line left to press', () => {
    expect(panel(false)).toContain('aria-label="rude, muted"')
  })

  it('stands in for the talk while it is open', () => {
    expect(panel(false)).not.toContain('hidden=""')
    expect(panel(true)).toMatch(/class="person-card".*data-chat-talk="true"[^>]*hidden=""/)
  })
})
