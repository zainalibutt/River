import type { BotTablePreset } from '@river/engine'
import { MenuIcon } from '@/components/menu-icons'
import { MIDAS_BUSY_MESSAGE } from '@/lib/bot-capabilities'

/**
 * The two players of the house, heads-up. Midas is the champion and stands first wherever the
 * server has him; Nyx always plays. Her preset is still called 'champion' on the wire, from when she was.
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
    <>
      {midasAvailable ? (
        <button
          type="button"
          className="club-home-nell"
          aria-label="Champion, Midas 1v1"
          disabled={midasSeatsFree === 0}
          title={midasSeatsFree === 0 ? MIDAS_BUSY_MESSAGE : undefined}
          onClick={() => onSelect('midas')}
        >
          <span className="club-home-row-title">Midas</span>
          <span className="club-home-row-detail">
            {midasSeatsFree === 0 ? MIDAS_BUSY_MESSAGE : 'Champion · 1v1'}
          </span>
          <MenuIcon name="onward" />
        </button>
      ) : null}
      <button
        type="button"
        className="club-home-nell"
        aria-label="Nyx 1v1"
        onClick={() => onSelect('champion')}
      >
        <span className="club-home-row-title">Nyx</span>
        <span className="club-home-row-detail">1v1</span>
        <MenuIcon name="onward" />
      </button>
    </>
  )
}
