import type { ShownCards } from '@river/server'
import { useEffect, useRef, useState } from 'react'
import { PlayingCard } from '@/components/table-pieces'
import type { HandStory, ShowOffer } from '@/lib/hand-story'

/** How long there is to choose. After that a hand goes in unseen, as it would have. */
const CHOOSES = 6000

const ASKS = {
  won: 'They folded. Show it?',
  lost: 'Your hand went in unseen. Show it?',
  folded: 'Show what you folded?',
} as const
const SUITS = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' } as const

/** Whether the hand on offer is still the last one played: with the next one dealt, it is too late to ask. */
export const stillOffered = (
  offer: ShowOffer | null,
  view: { phase: string; handNumber: number },
): boolean => offer !== null && view.phase === 'between' && view.handNumber === offer.handNumber

/**
 * The end of a hand nobody had to see: one card, the other, both or neither, on four keys. Whoever does
 * nothing mucks.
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
  const up = offer !== null && done !== hand
  const choose = (which: ShownCards | null) => {
    if (which === null) return setDone(hand)
    onShow(which)
    const now = [shown[0] || which !== 'second', shown[1] || which !== 'first']
    setShown(now)
    if (now.every(Boolean)) window.setTimeout(() => setDone(hand), 900)
  }
  const all = shown.every(Boolean)
  const choices = [
    { which: 'first' as const, off: shown[0] === true },
    { which: 'second' as const, off: shown[1] === true },
    { which: 'both' as const, off: all },
    { which: null, off: all },
  ]
  const latest = useRef(choices)
  const act = useRef(choose)
  useEffect(() => {
    latest.current = choices
    act.current = choose
  })
  useEffect(() => {
    if (!up) return
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]'))
        return
      const choice = latest.current[Number(event.key) - 1]
      if (choice === undefined || choice.off) return
      event.preventDefault()
      event.stopPropagation()
      act.current(choice.which)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [up])
  if (!up) return null
  return (
    <section
      className="show-or-muck"
      aria-label="Show or muck"
      style={{ '--chooses': `${CHOOSES}ms` } as React.CSSProperties}
    >
      <p className="visually-hidden" role="status">
        {all ? 'The table has seen them.' : ASKS[offer.how]}
      </p>
      {choices.map(({ which, off }, index) => {
        const card = index < 2 ? offer.cards[index] : undefined
        return (
          <button
            key={which ?? 'none'}
            type="button"
            className={`show-choice${off && which !== null ? ' shown' : ''}`}
            aria-label={
              card === undefined ? undefined : `Show only the ${card.rank} of ${SUITS[card.suit]}`
            }
            aria-keyshortcuts={`${index + 1}`}
            disabled={off}
            onClick={() => choose(which)}
          >
            <kbd>{index + 1}</kbd>
            {card === undefined ? (
              which === 'both' ? (
                'Show both'
              ) : (
                'Show none'
              )
            ) : (
              <>
                Show <PlayingCard card={card} />
              </>
            )}
          </button>
        )
      })}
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
