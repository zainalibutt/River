'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { CarriagePicture } from '@/components/carriage-picture'
import { createRiverAuthClient, ensureRiverSession, loadBrowserAuthConfig } from '@/lib/auth'
import { defaultRiverSocketUrl, RiverSocket } from '@/lib/socket'
import { THREE_D } from '@/lib/three-d'
import { usePhoneViewport } from '@/lib/use-phone-viewport'
import { useRoomOffered } from '@/lib/webgl'
import './shop.css'

// The check is made again beside the import: see `THREE_D`.
const ShopFront =
  (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_RIVER_3D_PUBLIC === 'on') &&
  THREE_D
    ? dynamic(() => import('@/stylised/shop-front').then((module) => module.ShopFront), {
        ssr: false,
      })
    : null

/** How long to wait before the line to the shop is tried again, and how often. */
const [AGAIN, TRIES] = [2_000, 4]

/** The dressing compartment with its shop, away from any table: nobody has to be in a game to buy a suit. */
export function ShopPage() {
  const router = useRouter()
  const phone = usePhoneViewport()
  const offered = useRoomOffered()
  const [line, setLine] = useState<RiverSocket | null>(null)
  const [balance, setBalance] = useState(0)
  const [guest, setGuest] = useState(true)
  const [tried, setTried] = useState(0)
  const open = ShopFront !== null && phone === false && offered
  const leave = useCallback(() => router.push('/'), [router])

  useEffect(() => {
    if (!open || tried >= TRIES) return
    let gone = false
    let again: ReturnType<typeof setTimeout> | undefined
    let socket: RiverSocket | null = null
    let stop: (() => void) | undefined
    const retry = () => {
      if (gone) return
      setLine(null)
      clearTimeout(again)
      again = setTimeout(() => setTried((n) => n + 1), AGAIN)
    }
    void (async () => {
      try {
        const client = createRiverAuthClient(await loadBrowserAuthConfig())
        const session = await ensureRiverSession(client)
        const { data } = client.auth.onAuthStateChange((event, next) => {
          if (event === 'TOKEN_REFRESHED' && next !== null) socket?.refreshToken(next.access_token)
        })
        stop = () => data.subscription.unsubscribe()
        if (gone) return stop()
        const response = await fetch('/api/me', {
          headers: { authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        })
        if (!response.ok) return retry()
        const me = (await response.json()) as { anonymous: boolean; balance: number | null }
        if (gone) return
        setBalance(me.balance ?? 0)
        setGuest(me.anonymous)
        socket = new RiverSocket({ url: defaultRiverSocketUrl(window.location) })
        socket.subscribeState((state) => {
          if (state === 'closed') retry()
        })
        await socket.connect(session.access_token)
        if (!gone) setLine(socket)
      } catch {
        retry()
      }
    })()
    return () => {
      gone = true
      clearTimeout(again)
      stop?.()
      socket?.close()
    }
  }, [open, tried])

  if (ShopFront !== null && open)
    return (
      <main className="shop-page">
        <ShopFront
          socket={line}
          failed={tried >= TRIES}
          balance={balance}
          setBalance={setBalance}
          guest={guest}
          onDone={leave}
        />
      </main>
    )
  return (
    <main className="shop-page">
      <CarriagePicture />
      {/* Nothing is said until it is known what this is being looked at on. */}
      {phone === null ? null : (
        <section className="shop-away">
          <h1>The shop</h1>
          <p>
            Suits, gestures and things for the rail are part of the 3D table, which needs a
            computer. Your chips are safe until you are at one.
          </p>
          <Link href="/">Back to River</Link>
        </section>
      )}
    </main>
  )
}
