import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { BotTag } from '@/components/bot-tag'
import { ChatFace } from '@/components/room-table/chat-face'
import { enamelOf } from '@/components/room-table/enamel'
import { StripIcon } from '@/components/room-table/icons'
import { Company, type Person } from '@/components/room-table/person-card'
import { initials } from '@/components/table-2d/table-2d'
import { CHAT_MAX_LENGTH, normaliseChat, type SocialFeedEntry } from '@/lib/social'

/** What gets said at a card table, for somebody with one hand on their chips. */
export const QUICK_LINES = [
  'Nice hand',
  'Well played',
  'Unlucky',
  'Good fold',
  'Thank you',
] as const

export interface Said {
  id: string
  /** Null for something done rather than said, which stands on a line of its own. */
  lines: readonly SocialFeedEntry[]
  doing: boolean
}

/** Lines one after another from the same person belong together, under one name. */
export function gathered(feed: readonly SocialFeedEntry[]): readonly Said[] {
  const groups: { id: string; lines: SocialFeedEntry[]; doing: boolean }[] = []
  for (const entry of feed) {
    const doing = entry.kind !== 'chat'
    const last = groups.at(-1)
    if (!doing && last !== undefined && !last.doing && last.lines[0]?.playerId === entry.playerId)
      last.lines.push(entry)
    else groups.push({ id: entry.id, lines: [entry], doing })
  }
  return groups
}

/**
 * What has been said at the table. It keeps to the newest line unless somebody has scrolled back
 * to read, takes a line of its own or one of the usual ones, and gives the keyboard back to the
 * game on Escape. Anybody's name or face in it opens their card.
 */
export function ChatPanel({
  feed,
  people,
  quiet,
  card,
  onPerson,
  speaking,
  censor,
  connected,
  draft,
  onDraft,
  stopped,
  onSay,
  onClose,
}: {
  feed: readonly SocialFeedEntry[]
  /** Everybody whose card can be opened: whoever else is at the table. */
  people: readonly Person[]
  quiet: ReadonlySet<string>
  /** Somebody's card, which stands in for the talk while it is open. */
  card: ReactNode
  onPerson: (person: Person) => void
  speaking: ReadonlySet<string>
  /** Puts a line through the reader's own language setting. */
  censor: (text: string) => string
  connected: boolean
  draft: string
  onDraft: (text: string) => void
  /** Why the last line was not passed on, if it was not. */
  stopped: string | null
  onSay: (text: string) => void
  onClose: () => void
}) {
  const said = useMemo(() => gathered(feed), [feed])
  const list = useRef<HTMLOListElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const [back, setBack] = useState(false)
  const newest = feed.at(-1)?.id
  const away = card !== null
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new line is what moves it, or coming back to it
  useEffect(() => {
    if (!back) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [newest, back, away])
  const say = (line: string) => {
    const text = normaliseChat(line)
    if (text === null || !connected) return
    setBack(false)
    onSay(text)
  }
  return (
    <aside
      className="social-panel"
      aria-label="Table chat"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onClose()
      }}
    >
      <header className="chat-head">
        <h2>Table talk</h2>
        <button type="button" className="chat-close" aria-label="Close chat" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 7l10 10M17 7 7 17" />
          </svg>
        </button>
      </header>
      {card}
      {/* Put out of sight and not taken away, so that what is half written is still there after. */}
      <div className="chat-talk" data-chat-talk tabIndex={-1} hidden={away}>
        <Company people={people} quiet={quiet} onPerson={onPerson} />
        <ol
          ref={list}
          className="social-feed"
          aria-live="polite"
          aria-relevant="additions"
          onScroll={({ currentTarget: at }) =>
            setBack(at.scrollHeight - at.scrollTop - at.clientHeight > 48)
          }
        >
          {said.length === 0 ? <li className="chat-quiet">Nobody has said a word yet.</li> : null}
          {said.map(({ id, lines, doing }) => {
            const first = lines[0]
            if (first === undefined) return null
            const name = first.self ? (
              'You'
            ) : (
              <button type="button" className="person-name" onClick={() => onPerson(first)}>
                {first.name}
              </button>
            )
            if (doing)
              return (
                <li key={id} className="chat-doing">
                  {first.self ? <b>{first.name}</b> : name} {first.text.toLowerCase()}
                </li>
              )
            const face = `chat-face enamel-${enamelOf(first.playerId)}`
            return (
              <li key={id} className={`chat-turn${first.self ? ' self' : ''}`}>
                {first.self ? (
                  <span className={face} aria-hidden="true">
                    {initials(first.name)}
                  </span>
                ) : (
                  // For the pointer only. The name beside it is the same button, said once.
                  <button
                    type="button"
                    className={face}
                    tabIndex={-1}
                    aria-hidden="true"
                    onClick={() => onPerson(first)}
                  >
                    <ChatFace playerId={first.playerId} name={first.name} />
                  </button>
                )}
                <div className="chat-said">
                  <span className="social-name">
                    {name}
                    <BotTag playerId={first.playerId} />
                    {speaking.has(first.playerId) ? (
                      <em className="speaking-mark">
                        <span className="visually-hidden">speaking</span>
                        <span aria-hidden="true">&bull;</span>
                      </em>
                    ) : null}
                  </span>
                  {lines.map((line) => (
                    <p key={line.id} className="social-text">
                      {censor(line.text)}
                    </p>
                  ))}
                </div>
              </li>
            )
          })}
        </ol>
        {back ? (
          <button type="button" className="chat-latest" onClick={() => setBack(false)}>
            Latest
          </button>
        ) : null}
        <p className="chat-stopped" role="status">
          {stopped}
        </p>
        <fieldset className="chat-quick" aria-label="Quick lines">
          {QUICK_LINES.map((line) => (
            <button key={line} type="button" disabled={!connected} onClick={() => say(line)}>
              {line}
            </button>
          ))}
        </fieldset>
        <form
          className="chat-entry"
          onSubmit={(event) => {
            event.preventDefault()
            say(draft)
            onDraft('')
          }}
        >
          <label className="visually-hidden" htmlFor="chat-input">
            Message the table
          </label>
          <input
            ref={box}
            id="chat-input"
            value={draft}
            maxLength={CHAT_MAX_LENGTH}
            autoComplete="off"
            placeholder="Say something"
            onChange={(event) => onDraft(event.target.value)}
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!connected || draft.trim().length === 0}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12 20 4.6 15.4 20l-3.6-6.2ZM11.8 13.8 20 4.6" />
            </svg>
          </button>
        </form>
      </div>
    </aside>
  )
}

/** The way to it: the chat mark, with how many lines have gone unread. */
export function ChatToggle({
  open,
  unread,
  onToggle,
}: {
  open: boolean
  unread: number
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className={`social-toggle${open ? ' open' : ''}`}
      aria-expanded={open}
      onClick={onToggle}
      aria-label={unread > 0 ? `Chat, ${unread} unread` : 'Chat'}
      title="Chat"
    >
      <StripIcon name="chat" />
      {unread > 0 && !open ? (
        <i className="unread-count" aria-hidden="true">
          {unread > 9 ? '9+' : unread}
        </i>
      ) : null}
    </button>
  )
}
