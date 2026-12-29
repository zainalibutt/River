'use client'

import type { Card, HandRecord } from '@river/engine'
import { buildReplay, frameAt, streetBoundaries } from '@river/engine'
import { useMemo, useState } from 'react'
import { BotTag } from '@/components/bot-tag'
import { HandCalls } from '@/components/hand-review'
import './hand-told.css'
import { TableModal } from '@/components/table-modal'
import { CardBack, PlayingCard } from '@/components/table-pieces'
import type { HandToken } from '@/lib/hand-review'
import { counted, type HandPerson, type StoryRow, storyOf } from '@/lib/hand-story'
import {
  handsPlayed,
  netChips,
  outcomeLabel,
  replayStepLabel,
  type SessionHand,
  sessionRows,
  showdownPercent,
  streetLabel,
} from '@/lib/history'
import { formatAmount } from '@/lib/presentation'

interface RiverHandHistoryProps {
  /** Newest first, each numbered by the session so two tables' hand ones stay apart. */
  hands: readonly SessionHand[]
  selfId: string
  /** Amounts in the table's big blinds when the player has asked for that, or chips when null. */
  bigBlind: number | null
  /** What stretch of play the hands are from, where it is not this sitting. */
  kicker?: string
  /** This player's access token, for asking about a hand. Without it a hand is only looked at. */
  token?: HandToken
  onClose: () => void
}

const SUIT_SYMBOLS: Record<Card['suit'], string> = { s: '♠', h: '♥', d: '♦', c: '♣' }

export function RiverHandHistory({
  hands,
  selfId,
  bigBlind,
  kicker = 'This session',
  token,
  onClose,
}: RiverHandHistoryProps) {
  // The hand that just happened is what the panel is opened for.
  const [openHand, setOpenHand] = useState<number | null>(hands[0]?.sessionNumber ?? null)
  const rows = useMemo(() => sessionRows(hands, selfId), [hands, selfId])
  const played = handsPlayed(rows)
  const net = netChips(rows)
  const showdowns = showdownPercent(rows)

  return (
    <TableModal className="history-modal" labelledBy="history-title" onClose={onClose}>
      <button className="modal-close" type="button" onClick={onClose}>
        CLOSE
      </button>
      <p className="eyebrow">{kicker.toUpperCase()}</p>
      <h2 id="history-title">Hand history</h2>

      <dl className="history-summary">
        <div>
          <dt className="history-stat-key">HANDS PLAYED</dt>
          <dd className="history-stat-value">{played}</dd>
        </div>
        <div>
          <dt className="history-stat-key">NET</dt>
          <dd className={`history-stat-value ${net > 0 ? 'up' : net < 0 ? 'down' : ''}`}>
            {net > 0 ? '+' : ''}
            {formatAmount(net, false, bigBlind)}
          </dd>
        </div>
        <div>
          <dt className="history-stat-key">WENT TO SHOWDOWN</dt>
          <dd className="history-stat-value">{showdowns === null ? '--' : `${showdowns}%`}</dd>
        </div>
      </dl>

      {rows.length === 0 ? (
        <p className="history-empty">
          No hands yet. Every hand this table plays is recorded here, with the seed that dealt it.
        </p>
      ) : (
        <ol className="history-list">
          {rows.map((row) => {
            const open = openHand === row.sessionNumber
            return (
              <li key={row.sessionNumber} className={`history-row outcome-${row.outcome}`}>
                <button
                  type="button"
                  className="history-head"
                  aria-expanded={open}
                  onClick={() => setOpenHand(open ? null : row.sessionNumber)}
                >
                  <span className="history-number">{row.label}</span>
                  <span className="history-street">{streetLabel(row.street)}</span>
                  <span className="history-pot">{formatAmount(row.potChips, false, bigBlind)}</span>
                  <span className="history-outcome">{outcomeLabel(row, bigBlind)}</span>
                  <span className="history-toggle" aria-hidden="true">
                    {open ? '−' : '+'}
                  </span>
                </button>
                {open ? (
                  <>
                    <HandTold
                      record={row.record}
                      people={row.people}
                      selfId={selfId}
                      bigBlind={bigBlind}
                    />
                    {token === undefined || row.handId === undefined ? null : (
                      <HandCalls handId={row.handId} token={token} bigBlind={bigBlind} />
                    )}
                    <HandReplay
                      record={row.record}
                      people={row.people}
                      label={row.label}
                      bigBlind={bigBlind}
                    />
                  </>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
    </TableModal>
  )
}

const FOLDED = { preflop: 'before the flop', flop: 'on the flop', turn: 'on the turn', river: 'on the river' } as const // biome-ignore format: four words

/** What happened, before how: who had what, which cards counted, and where it turned. */
export function HandTold({
  record,
  people,
  selfId,
  bigBlind,
}: {
  record: HandRecord
  people: readonly HandPerson[]
  selfId: string
  bigBlind: number | null
}) {
  const story = useMemo(() => storyOf(record, people, selfId), [record, people, selfId])
  if (people.length === 0) return null
  const winner = story.rows.find((row) => row.won)
  const stayed = story.rows.filter((row) => row.folded === null)
  const gone = story.rows.filter((row) => row.folded !== null && row.name !== 'You')
  const self = story.rows.find((row) => row.self && row.folded !== null)
  return (
    <section className="hand-told">
      <h3>{story.headline}</h3>
      {story.detail === null ? null : <p>{story.detail}</p>}
      {story.board.length === 0 ? null : (
        <div className="told-board">
          {story.board.map((card) => (
            <span
              key={`${card.rank}${card.suit}`}
              className={
                winner && winner.counts.length > 0 && !counted(winner.counts, card) ? 'spare' : ''
              }
            >
              <PlayingCard card={card} />
            </span>
          ))}
        </div>
      )}
      <ul>
        {[...stayed, ...(self === undefined ? [] : [self])].map((row) => (
          <ToldRow key={row.seat} row={row} bigBlind={bigBlind} />
        ))}
      </ul>
      {gone.length === 0 ? null : (
        <p className="told-gone">Folded: {gone.map((row) => row.name).join(', ')}</p>
      )}
    </section>
  )
}

function ToldRow({ row, bigBlind }: { row: StoryRow; bigBlind: number | null }) {
  const said =
    row.folded !== null
      ? `Folded ${FOLDED[row.folded]}`
      : (row.made ?? (row.cards === null ? 'Did not show' : ''))
  return (
    <li className={row.won ? 'won' : row.self ? 'self' : ''}>
      <span className="told-cards">
        {[0, 1].map((index) => {
          const card = row.cards?.[index] ?? null
          return card === null ? (
            <CardBack key={index} />
          ) : (
            <span
              key={index}
              className={row.counts.length > 0 && !counted(row.counts, card) ? 'spare' : ''}
            >
              <PlayingCard card={card} />
            </span>
          )
        })}
      </span>
      <span className="told-who">
        <strong>
          {row.name}
          <BotTag playerId={row.playerId} />
        </strong>
        <span>{said}</span>
      </span>
      <em>
        {row.delta > 0 ? '+' : ''}
        {formatAmount(row.delta, false, bigBlind)}
      </em>
    </li>
  )
}

/**
 * A scrubber over one hand.
 *
 * The slider is the whole control on purpose. A play button implies a hand
 * has a duration, and a replay does not - it has steps, and a player looking
 * for the moment a pot got big wants to land on that step directly.
 */
export function HandReplay({
  record,
  people,
  label,
  bigBlind,
}: {
  record: HandRecord
  people: readonly HandPerson[]
  label: string
  bigBlind: number | null
}) {
  const frames = useMemo(() => buildReplay(record), [record])
  const [index, setIndex] = useState(frames.length - 1)
  const frame = frameAt(frames, index)
  const boundaries = useMemo(() => streetBoundaries(frames), [frames])

  if (frame === null) return null

  return (
    <div className="history-replay">
      <div className="replay-board">
        {frame.boardAfter.length === 0 ? (
          <span className="replay-noboard">No board yet</span>
        ) : (
          frame.boardAfter.map((card) => (
            <span
              className={`replay-card suit-${card.suit}`}
              key={`${card.rank}${card.suit}`}
              role="img"
              aria-label={`${card.rank} ${card.suit}`}
            >
              {card.rank}
              {SUIT_SYMBOLS[card.suit]}
            </span>
          ))
        )}
      </div>

      <p className="replay-label">
        <span>
          {replayStepLabel(record, frame, bigBlind).replace(
            /Seat (\d+)/,
            (seat, n) => people.find((one) => one.seat === Number(n))?.name ?? seat,
          )}
        </span>
        <em className="replay-total">{formatAmount(frame.potAfter, false, bigBlind)}</em>
      </p>

      <label className="replay-scrub">
        <span className="visually-hidden">
          Step through hand {label}, {frames.length} steps
        </span>
        <input
          type="range"
          min={0}
          max={frames.length - 1}
          step={1}
          value={index}
          onChange={(event) => setIndex(Number(event.target.value))}
        />
      </label>

      <ol className="replay-ticks" aria-label="Jump to a street">
        {boundaries.map((boundary) => {
          const at = frameAt(frames, boundary)
          return at === null ? null : (
            <li key={boundary}>
              <button type="button" onClick={() => setIndex(boundary)}>
                {streetLabel(at.street)}
              </button>
            </li>
          )
        })}
        <li>
          <button type="button" onClick={() => setIndex(frames.length - 1)}>
            Result
          </button>
        </li>
      </ol>

      {/* A shared hand has no seed on it: the seed would give away the cards nobody showed. */}
      {record.commit === '' ? null : (
        <dl className="replay-proof">
          <dt className="replay-proof-key">COMMIT</dt>
          <dd className="replay-proof-value">
            <code>{record.commit}</code>
          </dd>
          <dt className="replay-proof-key">SERVER SEED</dt>
          <dd className="replay-proof-value">
            <code>{record.revealedSeed ?? 'not revealed'}</code>
          </dd>
        </dl>
      )}
    </div>
  )
}
