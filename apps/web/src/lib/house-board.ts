/** The board against River's two bots, as /api/house-board gives it, and your own line on it. */

export type HouseBot = 'midas' | 'nyx'

export interface BoardRow {
  name: string
  hands: number
  net: number
}

export interface BoardBot {
  bot: HouseBot
  people: number
  hands: number
  /** Big blinds the bot is up against everybody together. */
  net: number
  rows: BoardRow[]
}

export interface HouseBoard {
  leastHands: number
  bots: BoardBot[]
}

/** Your own total against one of them, kept whether or not you are on the board. */
export interface Standing {
  hands: number
  net: number
}

export const BOT_NAME: Record<HouseBot, string> = { midas: 'Midas', nyx: 'Nyx' }

export async function readHouseBoard(request: typeof fetch = fetch): Promise<HouseBoard> {
  const response = await request('/api/house-board', { cache: 'no-store' })
  if (!response.ok) throw new Error(`house board answered ${response.status}`)
  return (await response.json()) as HouseBoard
}

/** A player's own rows of house_records, by bot. */
export function standingsFrom(
  rows: readonly Record<string, unknown>[],
): Partial<Record<HouseBot, Standing>> {
  const found: Partial<Record<HouseBot, Standing>> = {}
  for (const row of rows) {
    if (row.bot !== 'midas' && row.bot !== 'nyx') continue
    const hands = Number(row.hands)
    const net = Number(row.net_big_blinds)
    if (hands > 0 && Number.isFinite(net)) found[row.bot] = { hands, net }
  }
  return found
}

const figure = (value: number) =>
  (Math.round(value * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 })

/** A result with its sign, in big blinds: +12.5 bb, −3 bb, 0 bb. */
export function signedBlinds(value: number): string {
  const rounded = Math.round(value * 10) / 10
  if (rounded === 0) return '0 bb'
  return `${rounded > 0 ? '+' : '−'}${figure(Math.abs(rounded))} bb`
}

const hands = (count: number) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? 'hand' : 'hands'}`

/** What you have won from one of them or lost to it, said outright. */
export function standingLine(bot: HouseBot, standing: Standing | undefined): string {
  const name = BOT_NAME[bot]
  if (standing === undefined) return `You have not played ${name} yet.`
  const rounded = Math.round(standing.net * 10) / 10
  const over = `over ${hands(standing.hands)}`
  if (rounded === 0) return `You and ${name} are level ${over}.`
  return rounded > 0
    ? `You are up ${figure(rounded)} big blinds against ${name} ${over}.`
    : `You have lost ${figure(-rounded)} big blinds to ${name} ${over}.`
}

/** The bot's own side of it, against everybody. */
export function houseLine(board: BoardBot): string {
  const name = BOT_NAME[board.bot]
  if (board.people === 0) return `Nobody has played ${name} yet.`
  const people = `${board.people.toLocaleString('en-GB')} ${board.people === 1 ? 'player' : 'players'}`
  const rounded = Math.round(board.net * 10) / 10
  const side =
    rounded === 0
      ? 'level'
      : `${rounded > 0 ? 'up' : 'down'} ${figure(Math.abs(rounded))} big blinds`
  return `${name} is ${side} against ${people}, over ${hands(board.hands)}.`
}
