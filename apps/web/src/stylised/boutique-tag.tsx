'use client'

import type { BoutiqueItem } from '@river/engine'
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import type { RiverSocket } from '@/lib/socket'
import {
  figures,
  type Link,
  type Objects,
  type Owned,
  onRail,
  openBoutique,
  pieces,
  quote,
  type Stock,
  type Touch,
  tableLook,
} from './boutique-link'
import { carriage } from './carriage-sound'
import styles from './fitting.module.css'
import { hear } from './fitting-sound'
import { wardrobe, wear } from './wardrobe'

interface Shop {
  link: Link
  owned: Owned[]
  rail: BoutiqueItem[]
  balance: number
  guest: boolean
  seated: boolean
  objects: Objects
  glint: number
}

const Trunk = createContext<Shop | null>(null)
export const useBoutique = () => useContext(Trunk)
const empty: Objects = {}

export function Boutique({
  socket,
  balance,
  setBalance,
  guest,
  stack,
  hands,
  inHand,
  objects = empty,
  children,
}: {
  socket: RiverSocket | null
  balance: number
  setBalance: (balance: number) => void
  guest: boolean
  stack: number | null
  hands: number
  inHand: boolean
  objects?: Objects
  children: ReactNode
}) {
  const [visit, setVisit] = useState<{ socket: RiverSocket; link: Link; stock: Stock } | null>(null)
  const [glint, setGlint] = useState(0)
  const high = useRef({ hands, total: balance + (stack ?? 0) })
  useEffect(() => {
    if (!socket) return
    let stock: Stock | null = null
    const link = openBoutique(socket, (outcome) => {
      if (outcome.kind === 'listed') {
        stock = outcome
      } else if (outcome.kind === 'refused') {
        if (outcome.reason === 'already-owned' || outcome.reason === 'not-owned')
          void link.ask('listBoutique')
        return
      } else if (stock) {
        const { itemId } = outcome
        if (outcome.kind === 'purchased') {
          setBalance(outcome.balance)
          if (!stock.owned.some((row) => row.itemId === itemId)) {
            hear.cutting()
            carriage.sale(0.25)
            stock = {
              ...stock,
              owned: [...stock.owned, { itemId, acquiredAt: '', equipped: false }],
            }
          }
          void link.ask('listBoutique')
        } else {
          const part = pieces[itemId]?.part
          stock = {
            ...stock,
            owned: stock.owned.map((row) => {
              if (row.itemId === itemId) return { ...row, equipped: outcome.kind === 'worn' }
              if (outcome.kind === 'worn' && pieces[row.itemId]?.part === part)
                return { ...row, equipped: false }
              return row
            }),
          }
        }
      }
      if (!stock) return
      if (outcome.kind !== 'purchased') {
        const next = tableLook(wardrobe(), stock.owned)
        if (JSON.stringify(next) !== JSON.stringify(wardrobe())) wear(next)
      }
      setVisit({ socket, link, stock })
    })
    void link.ask('listBoutique')
    return link.close
  }, [socket, setBalance])

  const current = visit?.socket === socket ? visit : null
  const stock = current?.stock
  useEffect(() => {
    const total = balance + (stack ?? 0)
    if (!stock) {
      high.current = { hands, total }
      return
    }
    if (inHand) return
    const previous = high.current
    high.current = { hands, total: Math.max(total, previous.total) }
    if (
      hands > previous.hands &&
      onRail(stock, objects).some(
        (item) =>
          item.price > previous.total &&
          item.price <= total &&
          !stock.owned.some((row) => row.itemId === item.id),
      )
    )
      setGlint(hands)
  }, [hands, balance, stack, inHand, stock, objects])
  const value = current
    ? {
        link: current.link,
        owned: current.stock.owned,
        rail: onRail(current.stock, objects),
        balance,
        guest,
        seated: (stack ?? 0) >= 50_000,
        objects,
        glint,
      }
    : null
  return <Trunk.Provider value={value}>{children}</Trunk.Provider>
}

export function Clasp({ children }: { children: ReactNode }) {
  const glint = useBoutique()?.glint
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!glint || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    ref.current
      ?.querySelector(':scope > div > button:last-child')
      ?.animate(
        [
          { filter: 'brightness(1)' },
          { filter: 'brightness(1.9)', borderColor: 'var(--rc-brass-hi, #e5ca91)' },
          { filter: 'brightness(1)' },
        ],
        650,
      )
  }, [glint])
  return (
    <div ref={ref} style={{ display: 'contents' }}>
      {children}
    </div>
  )
}

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' })
export const since = (row: Owned) =>
  row.acquiredAt ? `Yours since ${date.format(new Date(row.acquiredAt))}.` : 'Yours'

export function Purse({ shop }: { shop: Shop }) {
  const { balance, rail, owned } = shop
  const [amount, setAmount] = useState(balance)
  const previous = useRef(balance)
  useEffect(() => {
    const from = previous.current
    previous.current = balance
    if (balance >= from || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAmount(balance)
      return
    }
    const start = performance.now()
    let frame = requestAnimationFrame(function count(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 600))
      setAmount(Math.round(from + (balance - from) * t))
      if (t < 1) frame = requestAnimationFrame(count)
    })
    return () => cancelAnimationFrame(frame)
  }, [balance])
  const receipts = rail.flatMap((item) => {
    const row = owned.find((row) => row.itemId === item.id)
    return row
      ? [
          <li key={item.id}>
            {item.name} · {since(row)}
          </li>,
        ]
      : []
  })
  return (
    <div className={styles.purse}>
      <span role="status" aria-label={`Purse, ${figures(balance)} chips`}>
        <span aria-hidden="true">{figures(amount)}</span>
      </span>
      {receipts.length > 0 ? (
        <details>
          <summary>Yours</summary>
          <ul>{receipts}</ul>
        </details>
      ) : null}
      {shop.guest ? <small>Sign in to keep this on another machine.</small> : null}
    </div>
  )
}

export function labelFor(shop: Shop, item: BoutiqueItem) {
  const owned = shop.owned.find((row) => row.itemId === item.id)
  const { line } = quote(item.price, shop.balance, shop.seated)
  const price = figures(item.price)
  return {
    label: `${item.name}, ${price} chips. ${owned ? `${since(owned)} ${figures(shop.balance)} left.` : `Not owned. ${line}`}`,
    tag: (
      <span className={styles.price} data-tier={item.tier} aria-hidden="true">
        {item.name} · {owned ? 'Yours' : price}
      </span>
    ),
  }
}

export function Pieces({
  shop,
  items,
  selected,
  pick,
}: {
  shop: Shop
  items: BoutiqueItem[]
  selected: BoutiqueItem | null
  pick: (item: BoutiqueItem) => void
}) {
  const [act, setAct] = useState<{ touch: Touch | null; serial: number }>({
    touch: null,
    serial: 0,
  })
  const piece = selected ? pieces[selected.id] : null
  const Preview = piece?.part === 'keepsake' ? shop.objects[piece.value] : undefined
  if (!items.length) return null
  return (
    <div className={styles.velvet}>
      <div className={styles.offers}>
        {items.map((item) => {
          const { tag, label } = labelFor(shop, item)
          return (
            <button
              key={item.id}
              type="button"
              aria-label={label}
              aria-pressed={selected?.id === item.id}
              onClick={() => {
                setAct({ touch: null, serial: 0 })
                const part = pieces[item.id]?.part
                if (part === 'keepsake') hear.lift()
                if (part === 'emote') hear.cloth()
                pick(item)
              }}
            >
              {tag}
            </button>
          )
        })}
      </div>
      {piece?.part === 'keepsake' && Preview ? (
        <>
          <div className={styles.object}>
            <Preview key={piece.value} {...act} />
          </div>
          <p className={styles.said}>
            By your hand at the table: {piece.touches.join(', ').toLowerCase()}.
          </p>
        </>
      ) : null}
    </div>
  )
}

export function BoutiqueTag({
  shop,
  item,
  turned,
  turn,
  busy,
  error,
  act,
  keep,
  children,
}: {
  shop: Shop
  item: BoutiqueItem | null
  turned: boolean
  turn: (value: boolean) => void
  busy: boolean
  error: string
  act: (
    kind: 'buyBoutiqueItem' | 'wearBoutiqueItem' | 'restBoutiqueItem',
    item: BoutiqueItem,
  ) => void
  keep: () => void
  children: ReactNode
}) {
  const owned = shop.owned.find((row) => row.itemId === item?.id)
  const asking = !!item && !owned
  const { short, button, line } = quote(item?.price ?? 0, shop.balance, shop.seated)
  const back = asking && turned && !short
  const primary = useRef<HTMLButtonElement>(null)
  const was = useRef(false)
  useEffect(() => {
    if (was.current !== back) primary.current?.focus()
    was.current = back
  }, [back])
  return (
    <footer className={styles.checkout} aria-busy={busy}>
      <div className={styles.copy} role="status" aria-atomic="true">
        {back ? (
          <span className={styles.reverse}>
            {item.name}. {figures(item.price)}. Yours for good.
          </span>
        ) : item ? (
          <>
            {item.description}{' '}
            {owned ? (
              <span className={styles.snip} key={item.id}>
                {since(owned)}
              </span>
            ) : (
              line
            )}
          </>
        ) : null}
        {error ? <div>{error}</div> : null}
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className={asking && short ? 'rc-plain' : 'rc-main'}
          ref={primary}
          aria-disabled={busy || (asking && short)}
          aria-label={
            item
              ? `${asking ? (back ? 'Buy it' : button) : 'Wear this'}. ${labelFor(shop, item).label}`
              : undefined
          }
          onClick={() => {
            if (busy) return
            if (asking) {
              if (short) return
              if (back) act('buyBoutiqueItem', item)
              else turn(true)
            } else if (item && !owned?.equipped && item.slot !== 'emote')
              act('wearBoutiqueItem', item)
            else keep()
          }}
        >
          {asking ? (back ? 'Buy it' : button) : 'Wear this'}
        </button>
        {back ? (
          <button type="button" className="rc-plain" onClick={() => turn(false)}>
            Not tonight
          </button>
        ) : (
          <>
            {item && owned?.equipped ? (
              <button
                type="button"
                className="rc-plain"
                disabled={busy}
                onClick={() => act('restBoutiqueItem', item)}
              >
                Take off
              </button>
            ) : null}
            {children}
          </>
        )}
      </div>
    </footer>
  )
}
