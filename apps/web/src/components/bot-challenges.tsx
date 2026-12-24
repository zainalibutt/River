import type { BotTablePreset } from '@river/engine'
import { MIDAS_BUSY_MESSAGE } from '@/lib/bot-capabilities'

/** One of them out of the dark: as they are found, and with their lamp up. */
function Portrait({ who }: { who: 'midas' | 'nyx' }) {
  return (
    <span className="club-house-portrait" aria-hidden="true">
      {(['rest', 'lit'] as const).map((light) => (
        <picture key={light} className={light}>
          <source type="image/avif" srcSet={`/menu/house-${who}-${light}.avif`} />
          <img src={`/menu/house-${who}-${light}.webp`} alt="" decoding="async" />
        </picture>
      ))}
    </span>
  )
}

/**
 * The two players of the house, heads-up: one picture of them facing each other, and a half of it
 * each to press. Midas is the champion and stands first wherever the server has him; Nyx always
 * plays. Her preset is still called 'champion' on the wire, from when she was.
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
    <div className="club-house">
      {midasAvailable ? (
        <button
          type="button"
          className="club-house-half midas"
          aria-label="Champion, Midas 1v1"
          disabled={midasSeatsFree === 0}
          title={midasSeatsFree === 0 ? MIDAS_BUSY_MESSAGE : undefined}
          onClick={() => onSelect('midas')}
        >
          <Portrait who="midas" />
          <span className="club-house-name">Midas</span>
          <span className="club-house-detail">
            {midasSeatsFree === 0 ? MIDAS_BUSY_MESSAGE : 'Champion · 1v1'}
          </span>
        </button>
      ) : null}
      <button
        type="button"
        className="club-house-half nyx"
        aria-label="Nyx 1v1"
        onClick={() => onSelect('champion')}
      >
        <Portrait who="nyx" />
        <span className="club-house-name">Nyx</span>
        <span className="club-house-detail">1v1</span>
      </button>
    </div>
  )
}
