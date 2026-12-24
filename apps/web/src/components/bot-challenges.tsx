import type { BotTablePreset } from '@river/engine'
import { Emblem } from '@/components/menu-emblems'
import { MIDAS_BUSY_MESSAGE } from '@/lib/bot-capabilities'

/**
 * The two players of the house, heads-up. Midas is the champion
 * and stands first wherever the server has him; Nyx always plays. Her preset is still called 'champion'
 * on the wire, from when she was.
 */
export function BotChallenges({
  midasAvailable,
  midasSeatsFree,
  onSelect,
}: {
  midasAvailable: boolean
  midasSeatsFree: number
  onSelect: (preset: BotTablePreset) => void
}) {
  return (
    <div className="club-home-house">
      {midasAvailable ? (
        <button
          type="button"
          className="club-home-court"
          aria-label="Champion, Midas 1v1"
          disabled={midasSeatsFree === 0}
          title={midasSeatsFree === 0 ? MIDAS_BUSY_MESSAGE : undefined}
          onClick={() => onSelect('midas')}
        >
          <Emblem name="crown" />
          <span className="club-home-court-name">Midas</span>
          <span className="club-home-court-detail">
            {midasSeatsFree === 0 ? MIDAS_BUSY_MESSAGE : 'Champion · 1v1'}
          </span>
        </button>
      ) : null}
      <button
        type="button"
        className="club-home-court"
        aria-label="Nyx 1v1"
        onClick={() => onSelect('champion')}
      >
        <Emblem name="moon" />
        <span className="club-home-court-name">Nyx</span>
        <span className="club-home-court-detail">1v1</span>
      </button>
    </div>
  )
}
