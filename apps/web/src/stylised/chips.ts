export interface Column {
  value: number
  count: number
}

/** A column taller than this is hard to count at a glance, so it becomes two. */
export const TALLEST = 20

/** How many small ones make a big one. */
export const CHANGE_FOR = 10
/** At most this many big ones would stand for every chip at the table. */
const MOST = 40
/** The values a small one may have, up from one: 1, 2, 5, 10, 20, 50 and so on. */
const STEPS = [2, 2.5, 2] as const
/** A stack of up to this many small ones is all small ones; and the most that the chips over that ever add. */
const [PLAIN, DEEP] = [24, 50] as const

export interface Worth {
  small: number
  big: number
}
/**
 * What the two chips are worth at this table. There are only two, a big and a small, and each is worth
 * one thing from the first hand's bet to the last: whatever is in play altogether settles what.
 */
export function worthAt(inPlay: number): Worth {
  let small = 1
  for (let i = 0; small * CHANGE_FOR * MOST < inPlay; i++) small *= STEPS[i % 3] ?? 2
  return { small, big: small * CHANGE_FOR }
}

/** How each is drawn: how wide beside the big one, and its colour. The odd one is what does not come out even. */
export const CHIPS = {
  big: { wide: 1, colour: '7c1a2b' },
  small: { wide: 0.68, colour: 'd9c8a2' },
  odd: { wide: 0.68, colour: 'b98d4a' },
} as const
export const kindOf = (value: number, { big, small }: Worth): keyof typeof CHIPS =>
  value === big ? 'big' : value === small ? 'small' : 'odd'

/**
 * An amount as the chips somebody would really have in front of them, so that who has more can be seen
 * across the table. A short stack is a few small ones and nothing else. A deeper one is taller, and
 * changes some up for big ones; the deepest is a wall of them. A single odd chip is for exactly whatever
 * is left over. What is drawn is always worth what is owed, whatever the amount.
 */
export function handful(amount: number, inPlay = amount): Column[] {
  const whole = Math.max(0, Math.floor(amount))
  const { big, small } = worthAt(Math.max(whole, inPlay))
  const all = Math.floor(whole / small)
  const odd = whole - all * small
  const over = Math.max(0, all - PLAIN)
  const shows = PLAIN + DEEP * (1 - Math.exp(-over / 130))
  const bigs = Math.min(Math.floor(all / CHANGE_FOR), Math.ceil(Math.max(0, all - shows) / (CHANGE_FOR - 1))) // biome-ignore format: one sum
  const smalls = all - bigs * CHANGE_FOR
  const columns: Column[] = []
  for (const [value, count] of [[big, bigs], [small, smalls]] as const) // biome-ignore format: a pair
    for (let left = count; left > 0; left -= TALLEST)
      columns.push({ value, count: Math.min(TALLEST, left) })
  if (odd > 0) columns.push({ value: odd, count: 1 })
  return columns
}
