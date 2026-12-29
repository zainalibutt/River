'use client'

import type { SharedHand } from '@river/server'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { CarriagePicture } from '@/components/carriage-picture'
import { ReviewTold } from '@/components/hand-review'

import { HandReplay, HandTold } from '@/components/river-hand-history'
import { RiverWordmark } from '@/components/river-wordmark'
import { PlayingCard } from '@/components/table-pieces'
import { readSharedHand } from '@/lib/hand-review'
import { sharedRecord } from '@/lib/shared-hand'
import './shared-hand.css'

export function SharedHandPage({ id }: { id: string }) {
  const [hand, setHand] = useState<SharedHand | 'none' | 'failed' | null>(null)
  useEffect(() => {
    let cancelled = false
    void readSharedHand(id).then(
      (read) => {
        if (!cancelled) setHand(read ?? 'none')
      },
      () => {
        if (!cancelled) setHand('failed')
      },
    )
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <div className="club">
      <nav className="club-rail" aria-label="A shared hand">
        <RiverWordmark />
        <div className="club-nav">
          <Link href="/" className="club-nav-item privacy-nav-link">
            <span className="club-nav-mark" aria-hidden="true">
              &diams;
            </span>
            <span className="club-nav-label">Play River</span>
          </Link>
        </div>
      </nav>
      <div className="club-stage">
        <CarriagePicture />
        <article className="club-folio club-scene record-folio shared-folio" aria-live="polite">
          {hand === null ? (
            <p className="club-folio-note">Reading the hand.</p>
          ) : hand === 'none' ? (
            <>
              <h1 className="club-folio-title">There is no hand here</h1>
              <p className="club-folio-note">
                The link may be wrong, or whoever made it may have taken it down.
              </p>
            </>
          ) : hand === 'failed' ? (
            <p className="club-folio-note">
              River could not read this hand just now. Try again in a moment.
            </p>
          ) : (
            <Told hand={hand} />
          )}
        </article>
      </div>
    </div>
  )
}

function Told({ hand }: { hand: SharedHand }) {
  const { record, people, from, cards } = useMemo(() => sharedRecord(hand), [hand])
  const { smallBlind, bigBlind } = hand.stake
  return (
    <>
      <header className="club-folio-head">
        <h1 className="club-folio-title">{from}&rsquo;s hand</h1>
        <p className="club-folio-sub">
          {new Date(hand.playedAtMs).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          , blinds {smallBlind.toLocaleString('en-GB')}/{bigBlind.toLocaleString('en-GB')}
        </p>
      </header>
      {cards === null ? null : (
        <div className="shared-cards">
          <span>{from} held</span>
          {cards.map((card) => (
            <PlayingCard key={`${card.rank}${card.suit}`} card={card} />
          ))}
        </div>
      )}
      {/* Told as somebody looking on: nobody in it is "you". */}
      <HandTold record={record} people={people} selfId="" bigBlind={null} />
      <HandReplay record={record} people={people} label="shared" bigBlind={null} />
      {hand.review === null ? null : (
        <>
          <h2 className="record-heading">What the solver would have done as {from}</h2>
          <ReviewTold review={hand.review} bigBlind={null} who={from} />
        </>
      )}
      <Link href="/" className="club-primary shared-play">
        Play River
      </Link>
    </>
  )
}
