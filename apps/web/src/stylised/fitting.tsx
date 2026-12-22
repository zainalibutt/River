'use client'

import { Canvas } from '@react-three/fiber'
import { type CSSProperties, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { Clock } from './character'
import styles from './fitting.module.css'
import { FittingRoom, FOUND, type Focus } from './fitting-room'
import { PRINTED } from './light'
import {
  ACCENTS,
  anybody,
  BEARDS,
  BUILDS,
  CUTS,
  EARRINGS,
  HAIRS,
  JACKETS,
  LAPELLED,
  OUTFITS,
  OWN,
  PINS,
  SKINS,
  SPECTACLES,
  type Wardrobe,
  wardrobe,
  wear,
} from './wardrobe'

const NAMES: Record<string, string> = {
  avery: 'Avery',
  quinn: 'Quinn',
  side: 'Side parting',
  slick: 'Swept back',
  crop: 'Close crop',
  curls: 'Curls',
  bob: 'Bob',
  waves: 'Waves',
  bun: 'Knot',
  afro: 'Afro',
  turban: 'Turban',
  scarf: 'Headscarf',
  dinner: 'Dinner jacket',
  silk: 'Open silk',
  roll: 'Roll-neck',
  waistcoat: 'Waistcoat',
  mandarin: 'Mandarin collar',
  gown: 'Evening gown',
  round: 'Round',
  square: 'Square',
  monocle: 'Monocle',
  moustache: 'Moustache',
  goatee: 'Goatee',
  full: 'Full beard',
  flower: 'Flower',
  drops: 'Drops',
}
const TONES = ['Fair', 'Light', 'Tan', 'Olive', 'Brown', 'Dark']
const HAIR_NAMES = ['Black', 'Dark brown', 'Chestnut', 'Blond', 'Auburn', 'Silver']

type Kind = 'build' | 'cut' | 'outfit' | 'eyes' | 'beard' | 'pin' | 'ears'
type Colour = 'jacket' | 'accent' | 'hair' | 'skin'

const RAILS = [
  { id: 'clothes', name: 'Clothes', focus: 'whole' },
  { id: 'hair', name: 'Hair', focus: 'face' },
  { id: 'face', name: 'Face', focus: 'face' },
  { id: 'details', name: 'Details', focus: 'chest' },
] as const satisfies readonly { id: string; name: string; focus: Focus }[]
type Rail = (typeof RAILS)[number]['id']

/**
 * The dressing compartment, over the whole of the stage. What is tried on shows at once and is worn at
 * the table only when it is kept; the game does not wait, so a turn coming round ends the visit.
 */
export function Fitting({ called, onDone }: { called: boolean; onDone: () => void }) {
  const [worn, setWorn] = useState(wardrobe)
  const [rail, setRail] = useState<Rail>('clothes')
  const turn = useRef(FOUND)
  const clock = useRef<Clock>({ now: 0 })
  const first = useRef<HTMLButtonElement>(null)
  const keep = useCallback(() => {
    wear(worn)
    onDone()
  }, [worn, onDone])
  useEffect(() => {
    if (called) keep()
  }, [called, keep])
  useEffect(() => {
    first.current?.focus()
    const key = (event: KeyboardEvent) => {
      // The table's own keys are not to be pressed from in here.
      event.stopPropagation()
      if (event.key === 'Escape') onDone()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onDone])

  const list = (legend: string, kind: Kind, choices: readonly string[], none?: string) => (
    <fieldset>
      <legend>{legend}</legend>
      <div className={styles.names}>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={worn[kind] === choice}
            onClick={() =>
              setWorn(
                kind === 'build'
                  ? { ...OWN[choice as Wardrobe['build']], skin: worn.skin, hair: worn.hair }
                  : ({ ...worn, [kind]: choice } as Wardrobe),
              )
            }
          >
            {choice === 'none' ? none : (NAMES[choice] ?? choice)}
          </button>
        ))}
      </div>
    </fieldset>
  )
  const swatches = (
    legend: string,
    part: Colour,
    choices: readonly { name: string; colour: string }[],
    cloth = false,
  ) => (
    <fieldset>
      <legend>
        {legend}
        <span>{choices[worn[part]]?.name}</span>
      </legend>
      <div className={styles.swatches}>
        {choices.map(({ name, colour }, i) => (
          <button
            key={name}
            type="button"
            className={cloth ? styles.cloth : styles.tone}
            style={{ '--tone': colour } as CSSProperties}
            aria-label={name}
            title={name}
            aria-pressed={worn[part] === i}
            onClick={() => setWorn({ ...worn, [part]: i })}
          />
        ))}
      </div>
    </fieldset>
  )

  const dragged = useRef<{ id: number; x: number } | null>(null)
  const focus = RAILS.find(({ id }) => id === rail)?.focus ?? 'whole'
  return (
    <section
      className={styles.fitting}
      data-takeover=""
      role="dialog"
      aria-modal="true"
      aria-label="The dressing compartment"
    >
      <div
        className={styles.glass}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          dragged.current = { id: event.pointerId, x: event.clientX }
        }}
        onPointerMove={(event) => {
          const from = dragged.current
          if (from === null || from.id !== event.pointerId) return
          turn.current += (event.clientX - from.x) * 0.009
          from.x = event.clientX
        }}
        onPointerUp={() => {
          dragged.current = null
        }}
        onPointerCancel={() => {
          dragged.current = null
        }}
      >
        <Canvas
          resize={{ offsetSize: true }}
          shadows
          dpr={[1, 1.5]}
          gl={{ antialias: true, powerPreference: 'high-performance', ...PRINTED }}
        >
          <Suspense fallback={null}>
            <FittingRoom worn={worn} focus={focus} turn={turn} clock={clock} />
          </Suspense>
        </Canvas>
      </div>
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.panel}>
        <header>
          <p>Carriage two</p>
          <h2>The dressing compartment</h2>
        </header>
        <div className={styles.who}>
          {BUILDS.map((build, i) => (
            <button
              key={build}
              ref={i === 0 ? first : undefined}
              type="button"
              aria-pressed={worn.build === build}
              onClick={() =>
                setWorn({ ...OWN[build], skin: worn.skin, hair: worn.hair, jacket: worn.jacket })
              }
            >
              {NAMES[build]}
            </button>
          ))}
        </div>
        <div className={styles.rails} role="tablist" aria-label="What to change">
          {RAILS.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={rail === id}
              onClick={() => setRail(id)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className={styles.choices} role="tabpanel">
          {rail === 'clothes' ? (
            <>
              {list('Cut', 'outfit', OUTFITS)}
              {swatches(
                'Cloth',
                'jacket',
                JACKETS.map(({ name, jacket }) => ({ name, colour: jacket })),
                true,
              )}
            </>
          ) : null}
          {rail === 'hair' ? (
            <>
              {list('Style', 'cut', CUTS, 'None')}
              {swatches(
                'Hair',
                'hair',
                HAIRS.map((colour, i) => ({ name: HAIR_NAMES[i] ?? colour, colour })),
              )}
              {worn.cut === 'turban' || worn.cut === 'scarf'
                ? swatches('Silk', 'accent', ACCENTS, true)
                : null}
            </>
          ) : null}
          {rail === 'face' ? (
            <>
              {swatches(
                'Skin',
                'skin',
                SKINS.map((colour, i) => ({ name: TONES[i] ?? colour, colour })),
              )}
              {list('Spectacles', 'eyes', SPECTACLES, 'None')}
              {list('Beard', 'beard', BEARDS, 'Clean-shaven')}
            </>
          ) : null}
          {rail === 'details' ? (
            <>
              {LAPELLED.includes(worn.outfit) ? list('Lapel', 'pin', PINS, 'Nothing') : null}
              {worn.cut === 'scarf' ? null : list('Earrings', 'ears', EARRINGS, 'None')}
              {swatches('Silk', 'accent', ACCENTS, true)}
              <p className={styles.note}>
                The silk is the flower, the pocket square, the piping and whatever is wound round
                the head.
              </p>
            </>
          ) : null}
        </div>
        <footer>
          <button type="button" className={styles.keep} onClick={keep}>
            Wear this
          </button>
          <button type="button" onClick={() => setWorn(anybody())}>
            Dress me
          </button>
          <button type="button" onClick={onDone}>
            Leave as I was
          </button>
        </footer>
      </div>
      <p className={styles.hint}>Drag to turn round</p>
    </section>
  )
}
