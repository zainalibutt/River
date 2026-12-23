'use client'

import { Canvas } from '@react-three/fiber'
import {
  type CSSProperties,
  type KeyboardEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { Clock } from './character'
import { ACTS, type ActName, begin, type Doing, EMOTES, type EmoteName, FLIPS, minds, type Notice } from './emotes' // biome-ignore format: one line
import styles from './fitting.module.css'
import { tile } from './fitting-cloth'
import { type Colour, Dial, Fan, Hand, type Kept, Pile, Rail, Tags, Tray } from './fitting-controls' // biome-ignore format: one line
import { strike } from './fitting-pictures'
import { FittingRoom, FOUND, type Focus } from './fitting-room'
import { EMOTE_SIGNS, WRAP_SIGNS } from './fitting-signs'
import { hear, wake } from './fitting-sound'
import { PRINTED } from './light'
import {
  ACCENTS,
  anybody,
  BEARDS,
  BUILDS,
  CUTS,
  EARS,
  GLASSES,
  GLOVES,
  HAIRS,
  HATS,
  JACKETS,
  LAPELLED,
  LAPELS,
  OUTFITS,
  OWN,
  POCKETS,
  PRINTS,
  SKINS,
  type Wardrobe,
  WEAVES,
  WOUND,
  WRAPS,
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
  none: 'None',
  dinner: 'Dinner jacket',
  silk: 'Open silk',
  roll: 'Roll-neck',
  waistcoat: 'Waistcoat',
  mandarin: 'Mandarin collar',
  gown: 'Evening gown',
  round: 'Round',
  square: 'Square',
  monocle: 'Monocle',
  halfmoon: 'Half moons',
  tinted: 'Dark',
  moustache: 'Moustache',
  goatee: 'Goatee',
  full: 'Full beard',
  flower: 'Flower',
  star: 'Star',
  feather: 'Feather',
  pearl: 'Pearl',
  points: 'Points',
  puff: 'Puff',
  drops: 'Drops',
  studs: 'Studs',
  hoops: 'Hoops',
  pearls: 'Pearls',
  strands: 'Strands',
  homburg: 'Homburg',
  topper: 'Top hat',
  bowler: 'Bowler',
  pillbox: 'Pillbox',
  white: 'White kid',
  black: 'Black kid',
  plain: 'Plain',
  pinstripe: 'Pinstripe',
  windowpane: 'Windowpane',
  houndstooth: 'Houndstooth',
  velvet: 'Velvet',
  brocade: 'Brocade',
  close: 'Close',
  cowl: 'Cowl',
  tail: 'Long end',
  edged: 'Gilt',
  spots: 'Spots',
  leaves: 'Leaves',
}
const named = (ids: readonly string[], says: Record<string, string> = {}) =>
  ids.map((id) => ({ id, name: says[id] ?? NAMES[id] ?? id }))
/** What a tray holds is everything but nothing. */
const things = (ids: readonly string[], says?: Record<string, string>) =>
  named(
    ids.filter((id) => id !== 'none'),
    says,
  )

const paired = (colours: readonly string[], names: readonly string[]): Colour[] =>
  colours.map((colour, i) => ({ colour, name: names[i] ?? colour }))
// Each kept in the order it was made in, and laid out in the order it is looked for in.
const SKIN = paired(SKINS, ['Fair', 'Light', 'Tan', 'Olive', 'Brown', 'Dark', 'Porcelain', 'Peach', 'Chestnut', 'Deep']) // biome-ignore format: one row
const SKIN_ROUND = [6, 0, 7, 1, 2, 3, 8, 4, 5, 9]
const HAIR = paired(HAIRS, ['Black', 'Dark brown', 'Chestnut', 'Blond', 'Auburn', 'Silver', 'Honey', 'Copper', 'Ash', 'White']) // biome-ignore format: one row
const HAIR_ROUND = [0, 1, 2, 4, 7, 3, 6, 9, 5, 8]
const CLOTH = JACKETS.map(({ name, jacket }) => ({ name, colour: jacket }))
const CLOTH_ROW = [0, 1, 9, 3, 8, 11, 5, 7, 10, 6, 2, 4]
const SILK_ROW = [5, 3, 8, 2, 1, 7, 11, 4, 10, 9, 6, 0]

const DRAWERS = [
  { id: 'clothes', name: 'Clothes', focus: 'whole' },
  { id: 'hair', name: 'Hair', focus: 'face' },
  { id: 'face', name: 'Face', focus: 'face' },
  { id: 'details', name: 'Details', focus: 'chest' },
  { id: 'manners', name: 'Manners', focus: 'whole' },
] as const satisfies readonly { id: string; name: string; focus: Focus }[]
type Drawer = (typeof DRAWERS)[number]['id']

const CARDS: Record<EmoteName, { name: string; mark: string; focus: Focus }> = {
  cuffs: { name: 'Straighten the cuffs', mark: 'I', focus: 'chest' },
  bow: { name: 'A small bow', mark: 'II', focus: 'whole' },
  wink: { name: 'A wink', mark: 'III', focus: 'face' },
  coin: { name: 'Walk a coin', mark: 'IV', focus: 'chest' },
  turn: { name: 'A slow turn', mark: 'V', focus: 'whole' },
}

/** What they do about something new, by which part of the look it was. */
const FELT: Partial<Record<keyof Wardrobe, Notice>> = {
  build: 'hello',
  outfit: 'jacket',
  jacket: 'jacket',
  weave: 'jacket',
  cut: 'hair',
  hair: 'hair',
  skin: 'skin',
  hat: 'hat',
  eyes: 'glasses',
  beard: 'chin',
  pin: 'pin',
  pocket: 'pin',
  ears: 'ear',
  gloves: 'gloves',
  wrap: 'scarf',
  print: 'scarf',
}
function noticed(part: keyof Wardrobe, next: Wardrobe): Notice | null {
  if (next.cut === 'scarf' && (part === 'cut' || part === 'accent' || part === 'pin'))
    return 'scarf'
  // Something taken off is not looked at.
  if (next[part] === 'none') return part === 'beard' ? 'chin' : null
  if (part !== 'accent') return FELT[part] ?? null
  if (next.hat !== 'none' && next.cut !== 'turban') return 'hat'
  return next.pocket !== 'none' || next.pin !== 'none' ? 'pin' : null
}

/** How wide one repeat of each cloth is on something this small. */
const REPEATS = { plain: 40, edged: 40, pinstripe: 34, windowpane: 50, houndstooth: 20, velvet: 40, brocade: 42, spots: 36, leaves: 58 } // biome-ignore format: a row
const looks = new Map<string, CSSProperties>()
/** A cloth, for something in the trunk to be made of. */
function cloth(what: Parameters<typeof tile>[0], colour: string): CSSProperties {
  const key = `${what}${colour}`
  const had = looks.get(key)
  if (had !== undefined) return had
  // Velvet has nothing in it but the way it takes the light.
  const pile = 'linear-gradient(118deg, rgb(255 240 225 / 34%), transparent 26%, rgb(0 0 0 / 44%) 52%, rgb(255 240 225 / 20%) 76%, transparent)' // biome-ignore format: one thing
  const picture = `url(${tile(what, colour).toDataURL()})`
  const wide = `calc(var(--u) * ${REPEATS[what]})`
  const made: CSSProperties =
    what === 'velvet'
      ? { backgroundImage: `${pile}, ${picture}` }
      : what === 'edged'
        ? { backgroundImage: `linear-gradient(0deg, #c99a48 0 6%, transparent 6% 11%, #c99a48 11% 13%, transparent 13%), ${picture}` } // biome-ignore format: one thing
        : { backgroundImage: picture, backgroundSize: wide }
  looks.set(key, made)
  return made
}

/**
 * The dressing compartment, over the whole of the stage: a glass to stand in front of, and a trunk open
 * beside it. What is tried on shows at once and is worn at the table when they go; the game does not
 * wait, so a turn coming round ends the visit, and keeps the look.
 */
export function Fitting({ called, onDone }: { called: boolean; onDone: () => void }) {
  const [worn, setWorn] = useState(wardrobe)
  const [drawer, setDrawer] = useState<Drawer>('clothes')
  const [lit, setLit] = useState(false)
  const [playing, setPlaying] = useState<{ id: EmoteName; n: number } | null>(null)
  const turn = useRef(FOUND)
  const clock = useRef<Clock>({ now: 0 })
  const doing = useRef<readonly Doing[]>([])
  const first = useRef<HTMLButtonElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const calls = useRef<number[]>([])
  const now = useRef(worn)
  now.current = worn

  const keep = useCallback(() => {
    wear(now.current)
    onDone()
  }, [onDone])
  useEffect(() => {
    if (called) keep()
  }, [called, keep])
  useEffect(() => {
    first.current?.focus()
    const key = (event: globalThis.KeyboardEvent) => {
      wake()
      if (event.key === 'Escape') {
        event.stopPropagation()
        keep()
      }
    }
    // The table's own keys are not to be pressed from in here, and its own are heard on the window.
    const mine = (event: globalThis.KeyboardEvent) => event.stopPropagation()
    window.addEventListener('keydown', key, true)
    document.addEventListener('keydown', mine)
    return () => {
      window.removeEventListener('keydown', key, true)
      document.removeEventListener('keydown', mine)
    }
  }, [keep])
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production')
      Object.assign(window, { fittingBench: { clock, turn, doing, begin, setWorn, wardrobe } })
    return () => {
      for (const call of calls.current) window.clearTimeout(call)
      strike()
    }
  }, [])

  const does = useCallback((name: ActName) => {
    doing.current = begin(doing.current, name, clock.current.now)
  }, [])
  const change = useCallback(
    (part: keyof Wardrobe, next: Wardrobe) => {
      setWorn(next)
      if (part === 'outfit' || part === 'weave') hear.cloth()
      const felt = noticed(part, next)
      if (felt === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      if (minds(doing.current, felt, clock.current.now)) does(felt)
    },
    [does],
  )
  const set = <K extends keyof Wardrobe>(part: K) =>
    (value: string | number) => change(part, { ...now.current, [part]: value } as Wardrobe) // biome-ignore format: one thing

  const play = (id: string) => {
    const name = id as EmoteName
    for (const call of calls.current) window.clearTimeout(call)
    const { length } = ACTS[name]
    hear.card()
    does(name)
    setPlaying({ id: name, n: clock.current.now })
    const later = (after: number, what: () => void) => window.setTimeout(what, after * 1000)
    calls.current = [
      later(length + 0.35, () => setPlaying(null)),
      ...(name === 'coin' ? FLIPS.map((at) => later(at, hear.coin)) : []),
      ...(name === 'cuffs' ? [0.75, 2.6].map((at) => later(at, hear.cloth)) : []),
      ...(name === 'bow' ? [0.5, 2.0].map((at) => later(at, hear.cloth)) : []),
    ]
  }
  const pull = (id: Drawer) => {
    if (id !== drawer) hear.drawer()
    setDrawer(id)
    setPlaying(null)
  }

  const silk = ACCENTS[worn.accent]?.colour ?? '#8a1f2e'
  const hue = JACKETS[worn.jacket]?.jacket ?? '#16171d'
  const wound = WOUND.includes(worn.cut)
  const tray = (kind: Kept['kind'], name: string, ids: readonly string[], says?: Record<string, string>): Kept => ({ kind, name, choices: things(ids, says), value: worn[kind] }) // biome-ignore format: one thing
  const put = (kind: Kept['kind'], id: string) => set(kind)(id)
  const silks = (
    <Fan
      name="Silk"
      colours={ACCENTS}
      order={SILK_ROW}
      value={worn.accent}
      weave={(colour) => cloth(wound ? worn.print : 'plain', colour)}
      onPick={set('accent')}
    />
  )

  const dragged = useRef<{ id: number; x: number } | null>(null)
  const shot = DRAWERS.find(({ id }) => id === drawer)?.focus ?? 'whole'
  return (
    <section
      className={styles.fitting}
      data-takeover=""
      role="dialog"
      aria-modal="true"
      aria-label="The dressing compartment"
      onPointerDownCapture={wake}
    >
      <div
        className={styles.glass}
        role="slider"
        tabIndex={0}
        aria-label="Turn round"
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={0}
        aria-valuetext="Left and right arrows turn you round"
        onKeyDown={(event: KeyboardEvent) => {
          const by = { ArrowLeft: -0.4, ArrowRight: 0.4 }[event.key]
          if (by !== undefined) turn.current += by
        }}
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
          shadows="percentage"
          dpr={[1, 1.5]}
          gl={{ antialias: true, powerPreference: 'high-performance', ...PRINTED }}
        >
          <Suspense fallback={null}>
            <FittingRoom
              onReady={() => setLit(true)}
              worn={worn}
              focus={playing === null ? shot : CARDS[playing.id].focus}
              turn={turn}
              clock={clock}
              doing={doing}
            />
          </Suspense>
        </Canvas>
      </div>
      <p className={styles.dark} data-lit={lit ? '' : undefined} role="status">
        {lit ? '' : 'Lighting the lamps'}
      </p>
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.trunk}>
        <i className={styles.corners} aria-hidden="true" />
        <header className={styles.lid}>
          <div className={styles.plate}>
            <p>Carriage two</p>
            <h2>The dressing compartment</h2>
          </div>
          <div className={styles.who} role="radiogroup" aria-label="Who you are">
            {BUILDS.map((build, i) => (
              // biome-ignore lint/a11y/useSemanticElements: a radio on a luggage label
              <button
                key={build}
                ref={i === 0 ? first : undefined}
                type="button"
                role="radio"
                aria-checked={worn.build === build}
                onClick={() => {
                  if (worn.build === build) return
                  hear.catch()
                  const { skin, hair, jacket, weave, accent } = worn
                  change('build', { ...OWN[build], skin, hair, jacket, weave, accent })
                }}
              >
                {NAMES[build]}
              </button>
            ))}
          </div>
        </header>
        <div className={styles.drawers} role="tablist" aria-label="What to change">
          {DRAWERS.map(({ id, name }, i) => (
            <button
              key={id}
              ref={(node) => {
                tabs.current[i] = node
              }}
              type="button"
              role="tab"
              id={`drawer-${id}`}
              aria-selected={drawer === id}
              aria-controls="drawer"
              tabIndex={drawer === id ? 0 : -1}
              onPointerEnter={hear.over}
              onClick={() => pull(id)}
              onKeyDown={(event) => {
                const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
                if (by === undefined) return
                const to = (i + by + DRAWERS.length) % DRAWERS.length
                pull(DRAWERS[to]?.id ?? id)
                tabs.current[to]?.focus()
              }}
            >
              <span>{name}</span>
            </button>
          ))}
        </div>
        <div
          key={drawer}
          id="drawer"
          className={styles.well}
          data-drawer={drawer}
          role="tabpanel"
          aria-labelledby={`drawer-${drawer}`}
        >
          {drawer === 'clothes' ? (
            <>
              <Rail
                name="Cut"
                kind="outfit"
                choices={named(OUTFITS)}
                value={worn.outfit}
                worn={worn}
                onPick={set('outfit')}
              />{' '}
              {/* biome-ignore format: one thing */}
              <div className={styles.pair}>
                <Fan name="Cloth" colours={CLOTH} order={CLOTH_ROW} value={worn.jacket} weave={(colour) => cloth(worn.weave, colour)} onPick={set('jacket')} /> {/* biome-ignore format: one thing */}
                <Pile name="Weave" choices={named(WEAVES)} value={worn.weave} look={(id) => cloth(id as Wardrobe['weave'], hue)} onPick={set('weave')} /> {/* biome-ignore format: one thing */}
              </div>
            </>
          ) : null}
          {drawer === 'hair' ? (
            <>
              <Rail
                name="Style"
                kind="cut"
                choices={named(CUTS)}
                value={worn.cut}
                worn={worn}
                onPick={set('cut')}
              />{' '}
              {/* biome-ignore format: one thing */}
              <div className={styles.pair}>
                {wound ? (
                  silks
                ) : (
                  <Dial name="Hair" colours={HAIR} order={HAIR_ROUND} value={worn.hair} onPick={set('hair')} /> // biome-ignore format: one thing
                )}
                <div className={styles.stack}>
                  {wound ? (
                    <>
                      {worn.cut === 'scarf' ? (
                        <Tags name="Drape" choices={named(WRAPS).map((choice) => ({ ...choice, sign: WRAP_SIGNS[choice.id as Wardrobe['wrap']] }))} value={worn.wrap} onPick={set('wrap')} /> // biome-ignore format: one thing
                      ) : null}
                      <Tags name="Print" choices={named(worn.cut === 'scarf' ? PRINTS : PRINTS.filter((id) => id !== 'edged')).map((choice) => ({ ...choice, look: cloth(choice.id as Wardrobe['print'], silk) }))} value={worn.print} onPick={set('print')} /> {/* biome-ignore format: one thing */}
                    </>
                  ) : (
                    <Tray sets={[tray('hat', 'Hat', HATS)]} across={2} worn={worn} onPick={put} />
                  )}
                </div>
              </div>
            </>
          ) : null}
          {drawer === 'face' ? (
            <>
              <Dial
                name="Skin"
                colours={SKIN}
                order={SKIN_ROUND}
                value={worn.skin}
                onPick={set('skin')}
              />{' '}
              {/* biome-ignore format: one thing */}
              <Tray sets={[tray('eyes', 'Spectacles', GLASSES), tray('beard', 'Beard', BEARDS)]} across={4} worn={worn} onPick={put} />{' '}
              {/* biome-ignore format: one thing */}
            </>
          ) : null}
          {drawer === 'details' ? (
            <>
              <Tray
                sets={[
                  ...(LAPELLED.includes(worn.outfit) || worn.cut === 'scarf'
                    ? [tray('pin', worn.cut === 'scarf' ? 'Scarf pin' : 'Lapel', LAPELS)]
                    : []),
                  ...(LAPELLED.includes(worn.outfit)
                    ? [tray('pocket', 'Pocket square', POCKETS, { square: 'Folded' })]
                    : []),
                  tray('gloves', 'Gloves', GLOVES, { silk: 'Silk' }),
                  ...(worn.cut === 'scarf' ? [] : [tray('ears', 'Earrings', EARS)]),
                ]}
                across={5}
                worn={worn}
                onPick={put}
              />
              {silks}
            </>
          ) : null}
          {drawer === 'manners' ? (
            <Hand
              cards={EMOTES.map((id) => ({ id, ...CARDS[id], sign: EMOTE_SIGNS[id], long: ACTS[id].length }))} // biome-ignore format: one thing
              playing={playing}
              onPlay={play}
            />
          ) : null}
        </div>
        <footer className={styles.foot}>
          <button type="button" className={styles.keep} onClick={keep}>
            Wear this
          </button>
          <button
            type="button"
            onClick={() => {
              hear.cloth()
              change('build', anybody())
            }}
          >
            {' '}
            {/* biome-ignore format: one thing */}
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
