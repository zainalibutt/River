'use client'

import { Canvas } from '@react-three/fiber'
import type { BoutiqueItem } from '@river/engine'
import {
  type CSSProperties,
  type KeyboardEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { freeCuts, noAnswer, pieces, refusals, setsAside, tableLook, tryOn } from './boutique-link'
import { BoutiqueTag, labelFor, Pieces, Purse, useBoutique } from './boutique-tag'
import type { Clock } from './character'
import { ACTS, type ActName, begin, type Doing, EMOTES, type EmoteName, FLIPS, minds, type Notice } from './emotes' // biome-ignore format: one line
import styles from './fitting.module.css'
import { tile } from './fitting-cloth'
import { type Colour, Dial, Fan, Hand, type Kept, Pile, Rail, Tags, Tray } from './fitting-controls' // biome-ignore format: one line
import { HouseLooks, OwnLooks, type Section, Sections } from './fitting-looks'
import { strike } from './fitting-pictures'
import { FittingRoom, FOUND, type Focus } from './fitting-room'
import { EMOTE_SIGNS, WRAP_SIGNS } from './fitting-signs'
import { hear, wake } from './fitting-sound'
import { PRINTED } from './light'
import { isIn, LOOKS } from './looks'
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
  LIP_COLOURS,
  LIPS,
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
const LIP = paired(LIP_COLOURS, ['Rose', 'Bare', 'Brick', 'Oxblood', 'Plum'])
const LIP_ROUND = [1, 0, 2, 3, 4]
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
type Drawer = (typeof DRAWERS)[number]['id'] | 'table'
const WITH_TABLE = [...DRAWERS, { id: 'table', name: 'Table', focus: 'whole' }] as const

const CARDS: Record<string, { name: string; mark: string; focus: Focus }> = {
  wave: { name: 'Wave', mark: 'VI', focus: 'whole' },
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
  lips: 'chin',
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
export function Fitting({
  asked = 0,
  title = 'The dressing compartment',
  onDone,
  handSlot,
}: {
  /** Goes up when the table asks for them back. */
  asked?: number
  /** What is on the plate of the trunk. */
  title?: string
  onDone: () => void
  /** Given the corner where the table keeps the hand in sight. */
  handSlot?: (slot: HTMLElement | null) => void
}) {
  const shop = useBoutique()
  const drawers = shop ? WITH_TABLE : DRAWERS
  const [worn, setWorn] = useState(() => tableLook(wardrobe(), shop?.owned ?? []))
  const [item, setItem] = useState<BoutiqueItem | null>(
    () =>
      shop?.rail.find(
        (entry) =>
          entry.slot === 'outfit' &&
          shop.owned.some((row) => row.itemId === entry.id && row.equipped),
      ) ?? null,
  )
  const [turned, turnTag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(true)
  const dialog = useRef<HTMLElement>(null)
  const current = useRef(shop)
  current.current = shop
  const confirming = useRef(turned)
  confirming.current = turned
  const rail = shop?.rail ?? []
  const cuts = rail.filter((entry) => entry.slot === 'outfit')
  const manners = rail.filter((entry) => entry.slot === 'emote')
  const extras = rail.filter((entry) => entry.kind === 'accessory')
  const objects = rail.filter((entry) => entry.slot === 'table-item')
  const cutChoices = [
    ...named(freeCuts),
    ...cuts.map((entry) => ({
      id: pieces[entry.id]?.value ?? entry.id,
      name: entry.name,
      ...(shop ? labelFor(shop, entry) : {}),
    })),
  ]

  const [drawer, setDrawer] = useState<Drawer>('clothes')
  /** Which part of each drawer is out. They are found as they were left. */
  const [open, setOpen] = useState<Partial<Record<Drawer, string>>>({ clothes: 'cut' })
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
    if (!active.current) return
    active.current = false
    const owned = current.current?.owned ?? []
    const link = current.current?.link
    const aside = setsAside(now.current, owned)
    wear(tableLook(now.current, owned, true))
    // The cloakroom is told as they go: it would hand them back the suit they took off.
    if (aside && link)
      void link
        .ask('restBoutiqueItem', aside.itemId)
        .then((reply) => reply ?? link.ask('restBoutiqueItem', aside.itemId))
    onDone()
  }, [onDone])
  const before = useRef(asked)
  useEffect(() => {
    if (asked !== before.current) keep()
    before.current = asked
  }, [asked, keep])
  useEffect(() => {
    active.current = true
    const before = document.activeElement
    first.current?.focus()
    const key = (event: globalThis.KeyboardEvent) => {
      wake()
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (confirming.current) turnTag(false)
        else keep()
      }
      if (event.key === 'Tab' && current.current) {
        const nodes = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),[tabindex="0"],summary',
          ) ?? [],
        ).filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0)
        const end = event.shiftKey ? nodes[0] : nodes.at(-1)
        if (document.activeElement === end) {
          event.preventDefault()
          const next = event.shiftKey ? nodes.at(-1) : nodes[0]
          next?.focus()
        }
      }
    }
    // The table's own keys are not to be pressed from in here, and its own are heard on the window.
    const mine = (event: globalThis.KeyboardEvent) => event.stopPropagation()
    window.addEventListener('keydown', key, true)
    document.addEventListener('keydown', mine)
    return () => {
      active.current = false
      if (current.current && before instanceof HTMLElement) before.focus()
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

  const select = (entry: BoutiqueItem | null) => {
    setItem(entry)
    turnTag(false)
    setError('')
    return tableLook(now.current, shop?.owned ?? [], true)
  }
  const preview = (entry: BoutiqueItem) => {
    const piece = pieces[entry.id]
    if (!piece) return
    const base = select(entry)
    const next = tryOn(base, piece)
    if (piece.part === 'outfit') change('outfit', next)
    else {
      setWorn(next)
      if (piece.part === 'keepsake' || piece.part === 'emote') return
      hear.lift()
      const notice = piece.part === 'neck' ? 'scarf' : 'gloves'
      if (
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        minds(doing.current, notice, clock.current.now)
      )
        does(notice)
    }
  }
  const act = async (
    kind: 'buyBoutiqueItem' | 'wearBoutiqueItem' | 'restBoutiqueItem',
    entry: BoutiqueItem,
    leave = false,
  ) => {
    if (!shop || busy) return
    setBusy(true)
    turnTag(false)
    setError('')
    const reply = await shop.link.ask(kind, entry.id)
    if (!active.current) return
    setBusy(false)
    if (!reply || reply.kind === 'refused') {
      setError(reply ? refusals[reply.reason] : noAnswer)
      return
    }
    if (reply.kind === 'worn' || reply.kind === 'rested') {
      const next = tableLook(
        now.current,
        shop.owned.map((row) =>
          row.itemId === entry.id
            ? { ...row, equipped: reply.kind === 'worn' }
            : reply.kind === 'worn' && pieces[row.itemId]?.part === pieces[entry.id]?.part
              ? { ...row, equipped: false }
              : row,
        ),
        pieces[entry.id]?.part !== 'outfit',
      )
      if (reply.kind === 'worn' || leave) {
        active.current = false
        wear(next)
        onDone()
      } else {
        setItem(null)
        setWorn(next)
      }
    }
  }
  const save = () => {
    const previous = cuts.find((entry) =>
      shop?.owned.some((row) => row.itemId === entry.id && row.equipped),
    )
    if (previous && freeCuts.includes(worn.outfit)) void act('restBoutiqueItem', previous, true)
    else keep()
  }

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
    if (id !== drawer) {
      hear.drawer()
      turnTag(false)
      setError('')
      if (shop) {
        const selected = rail.find(
          (entry) =>
            shop.owned.some((row) => row.itemId === entry.id && row.equipped) &&
            ((id === 'clothes' && entry.slot === 'outfit' && !setsAside(now.current, shop.owned)) ||
              (id === 'table' && entry.slot === 'table-item') ||
              (id === 'details' && entry.kind === 'accessory')),
        )
        setItem(selected ?? null)
        setWorn(tableLook(now.current, shop.owned, true))
      }
    }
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

  /** One thing out of a drawer at a time, and the glass drawn up to where it is worn. */
  const says = (id: string) => (id === 'none' ? 'None' : (NAMES[id] ?? id))
  const one = (kind: Kept['kind'], name: string, ids: readonly string[], focus: Focus, words?: Record<string, string>) => ({ id: kind, name, focus, now: words?.[worn[kind]] ?? says(worn[kind]), body: <Tray sets={[tray(kind, name, ids, words)]} across={3} worn={worn} onPick={put} /> }) // biome-ignore format: one thing
  /** What goes on a head is seen on one. */
  const onHead = (kind: 'hat' | 'eyes' | 'beard', name: string, ids: readonly string[]) => ({ id: kind, name, focus: 'face' as const, now: says(worn[kind]), body: <Rail key={kind} name={name} kind={kind} choices={named(ids)} value={worn[kind]} worn={worn} onPick={set(kind)} /> }) // biome-ignore format: one thing
  const wearAll = (next: Wardrobe) => change('outfit', { ...select(null), ...next })
  const lapelled = LAPELLED.includes(worn.outfit)
  const scarf = worn.cut === 'scarf'
  const parts: Partial<Record<Drawer, (Section & { focus: Focus })[]>> = {
    clothes: [
      { id: 'looks', name: 'Looks', now: LOOKS.find((look) => isIn(worn, look))?.name ?? 'Your own', focus: 'whole', body: <HouseLooks worn={worn} onWear={wearAll} /> }, // biome-ignore format: one thing
      {
        id: 'cut',
        name: 'Cut',
        now: cutChoices.find(({ id }) => id === worn.outfit)?.name,
        focus: 'whole',
        body: (
          <Rail
            name="Cut"
            kind="outfit"
            choices={cutChoices}
            value={worn.outfit}
            worn={worn}
            onPick={(id) => {
              const entry = cuts.find((entry) => pieces[entry.id]?.value === id)
              if (entry) preview(entry)
              else change('outfit', { ...select(null), outfit: id as Wardrobe['outfit'] })
            }}
          />
        ),
      },
      { id: 'cloth', name: 'Cloth', now: JACKETS[worn.jacket]?.name, focus: 'whole', body: <Fan name="Cloth" colours={CLOTH} order={shop ? [...CLOTH_ROW, ...JACKETS.slice(12).map((_, i) => 12 + i)] : CLOTH_ROW} value={worn.jacket} weave={(colour) => cloth(worn.weave, colour)} onPick={set('jacket')} /> }, // biome-ignore format: one thing
      { id: 'weave', name: 'Weave', now: says(worn.weave), focus: 'chest', body: <Pile name="Weave" choices={named(WEAVES)} value={worn.weave} look={(id) => cloth(id as Wardrobe['weave'], hue)} onPick={set('weave')} /> }, // biome-ignore format: one thing
      { id: 'yours', name: 'Yours', now: 'Four hooks', focus: 'whole', body: <OwnLooks worn={worn} onWear={wearAll} /> }, // biome-ignore format: one thing
    ],
    hair: [
      { id: 'cut', name: 'Style', now: says(worn.cut), focus: 'face', body: <Rail name="Style" kind="cut" choices={named(CUTS)} value={worn.cut} worn={worn} onPick={set('cut')} /> }, // biome-ignore format: one thing
      ...(wound
        ? [
            { id: 'silk', name: 'Silk', now: ACCENTS[worn.accent]?.name, focus: 'face' as const, body: silks }, // biome-ignore format: one thing
            { id: 'print', name: 'Print', now: says(worn.print), focus: 'face' as const, body: <Tags name="Print" choices={named(scarf ? PRINTS : PRINTS.filter((id) => id !== 'edged')).map((choice) => ({ ...choice, look: cloth(choice.id as Wardrobe['print'], silk) }))} value={worn.print} onPick={set('print')} /> }, // biome-ignore format: one thing
          ]
        : [
            { id: 'colour', name: 'Colour', now: HAIR[worn.hair]?.name, focus: 'face' as const, body: <Dial name="Hair" colours={HAIR} order={HAIR_ROUND} value={worn.hair} onPick={set('hair')} /> }, // biome-ignore format: one thing
            onHead('hat', 'Hat', HATS),
          ]),
      ...(scarf ? [{ id: 'drape', name: 'Drape', now: says(worn.wrap), focus: 'face' as const, body: <Tags name="Drape" choices={named(WRAPS).map((choice) => ({ ...choice, sign: WRAP_SIGNS[choice.id as Wardrobe['wrap']] }))} value={worn.wrap} onPick={set('wrap')} /> }] : []), // biome-ignore format: one thing
    ],
    face: [
      { id: 'skin', name: 'Skin', now: SKIN[worn.skin]?.name, focus: 'face', body: <Dial name="Skin" colours={SKIN} order={SKIN_ROUND} value={worn.skin} onPick={set('skin')} /> }, // biome-ignore format: one thing
      onHead('eyes', 'Spectacles', GLASSES),
      worn.build === 'quinn'
        ? { id: 'lips', name: 'Lips', now: LIP[LIPS.indexOf(worn.lips)]?.name, focus: 'face', body: <Dial name="Lips" colours={LIP} order={LIP_ROUND} value={LIPS.indexOf(worn.lips)} onPick={(i) => set('lips')(LIPS[i] ?? 'rose')} /> } // biome-ignore format: one thing
        : onHead('beard', 'Beard', BEARDS),
    ],
    details: [
      ...(lapelled || scarf ? [one('pin', scarf ? 'Pin' : 'Lapel', LAPELS, 'chest')] : []),
      ...(lapelled ? [one('pocket', 'Pocket', POCKETS, 'chest', { square: 'Folded' })] : []),
      one('gloves', 'Gloves', GLOVES, 'hands', { silk: 'Silk' }),
      ...(scarf ? [] : [one('ears', 'Earrings', EARS, 'face')]),
      { id: 'silk', name: 'Silk', now: ACCENTS[worn.accent]?.name, focus: 'chest', body: silks },
      ...(shop && extras.length > 0 ? [{ id: 'jewels', name: 'Counter', now: 'For sale', focus: 'chest' as const, body: <Pieces shop={shop} items={extras} selected={item} pick={preview} /> }] : []), // biome-ignore format: one thing
    ],
  }
  const sections = parts[drawer] ?? []
  const out = sections.find(({ id }) => id === open[drawer]) ?? sections[0]

  const dragged = useRef<{ id: number; x: number } | null>(null)
  const shot = out?.focus ?? drawers.find(({ id }) => id === drawer)?.focus ?? 'whole'
  const controls = (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          hear.cloth()
          select(null)
          change('build', tableLook(anybody(), []))
        }}
      >
        Dress me
      </button>
      <button type="button" onClick={onDone}>
        Leave as I was
      </button>
    </>
  )
  const fitting = (
    <section
      ref={dialog}
      data-shop={shop ? '' : undefined}
      className={styles.fitting}
      data-takeover=""
      role="dialog"
      aria-modal="true"
      aria-label={title}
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
          onCreated={(state) => {
            if (process.env.NODE_ENV !== 'production') Object.assign(window, { riverScene: state })
          }}
        >
          <Suspense fallback={null}>
            <FittingRoom
              onReady={() => setLit(true)}
              worn={worn}
              focus={playing === null ? shot : (CARDS[playing.id]?.focus ?? 'whole')}
              turn={turn}
              clock={clock}
              doing={doing}
            />
          </Suspense>
        </Canvas>
      </div>
      <p className={styles.dark} data-lit={lit ? '' : undefined} role="status">
        {lit ? null : (
          <span>
            <i aria-hidden="true">
              {[0, 1, 2, 3, 4].map((lamp) => (
                <b key={lamp} style={{ animationDelay: `${lamp * 0.16}s` }} />
              ))}
            </i>
            Lighting the lamps
          </span>
        )}
      </p>
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.trunk}>
        <i className={styles.corners} aria-hidden="true" />
        {shop ? <Purse shop={shop} /> : null}
        <header className={styles.lid} inert={busy || turned}>
          <div className={styles.plate}>
            <h2>{title}</h2>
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
                  select(null)
                  change(
                    'build',
                    tableLook(
                      { ...OWN[build], skin, hair, jacket, weave, accent },
                      shop?.owned ?? [],
                    ),
                  )
                }}
              >
                {NAMES[build]}
              </button>
            ))}
          </div>
        </header>
        <div
          inert={busy || turned}
          className={styles.drawers}
          role="tablist"
          aria-label="What to change"
        >
          {drawers.map(({ id, name }, i) => (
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
                const to = (i + by + drawers.length) % drawers.length
                pull(drawers[to]?.id ?? id)
                tabs.current[to]?.focus()
              }}
            >
              <span>{name}</span>
            </button>
          ))}
        </div>
        <div
          key={drawer}
          inert={busy || turned}
          id="drawer"
          className={styles.well}
          data-drawer={drawer}
          role="tabpanel"
          aria-labelledby={`drawer-${drawer}`}
        >
          <Sections
            of={sections}
            open={open[drawer] ?? ''}
            onOpen={(id) => setOpen((had) => ({ ...had, [drawer]: id }))}
          />
          {drawer === 'manners' ? (
            <Hand
              cards={[
                ...EMOTES.flatMap((id) => {
                  const card = CARDS[id]
                  return card && (shop || String(id) !== 'wave')
                    ? [{ id, ...card, sign: EMOTE_SIGNS[id], long: ACTS[id].length }]
                    : []
                }),
                ...manners.flatMap((entry, i) => {
                  const id = pieces[entry.id]?.value as EmoteName
                  return shop
                    ? [
                        {
                          id,
                          name: entry.name,
                          mark: ['VII', 'VIII', 'IX', 'X', 'XI'][i] ?? '',
                          sign: EMOTE_SIGNS[id] ?? <i>{entry.description}</i>,
                          long: ACTS[id].length,
                          ...labelFor(shop, entry),
                        },
                      ]
                    : []
                }),
              ]}
              playing={playing}
              onPlay={(id) => {
                const entry = manners.find((entry) => pieces[entry.id]?.value === id)
                select(entry ?? null)
                play(id)
              }}
            />
          ) : null}
          {shop && drawer === 'table' ? (
            <Pieces shop={shop} items={objects} selected={item} pick={preview} />
          ) : null}
        </div>
        {shop ? (
          <BoutiqueTag
            shop={shop}
            item={item}
            turned={turned}
            turn={turnTag}
            busy={busy}
            error={error}
            act={act}
            keep={save}
          >
            {controls}
          </BoutiqueTag>
        ) : (
          <footer className={styles.foot}>
            <button type="button" className={styles.keep} onClick={keep}>
              Wear this
            </button>
            {controls}
          </footer>
        )}
      </div>
      {handSlot ? <div ref={handSlot} /> : <p className={styles.hint}>Drag to turn round</p>}
    </section>
  )
  return shop ? createPortal(fitting, document.body) : fitting
}
