import type { Card } from '@river/engine'
import { useEffect, useState } from 'react'
import { PlayingCard } from '@/components/table-pieces'

/** How long it is offered, and how long the cards are left there once they have been asked for. */
const STAYS = 5000

/**
 * The rabbit: after a hand that ended before the river, the cards that would have come.
 * A button while nobody has asked, then the cards themselves; neither of them for long.
 */
export function RabbitHunt({
  rabbit,
  onHunt,
}: {
  rabbit: { handNumber: number; cards: Card[] | null } | null
  onHunt: () => void
}) {
  const which = rabbit === null ? null : `${rabbit.handNumber}/${rabbit.cards === null}`
  const [gone, setGone] = useState<string | null>(null)
  useEffect(() => {
    if (which === null) return
    const timer = window.setTimeout(() => setGone(which), STAYS)
    return () => window.clearTimeout(timer)
  }, [which])
  if (rabbit === null || which === gone) return null
  if (rabbit.cards === null)
    return (
      <div className="rabbit-hunt">
        <button type="button" onClick={onHunt}>
          <span className="cased">RABBIT HUNT</span>
        </button>
        <span>See what would have come</span>
      </div>
    )
  return (
    <section className="rabbit-hunt shown" aria-label="The cards that would have come">
      <span>Would have come</span>
      <div className="rabbit-cards">
        {rabbit.cards.map((card) => (
          <PlayingCard key={`${card.rank}${card.suit}`} card={card} />
        ))}
      </div>
    </section>
  )
}
