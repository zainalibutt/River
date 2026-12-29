'use client'

import type { HandReview } from '@river/server'
import { useState } from 'react'
import {
  actionWords,
  askReview,
  comparison,
  HandCallError,
  type HandToken,
  makeLink,
  percent,
  STREET_IN,
  sharedHandPath,
  takeLinkDown,
  tookWords,
} from '@/lib/hand-review'
import { formatAmount } from '@/lib/presentation'
import './hand-review.css'

/** The solver's side of a hand, decision by decision. `who` is named where the hand is not yours. */
export function ReviewTold({
  review,
  bigBlind,
  who,
}: {
  review: HandReview
  bigBlind: number | null
  who?: string
}) {
  const amount = (chips: number) => formatAmount(chips, false, bigBlind)
  if (review.decisions.length === 0) {
    return <p className="review-note">There was nothing to decide in this hand.</p>
  }
  return (
    <section className="review-told" aria-label="What River’s solver would have done">
      <ol>
        {review.decisions.map((decision) => (
          <li key={decision.index}>
            <h4>
              {STREET_IN[decision.street]}
              <span>
                Pot {amount(decision.pot)}
                {decision.toCall > 0 ? `, ${amount(decision.toCall)} to call` : ''}
              </span>
            </h4>
            <p>
              <strong>{tookWords(decision, amount, who)}.</strong> {comparison(decision, who)}
            </p>
            {decision.choices === null ? null : (
              <ul>
                {decision.choices.map(({ action, share }) => (
                  <li key={action.kind === 'raiseTo' ? action.to : action.kind}>
                    <span>{actionWords(action, decision, amount)}</span>
                    <i aria-hidden="true">
                      <b style={{ width: `${Math.max(1, share * 100)}%` }} />
                    </i>
                    <em>{percent(share)}</em>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <p className="review-note">
        The percentages are how often River&rsquo;s solver takes each option. It plays against
        nobody in particular and only looks at a few bet sizes, so doing something else is not
        always a mistake.
      </p>
    </section>
  )
}

/** Under a hand of your own: ask the solver about it, or make a link to it. */
export function HandCalls({
  handId,
  token,
  bigBlind,
}: {
  handId: string
  token: HandToken
  bigBlind: number | null
}) {
  const [review, setReview] = useState<HandReview | null>(null)
  const [busy, setBusy] = useState<'review' | 'link' | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)

  const run = async (what: 'review' | 'link', work: () => Promise<string | null>) => {
    setBusy(what)
    setSaid(null)
    try {
      setSaid(await work())
    } catch (error) {
      setSaid(error instanceof HandCallError ? error.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(new URL(sharedHandPath(id), window.location.href).href)
      return 'Link copied.'
    } catch {
      return 'Here is the link. Your browser would not copy it.'
    }
  }

  return (
    <div className="hand-calls">
      <div className="hand-calls-row">
        {review === null ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void run('review', async () => {
                setReview(await askReview(handId, token))
                return null
              })
            }
          >
            {busy === 'review' ? 'Working it out…' : 'What would the solver do?'}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy !== null}
          onClick={() =>
            void run('link', async () => {
              const id = await makeLink(handId, token)
              setLink(id)
              return copy(id)
            })
          }
        >
          {link === null ? 'Share this hand' : 'Copy the link'}
        </button>
        {link === null ? null : (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void run('link', async () => {
                await takeLinkDown(link, token)
                setLink(null)
                return 'The link is gone. Nobody can open it now.'
              })
            }
          >
            Take the link down
          </button>
        )}
      </div>
      <p className="review-note" role="status">
        {said ?? (busy === 'review' ? 'This can take up to a minute.' : null)}
      </p>
      {link === null ? null : (
        <p className="review-note">
          <a href={sharedHandPath(link)} target="_blank" rel="noopener">
            Open the shared hand
          </a>
          . Anybody with the link sees your two cards, everybody&rsquo;s names and any cards that
          were shown.
        </p>
      )}
      {review === null ? null : <ReviewTold review={review} bigBlind={bigBlind} />}
    </div>
  )
}
