'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { CarriagePicture } from '@/components/carriage-picture'
import { RiverWordmark } from '@/components/river-wordmark'
import { createRiverAuthClient, ensureRiverSession, loadBrowserAuthConfig } from '@/lib/auth'
import {
  BOT_NAME,
  type BoardBot,
  type HouseBoard,
  houseLine,
  readHouseBoard,
  signedBlinds,
  standingLine,
  standingsFrom,
} from '@/lib/house-board'
import { startTableHref } from '@/lib/start-table'

type Mine = ReturnType<typeof standingsFrom>

function Side({
  board,
  leastHands,
  mine,
  onPlay,
}: {
  board: BoardBot
  leastHands: number
  mine: Mine | null
  onPlay: () => void
}) {
  const name = BOT_NAME[board.bot]
  return (
    <section className="board-side" aria-labelledby={`board-${board.bot}`}>
      <header>
        <picture className="board-face">
          <source type="image/avif" srcSet={`/menu/house-${board.bot}-lit.avif`} />
          <img src={`/menu/house-${board.bot}-lit.webp`} alt="" decoding="async" />
        </picture>
        <div>
          <h2 id={`board-${board.bot}`}>{name}</h2>
          <p>{houseLine(board)}</p>
        </div>
      </header>
      {/* Your own line first, on the board or not. Absent until it has been read. */}
      <p className="board-mine">{mine === null ? ' ' : standingLine(board.bot, mine[board.bot])}</p>
      {board.rows.length === 0 ? (
        <p className="club-folio-note">
          No names yet. The first is whoever plays {leastHands} hands against {name}, signed in with
          a name of their own.
        </p>
      ) : (
        <table className="board-rows">
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Place</span>
              </th>
              <th scope="col">Player</th>
              <th scope="col">Hands</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row, index) => (
              <tr key={row.name}>
                <td>{index + 1}</td>
                <th scope="row">
                  <Link href={`/p/${encodeURIComponent(row.name)}`}>{row.name}</Link>
                </th>
                <td>{row.hands.toLocaleString('en-GB')}</td>
                <td className={row.net >= 0 ? 'up' : 'down'}>{signedBlinds(row.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" className="club-primary" onClick={onPlay}>
        Play {name}
      </button>
    </section>
  )
}

export function BoardPage() {
  const router = useRouter()
  const [board, setBoard] = useState<HouseBoard | 'failed' | null>(null)
  const [mine, setMine] = useState<Mine | null>(null)

  useEffect(() => {
    let cancelled = false
    void readHouseBoard().then(
      (read) => {
        if (!cancelled) setBoard(read)
      },
      () => {
        if (!cancelled) setBoard('failed')
      },
    )
    void (async () => {
      try {
        const client = createRiverAuthClient(await loadBrowserAuthConfig())
        await ensureRiverSession(client)
        // Row-level security returns this player's rows and nobody else's.
        const { data, error } = await client
          .from('house_records')
          .select('bot, hands, net_big_blinds')
        if (error === null && !cancelled) setMine(standingsFrom(data ?? []))
      } catch {
        // The board stands without your own line on it.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="club">
      <nav className="club-rail" aria-label="The leaderboard">
        <RiverWordmark />
        <div className="club-nav">
          <button type="button" className="club-nav-item" onClick={() => router.push('/')}>
            <span className="club-nav-mark" aria-hidden="true">
              &diams;
            </span>
            <span className="club-nav-label">Back</span>
          </button>
        </div>
      </nav>

      <div className="club-stage">
        <CarriagePicture />
        <article className="club-folio club-scene record-folio board-folio" aria-live="polite">
          <header className="club-folio-head">
            <h1 className="club-folio-title">Against Midas and Nyx</h1>
            <p className="club-folio-sub">Every hand played with one of them alone</p>
          </header>
          {board === null ? (
            <p className="club-folio-note">Reading the board.</p>
          ) : board === 'failed' ? (
            <>
              <p className="club-folio-note">
                River could not read the board just now. Try again in a moment.
              </p>
              <button
                type="button"
                className="club-primary"
                onClick={() => window.location.reload()}
              >
                Try again
              </button>
            </>
          ) : (
            <>
              <div className="board-sides">
                {board.bots.map((side) => (
                  <Side
                    key={side.bot}
                    board={side}
                    leastHands={board.leastHands}
                    mine={mine}
                    onPlay={() =>
                      router.push(
                        startTableHref({
                          bots: 'fill',
                          preset: side.bot === 'midas' ? 'midas' : 'champion',
                        }),
                      )
                    }
                  />
                ))}
              </div>
              <p className="club-folio-note">
                Results are in big blinds (bb), so a small table and a big one count the same. A
                name goes on the board after {board.leastHands} hands. It takes thousands before
                skill shows through the luck of the cards.
              </p>
            </>
          )}
        </article>
      </div>
    </div>
  )
}
