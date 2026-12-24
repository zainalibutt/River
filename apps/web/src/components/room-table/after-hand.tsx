import type { ShownCards } from '@river/server'
import { useEffect, useState } from 'react'
import { PlayingCard } from '@/components/table-pieces'
import type { HandStory, ShowOffer } from '@/lib/hand-story'

/** How long there is to choose. After that a hand goes in unseen, as it would have. */
const CHOOSES = 6000

const ASKS = {
  won: 'They folded. Show it?',
  lost: 'Your hand went in unseen. Show it?',
  folded: 'Show what you folded?',
} as const

/**
 * The end of a hand nobody had to see: either card, both, or neither. Whoever does nothing mucks.
 */
export function ShowOrMuck({
  offer,
  onShow,
}: {
  offer: ShowOffer | null
  onShow: (which: ShownCards) => void
}) {
  const [done, setDone] = useState<number | null>(null)
  const [shown, setShown] = useState<readonly boolean[]>([false, false])
  const hand = offer?.handNumber ?? null
  useEffect(() => {
    if (hand === null) return
    setShown([false, false])
    const timer = window.setTimeout(() => setDone(hand), CHOOSES)
    return () => window.clearTimeout(timer)
  }, [hand])
  if (offer === null || done === hand) return null
  const show = (which: ShownCards) => {
    onShow(which)
    const now = [shown[0] || which !== 'second', shown[1] || which !== 'first']
    setShown(now)
    if (now.every(Boolean)) window.setTimeout(() => setDone(hand), 1200)
  }
  const all = shown.every(Boolean)
  return (
    <section
      className={`show-or-muck ${offer.how}`}
      aria-label="Show or muck"
      style={{ '--chooses': `${CHOOSES}ms` } as React.CSSProperties}
    >
      <p role="status">{all ? 'The table has seen them.' : ASKS[offer.how]}</p>
      <div className="show-row">
        {offer.cards.map((card, index) => (
          <button
            key={`${card.rank}${card.suit}`}
            type="button"
            className={`show-card${shown[index] === true ? ' shown' : ''}`}
            aria-label={`Show only the ${card.rank} of ${{ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[card.suit]}`}
            disabled={shown[index] === true}
            onClick={() => show(index === 0 ? 'first' : 'second')}
          >
            <PlayingCard card={card} />
          </button>
        ))}
        <span className="show-words" hidden={all}>
          <button type="button" className="show-both" onClick={() => show('both')}>
            Show both
          </button>
          <button type="button" className="show-muck" onClick={() => setDone(hand)}>
            Muck
          </button>
        </span>
      </div>
      <i className="show-clock" aria-hidden="true" />
    </section>
  )
}

/** One line on how a hand was lost, and the way to the whole of it. */
export function HowItWent({
  story,
  stays,
  onOpen,
  onDone,
}: {
  story: HandStory | null
  /** Left up until it is dismissed: there is nothing else to do after losing everything. */
  stays: boolean
  onOpen: () => void
  onDone: () => void
}) {
  useEffect(() => {
    if (story === null || stays) return
    const timer = window.setTimeout(onDone, 9000)
    return () => window.clearTimeout(timer)
  }, [story, stays, onDone])
  if (story === null) return null
  return (
    <section className="how-it-went" aria-label="How you lost that hand">
      <p>
        <strong>{story.headline}</strong>
        {story.detail === null ? null : <span>{story.detail}</span>}
      </p>
      <button type="button" onClick={onOpen}>
        See the hand
      </button>
    </section>
  )
}
