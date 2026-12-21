'use client'

import { useState, useSyncExternalStore } from 'react'
import styles from './dressing.module.css'
import {
  BUILDS,
  HAIRS,
  JACKETS,
  onWear,
  PLAIN,
  SKINS,
  type Wardrobe,
  wardrobe,
  wear,
} from './wardrobe'

const TONES = ['Fair', 'Light', 'Tan', 'Olive', 'Brown', 'Dark']
const HAIR_NAMES = ['Black', 'Dark brown', 'Chestnut', 'Blond', 'Auburn', 'Silver']

/** What the viewer's own player wears, chosen at the table, and the way back from looking round it. */
export function Dressing({ turned, onHome }: { turned: boolean; onHome: () => void }) {
  const [open, setOpen] = useState(false)
  const worn = useSyncExternalStore(onWear, wardrobe, () => PLAIN)
  const row = (
    legend: string,
    part: Exclude<keyof Wardrobe, 'build'>,
    choices: readonly { name: string; colour: string }[],
  ) => (
    <fieldset>
      <legend>{legend}</legend>
      <div className={styles.row}>
        {choices.map(({ name, colour }, i) => (
          <button
            key={name}
            type="button"
            className={styles.swatch}
            style={{ background: colour }}
            aria-label={name}
            title={name}
            aria-pressed={worn[part] === i}
            onClick={() => wear({ ...worn, [part]: i })}
          />
        ))}
      </div>
    </fieldset>
  )
  return (
    <div className={styles.dressing}>
      <div className={styles.row}>
        {turned ? (
          <button type="button" className={styles.home} onClick={onHome}>
            Back to my seat
          </button>
        ) : null}
        <button
          type="button"
          className={styles.open}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Done' : 'Your look'}
        </button>
      </div>
      {open ? (
        <section className={styles.panel} aria-label="Your look">
          <fieldset>
            <legend>Player</legend>
            <div className={styles.row}>
              {BUILDS.map((build) => (
                <button
                  key={build}
                  type="button"
                  className={styles.build}
                  aria-pressed={worn.build === build}
                  onClick={() => wear({ ...worn, build })}
                >
                  {build === 'avery' ? 'Avery' : 'Quinn'}
                </button>
              ))}
            </div>
          </fieldset>
          {row(
            'Jacket',
            'jacket',
            JACKETS.map(({ name, jacket }) => ({ name, colour: jacket })),
          )}
          {row(
            'Hair',
            'hair',
            HAIRS.map((colour, i) => ({ name: HAIR_NAMES[i] ?? colour, colour })),
          )}
          {row(
            'Skin',
            'skin',
            SKINS.map((colour, i) => ({ name: TONES[i] ?? colour, colour })),
          )}
          <p className={styles.note}>
            Drag the room to look round it and scroll to move closer. Double-click to sit back.
          </p>
        </section>
      ) : null}
    </div>
  )
}
