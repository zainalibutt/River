'use client'

import { DEFAULT_STAKE, SEATS_PER_SHAPE } from '@river/engine'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { CarriagePicture } from '@/components/carriage-picture'
import { RiverWordmark } from '@/components/river-wordmark'
import type { VenueId } from '@/lib/venue'

/**
 * Setting up a private table.
 *
 * Every row here reads back what the table will be rather than pretending to
 * set it. `enter` takes a venueId and the room's seat count and stake are
 * chosen by the server from its own defaults, so a stepper on those would
 * change a number the server ignores - worse than no stepper, because it is a
 * lie the player only discovers once they are sitting down.
 *
 * The venue used to be the exception, and it is not one at the moment. Only the
 * Rooftop is being finished: the Laundromat and the Executive Suite exist in the
 * pipeline but are not being reviewed or dressed, so stepping to them offers a
 * room nobody is working on. Deferred rather than deleted - the venues, their
 * lighting rigs and their stills are all still built, and this becomes a stepper
 * again the moment there is a second finished room to step to.
 */

const ONLY_VENUE: VenueId = 'rooftop'
/** What the room is called to a player; the id above is only the server's word for it. */
const ROOM_NAME = 'The Night Train'

const TURN_BUDGET_LABEL = 'Standard'

function newRoomId(): string {
  return `river-${crypto.randomUUID().slice(0, 8)}`
}

export function ClubPlay() {
  const router = useRouter()
  const [creating, setCreating] = useState(false)

  const create = useCallback(() => {
    setCreating(true)
    // The room is named here and comes into being when somebody enters it. No
    // round trip: the server creates a table on first entry, so a code cannot
    // be reserved and then abandoned by a player who changed their mind.
    router.push(`/table?room=${newRoomId()}&venue=${ONLY_VENUE}`)
  }, [router])

  return (
    <div className="club">
      <nav className="club-rail" aria-label="Private table">
        <RiverWordmark />
        <div className="club-nav">
          <button type="button" className="club-nav-item" onClick={() => router.push('/')}>
            <span className="club-nav-mark" aria-hidden="true" />
            <span className="club-nav-label">Back</span>
          </button>
        </div>
      </nav>
      <main className="club-stage">
        <CarriagePicture />
        <section className="club-folio club-scene" aria-label="Table settings">
          <header className="club-folio-head">
            <h2 className="club-folio-title">Private table</h2>
            <p className="club-folio-sub">Only people you send the link to can sit down.</p>
          </header>
          <dl className="club-private-details">
            <div>
              <dt>Venue</dt>
              <dd>{ROOM_NAME}</dd>
            </div>
            <div>
              <dt>Seats</dt>
              <dd>{SEATS_PER_SHAPE.full}</dd>
            </div>
            <div>
              <dt>Buy-in</dt>
              <dd>{DEFAULT_STAKE.defaultBuyIn.toLocaleString('en-GB')}</dd>
            </div>
            <div>
              <dt>Blinds</dt>
              <dd>
                {DEFAULT_STAKE.smallBlind.toLocaleString('en-GB')} /{' '}
                {DEFAULT_STAKE.bigBlind.toLocaleString('en-GB')}
              </dd>
            </div>
            <div>
              <dt>Turn timer</dt>
              <dd>{TURN_BUDGET_LABEL}</dd>
            </div>
          </dl>
          <button type="button" className="club-primary" onClick={create} disabled={creating}>
            {creating ? 'Opening…' : 'Create table'}
          </button>
        </section>
      </main>
    </div>
  )
}
