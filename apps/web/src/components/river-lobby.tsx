'use client'

import type { TableSummary } from '@river/engine'
import { sortTables } from '@river/engine'
import { useMemo } from 'react'

interface RiverLobbyProps {
  tables: readonly TableSummary[]
  connected: boolean
  /** The table this is being read from. */
  here: string
  onJoin: (roomId: string) => void
  onRefresh: () => void
}

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** The open tables with somebody at them. Private tables are never told to anybody here. */
export function RiverLobby({ tables, connected, here, onJoin, onRefresh }: RiverLobbyProps) {
  const rows = useMemo(
    () => sortTables(tables, 'seats-desc').toSorted((a, b) => b.people - a.people),
    [tables],
  )
  return (
    <section className="lobby" aria-label="Open tables">
      <header className="lobby-head">
        <h1>Open tables</h1>
        <button type="button" onClick={onRefresh} disabled={!connected}>
          REFRESH
        </button>
      </header>
      {rows.length === 0 ? (
        <p className="lobby-empty">
          Nobody is at an open table just now. Quick Play on the front page starts one, and the next
          person to press it joins you there.
        </p>
      ) : (
        <ol className="lobby-list">
          {rows.map((table) => {
            const bots = Math.max(0, table.seatsTaken - table.people)
            const full = table.status === 'full'
            return (
              <li key={table.roomId} className={`lobby-row ${table.status}`}>
                <span className="lobby-venue">
                  {count(table.people, 'person', 'people')}
                  {bots === 0 ? '' : `, ${count(bots, 'bot')}`}
                </span>
                <span className="lobby-stake">
                  Blinds {table.smallBlind.toLocaleString('en-GB')}/
                  {table.bigBlind.toLocaleString('en-GB')}
                </span>
                <button
                  type="button"
                  disabled={!connected || full || table.roomId === here}
                  onClick={() => onJoin(table.roomId)}
                >
                  {table.roomId === here ? 'HERE' : full ? 'FULL' : 'SIT'}
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
