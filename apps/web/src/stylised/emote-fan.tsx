'use client'

import { useFrame } from '@react-three/fiber'
import type { BoutiqueItem } from '@river/engine'
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import type { RiverSocket } from '@/lib/socket'
import { pieces } from './boutique-link'
import { useBoutique } from './boutique-tag'
import { carriage } from './carriage-sound'
import type { Clock } from './character'
import { actOf, type Doing, isTableEmote, SHOTS, TABLE_EMOTES, type TableEmote } from './emotes'
import { type Arrival, type Entrance, entrance, entranceHush } from './entrance'
import { placeOf } from './live'
import { mayPerform, type Span, shutsAfter } from './manners-gate'
import { type Act, HERO, SEATS } from './stage'
import { onWear, PLAIN, type Wardrobe, wardrobe } from './wardrobe'

const names: Record<TableEmote, string> = {
  wave: 'Wave',
  fingerGuns: 'Finger Guns',
  shrug: 'Such Is Life',
  hatTip: 'Hat Tip',
  applause: 'Polite Applause',
  brush: 'A Little Dust',
  cuffs: 'Straighten cuffs',
  bow: 'Bow',
  wink: 'Wink',
  coin: 'Walk a coin',
}

const marks: Record<TableEmote, string> = {
  wave: 'M6 11 4 6a1 1 0 0 1 2-1l3 5-2-7a1 1 0 0 1 2-.5l2 7-1-7a1 1 0 0 1 2 0l1 7V4a1 1 0 0 1 2 0l1 9 2-3q2-2 3 0l-4 8q-4 6-10 1L3 12q0-2 3-1ZM18 3q3 1 4 4M2 18l2 3',
  fingerGuns: 'M3 12 6 9V4q2-1 3 1l1 4h10a2 2 0 0 1 0 4h-7l1 3-2 4H7l-4-2ZM16 4l2-2m1 4 3-1',
  shrug: 'M1 10h4l3 5 2-1m13-4h-4l-3 5-2-1M8 20v-3m8 3v-3M9 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  hatTip: 'M2 17Q12 14 22 9M5 15 4 8q3-3 10-4l4 7M5 12l11-4M4 19q9 3 16-6',
  applause:
    'M2 16 8 10l-1-4q1-2 3 1l2 3 6-6q2-1 2 1l-5 7 5-4q2 0 1 2l-7 9-6 2ZM13 2v3M4 5 2 3M3 10H1',
  brush: 'M2 20q0-8 8-9l4 2q6 0 8 7M5 7q6 1 10-3M10 9l6-2M20 2v4m-2-2h4',
  cuffs: 'M3 6l11-2 3 14-11 2ZM15 5l4-1 3 12-5 1M18 10l1 2',
  bow: 'M2 18q2-12 10-9l5 3-5 5-7-1m10-9a3 3 0 1 0 6 0 3 3 0 1 0-6 0M4 19h16',
  wink: 'M3 9q3-3 6 0m6 0h5M6 15q6 7 13-1M15 5l4-1',
  coin: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 7l3 5-3 5-3-5Z',
}
const glass = 'M5 3h14M5 21h14M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4'
const sign = (path: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={path} />
  </svg>
)

export function offered(
  owned: readonly string[],
  favourites: readonly TableEmote[],
  development: boolean,
) {
  const sold = Object.entries(pieces).filter(([, piece]) => piece.part === 'emote')
  return [...new Set([...favourites, ...TABLE_EMOTES])].filter((name) => {
    const item = sold.find(([, piece]) => piece.value === name)
    return isTableEmote(name) && (development || !item || owned.includes(item[0]))
  })
}

interface Request {
  name: TableEmote
  at: number
}

export function waitingFor(request: Request, now: number, sent: readonly number[], open: boolean) {
  if (now - request.at >= 8) return 'drop'
  if (!open || sent.some((t) => now - t < 4) || sent.filter((t) => now - t < 20).length >= 3)
    return 'wait'
  return 'send'
}

interface Live {
  clock: RefObject<Clock>
  acts: readonly Act[]
}
type Playing = ReadonlyMap<number, readonly Doing[]>
const Nothing = new Map<number, readonly Doing[]>()
const Line = createContext<{
  live: RefObject<Live | null>
  playing: Playing
  self: string
  actor: number | null
} | null>(null)
export const AtTable = createContext<{ playing: Playing; moment: Entrance | null }>({
  playing: Nothing,
  moment: null,
})

const round = {
  borderRadius: '50%',
  boxShadow:
    'inset 0 0 0 1px var(--rc-brass-lo), inset 0 0 0 4px var(--rc-midnight), 0 3px 9px #0009',
  color: 'var(--rc-brass-hi)',
  background: 'var(--rc-panel)',
}
const empty: readonly TableEmote[] = []
interface FanProps {
  children: ReactNode
  socket: RiverSocket | null
  room: string
  seatIds: readonly string[]
  heroSeat: number | null
  actorId?: string | null
  turn?: boolean
  favourites?: readonly TableEmote[]
}

export function EmoteFan({
  children,
  socket,
  room,
  seatIds,
  heroSeat,
  actorId,
  turn,
  favourites = empty,
}: FanProps) {
  const stock = useBoutique()?.owned
  const owned = useMemo(() => stock?.map((row) => row.itemId) ?? empty, [stock])
  const live = useRef<Live | null>(null)
  const self = heroSeat === null ? '' : (seatIds[heroSeat] ?? '')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [playing, setPlaying] = useState<Playing>(Nothing)
  const [others, setOthers] = useState(true)
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [pending, setPending] = useState<Request | null>(null)
  const sent = useRef<number[]>([])
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const group = useId()
  const cards = useMemo(
    () => offered(owned, favourites, process.env.NODE_ENV === 'development'),
    [owned, favourites],
  )
  const offset = page && cards.length > 6 ? 6 : 0
  const shown = cards.slice(offset, offset + 6)
  const [label, setLabel] = useState('')
  const actorSeat = actorId ? seatIds.indexOf(actorId) : -1
  const actor = actorSeat < 0 ? (turn ? HERO : null) : placeOf(actorSeat, heroSeat, seatIds.length)
  const line = useMemo(() => ({ live, playing, self, actor }), [playing, self, actor])
  // Beside the player's own name and chips, which come and go with the seat.
  useEffect(() => {
    setAnchor(self ? document.querySelector<HTMLElement>('.cluster-you') : null)
  })
  useEffect(() => {
    try {
      setOthers(localStorage.getItem('river-show-emotes') !== 'no')
    } catch {}
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new connection, table or player starts afresh
  useEffect(() => {
    setPlaying(Nothing)
    setPending(null)
    setOpen(false)
    sent.current = []
  }, [room, self, socket])
  useLayoutEffect(() => {
    if (actor === null || !live.current) return
    const at = live.current.clock.current.now
    setPlaying((before) => {
      const active = before.get(actor)
      if (!active?.some((one) => one.until === undefined)) return before
      return new Map(before).set(
        actor,
        active.map((one) => ({ ...one, until: one.until ?? at })),
      )
    })
  }, [actor])
  useEffect(
    () =>
      socket?.subscribe((message) => {
        if (message.kind !== 'social' || message.roomId !== room || !live.current) return
        const { event } = message
        if (event.kind !== 'emote' && event.kind !== 'emoteInterrupted') return
        const seat = seatIds.indexOf(event.playerId)
        if (seat < 0 || (!others && event.playerId !== self)) return
        const place = placeOf(seat, heroSeat, seatIds.length)
        if (place === null) return
        const { acts, clock } = live.current
        const at = clock.current.now
        const name = event.kind === 'emote' ? event.emote : null
        const side = (SEATS[place]?.x ?? 0) * 0.45
        if (name && (!isTableEmote(name) || !mayPerform(acts, place, at) || place === actor)) return
        setPlaying((before) => {
          const current = (before.get(place) ?? [])
            .filter(
              (one) => at - one.at < actOf(one.name).length && at < (one.until ?? Infinity) + 0.3,
            )
            .map((one) => ({ ...one, until: Math.min(at, one.until ?? Infinity) }))
          const next: Doing[] = [...current]
          if (name && isTableEmote(name)) next.push({ name, at, seated: true })
          return new Map(before).set(place, next)
        })
        if (name === 'wave') carriage.wave(side, 0.6)
        if (name === 'fingerGuns')
          SHOTS.forEach((shot, i) => {
            window.setTimeout(() => carriage.fingerGuns(side, i === 2 ? 0.8 : 0.6), shot * 1000)
          })
      }),
    [socket, room, seatIds, heroSeat, self, others, actor],
  )
  useEffect(() => {
    if (!pending) return
    const timer = window.setInterval(() => {
      const table = live.current
      const now = performance.now() / 1000
      const ready =
        !!table &&
        actor !== HERO &&
        !!socket &&
        mayPerform(table.acts, HERO, table.clock.current.now)
      const step = waitingFor(pending, now, sent.current, ready)
      if (step === 'wait') return
      window.clearInterval(timer)
      setPending(null)
      if (step === 'drop' || !socket || !cards.includes(pending.name)) return
      try {
        socket.social({ kind: 'emote', emote: pending.name })
        sent.current = [...sent.current.slice(-2), now]
        setOpen(false)
        button.current?.focus()
      } catch {
        /* The table closed between the request and the reply. */
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [pending, actor, socket, cards])
  useEffect(() => {
    if (!anchor) return
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable ||
            e.target.closest('input,textarea,select,[role="textbox"]')))
      )
        return
      if (e.key.toLowerCase() === 'e' || (open && e.key === 'Escape')) {
        e.preventDefault()
        setOpen(!open)
        if (open) button.current?.focus()
      }
    }
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !panel.current?.contains(e.target)) setOpen(false)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', outside)
    }
  }, [open, anchor])
  const first = shown[0]
  useEffect(() => {
    if (open && first)
      panel.current?.querySelector<HTMLButtonElement>(`[data-card=${first}]`)?.focus()
  }, [open, first])
  return (
    <Line.Provider value={line}>
      {children}
      {anchor &&
        createPortal(
          <div
            ref={panel}
            style={{
              position: 'absolute',
              left: 'calc(100% + 14px)',
              bottom: 6,
              pointerEvents: 'auto',
              zIndex: 5,
            }}
          >
            <button
              type="button"
              className="rc-icon"
              style={round}
              ref={button}
              aria-label={pending ? `Emotes, waiting for ${names[pending.name]}` : 'Emotes'}
              aria-keyshortcuts="E"
              aria-expanded={open}
              aria-controls={open ? group : undefined}
              title="Emotes (E)"
              onClick={() => setOpen(!open)}
            >
              {sign(pending ? glass : marks.wave)}
            </button>
            {open && (
              <fieldset
                id={group}
                aria-label="Table emotes"
                style={{
                  position: 'absolute',
                  bottom: 53,
                  left: -40,
                  width: 314,
                  color: 'var(--rc-ivory)',
                  background: 'var(--rc-panel)',
                  border: '1px solid var(--rc-edge)',
                  borderRadius: 12,
                  boxShadow: '0 12px 32px #0009',
                  padding: '10px 6px 0',
                  fontFamily: 'var(--rc-text)',
                }}
              >
                <div style={{ display: 'flex', gap: 7, justifyContent: 'center', height: 66 }}>
                  {shown.map((name, i) => {
                    const waiting = pending?.name === name
                    const angle = i - (shown.length - 1) / 2
                    return (
                      <button
                        key={name}
                        data-card={name}
                        type="button"
                        className="rc-icon"
                        aria-label={names[name] + (waiting ? ', waiting' : '')}
                        title={names[name]}
                        style={{
                          ...round,
                          position: 'relative',
                          top: angle * angle * 3,
                          rotate: `${angle * 6}deg`,
                          background: label === name ? 'var(--rc-bottle-hi)' : round.background,
                        }}
                        onFocus={() => setLabel(name)}
                        onPointerEnter={() => setLabel(name)}
                        onKeyDown={(e) => {
                          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
                          e.preventDefault()
                          e.stopPropagation()
                          const index =
                            e.key === 'Home'
                              ? 0
                              : e.key === 'End'
                                ? shown.length - 1
                                : (i + (e.key === 'ArrowLeft' ? -1 : 1) + shown.length) %
                                  shown.length
                          panel.current
                            ?.querySelectorAll<HTMLButtonElement>('[data-card]')
                            [index]?.focus()
                        }}
                        onClick={() => setPending({ name, at: performance.now() / 1000 })}
                      >
                        {sign(marks[name])}
                        {waiting && (
                          <span
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              right: -5,
                              top: -5,
                              background: 'var(--rc-oxblood)',
                              borderRadius: '50%',
                              display: 'grid',
                            }}
                          >
                            {sign(glass)}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 44,
                    gap: 8,
                  }}
                >
                  <output style={{ fontFamily: 'var(--rc-title)', fontSize: 18 }}>
                    {pending
                      ? `${names[pending.name]} waiting`
                      : isTableEmote(label)
                        ? names[label]
                        : 'Emotes'}
                  </output>
                  {cards.length > 6 && (
                    <button
                      type="button"
                      className="rc-icon"
                      style={{ width: 60 }}
                      onClick={() => setPage(offset ? 0 : 1)}
                    >
                      {offset ? 'Back' : 'More'}
                    </button>
                  )}
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 7,
                    minHeight: 44,
                    fontSize: 15,
                    borderTop: '1px solid var(--rc-line)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={others}
                    style={{ accentColor: 'var(--rc-brass)' }}
                    onChange={(e) => {
                      const on = e.target.checked
                      setOthers(on)
                      if (!on)
                        setPlaying(
                          (before) => new Map([...before].filter(([place]) => place === HERO)),
                        )
                      try {
                        localStorage.setItem('river-show-emotes', on ? 'yes' : 'no')
                      } catch {}
                    }}
                  />
                  Show other players' emotes
                </label>
              </fieldset>
            )}
          </div>,
          anchor,
        )}
    </Line.Provider>
  )
}

function wornNow(
  worn: Wardrobe,
  rail: readonly BoutiqueItem[],
  at: number,
  seen: ReadonlySet<string>,
): Arrival | null {
  for (const item of [...rail].sort((a, b) => b.tier - a.tier)) {
    const piece = pieces[item.id]
    if (!piece || piece.part === 'emote' || piece.part === 'keepsake' || seen.has(item.id)) continue
    if (worn[piece.part] === piece.value)
      return {
        id: item.id,
        tier: item.tier,
        wornAt: at,
        height: piece.part === 'neck' ? 1.05 : piece.part === 'outfit' ? 0.96 : 0.86,
      }
  }
  for (const part of ['hat', 'outfit', 'eyes', 'pin', 'gloves'] as const) {
    const value = worn[part]
    const id = part + '-' + value
    if (value === 'none' || value === PLAIN[part] || seen.has(id)) continue
    if (Object.values(pieces).some((piece) => piece.part === part && piece.value === value))
      continue
    return {
      id,
      tier: 1,
      wornAt: at,
      height: part === 'hat' ? 1.33 : part === 'eyes' ? 1.22 : 0.96,
    }
  }
  return null
}

export function TableManners({
  children,
  clock,
  acts,
  places,
}: {
  children: ReactNode
  clock: RefObject<Clock>
  acts: readonly Act[]
  places: readonly number[]
}) {
  const line = useContext(Line)
  const live = line?.live
  const worn = useSyncExternalStore(onWear, wardrobe, () => PLAIN)
  const shop = useBoutique()
  const catalogue = useRef(shop?.rail)
  catalogue.current = shop?.rail
  const stock = shop?.owned
  const [turns, setTurns] = useState<readonly Span[]>([])
  const actor = line?.actor
  const dealAt = acts.findLast((act) => act.kind === 'deal')?.at ?? -Infinity
  useLayoutEffect(() => {
    const at = clock.current.now
    setTurns((was) => {
      const spans = was
        .filter(([, end]) => end > dealAt)
        .map(([start, end]): Span => [start, Math.min(at, end)])
      if (actor !== undefined && actor !== null) spans.push([at, Infinity])
      return spans
    })
  }, [actor, clock, dealAt])
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const self = line?.self
  const night = `river-entrance-${self}-${new Date(Date.now() - 6 * 3600000).toISOString().slice(0, 10)}`
  const seen = useMemo(() => {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(night) ?? '[]'))
    } catch {
      return new Set<string>()
    }
  }, [night])
  useEffect(() => {
    if (!live) return
    live.current = { clock, acts }
    return () => {
      live.current = null
    }
  }, [live, clock, acts])
  useEffect(() => {
    if (!self) return
    const next = wornNow(worn, stock ? (catalogue.current ?? []) : [], clock.current.now, seen)
    setArrival((prior) => (prior?.id === next?.id ? prior : next))
  }, [worn, clock, self, seen, stock])
  const [begun, setBegun] = useState<{ item: Arrival; deal: Act } | null>(null)
  const moment = useMemo(() => {
    if (
      !arrival ||
      !self ||
      (seen.has(arrival.id) && (begun?.item !== arrival || !acts.includes(begun.deal)))
    )
      return null
    return entrance(acts, places, arrival, new Set(), turns)
  }, [arrival, acts, places, seen, begun, self, turns])
  useFrame(() => {
    clock.current.hush = entranceHush(moment, clock.current.now)
    if (!moment || clock.current.now < moment.at || seen.has(moment.id)) return
    const deal = acts.findLast((a) => a.kind === 'deal' && a.at <= moment.at)
    if (arrival && deal) setBegun({ item: arrival, deal })
    seen.add(moment.id)
    try {
      localStorage.setItem(night, JSON.stringify([...seen]))
    } catch {}
  })
  const value = useMemo(() => {
    const playing = new Map<number, readonly Doing[]>()
    for (const [seat, doing] of line?.playing ?? Nothing)
      playing.set(
        seat,
        doing.map((one) => ({
          ...one,
          until: Math.min(one.until ?? Infinity, shutsAfter(acts, seat, one.at)),
        })),
      )
    return { playing, moment }
  }, [acts, line, moment])
  return <AtTable.Provider value={value}>{children}</AtTable.Provider>
}
