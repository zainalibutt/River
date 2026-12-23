export interface Column {
  value: number
  count: number
}

/** A column taller than this is hard to count at a glance, so it becomes two. */
export const TALLEST = 20

/** How many small ones make a big one. */
export const CHANGE_FOR = 10
/** At most this many big ones would stand for every chip at the table. */
const MOST = 80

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
  for (let step = 5; small * CHANGE_FOR * MOST < inPlay; step = step === 5 ? 2 : 5) small *= step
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
 * An amount as the chips somebody would really have in front of them: big ones, change for up to a third of
 * those, so that a stack looks played with, and a single odd chip for exactly whatever is left over. What is drawn
 * is always worth what is owed, whatever the amount.
 */
export function handful(amount: number, inPlay = amount): Column[] {
  const whole = Math.max(0, Math.floor(amount))
  const { big, small } = worthAt(Math.max(whole, inPlay))
  let bigs = Math.floor(whole / big)
  let smalls = Math.floor((whole - bigs * big) / small)
  const odd = whole - bigs * big - smalls * small
  // Somebody with the whole table's money looks it.
  const want = 24 + 50 * (whole / Math.max(1, whole, inPlay))
  for (let spare = Math.floor(bigs / 3); spare > 0; spare--) {
    if (bigs + smalls + CHANGE_FOR - 1 > want) break
    bigs--
    smalls += CHANGE_FOR
  }
  const columns: Column[] = []
  for (const [value, count] of [[big, bigs], [small, smalls]] as const) // biome-ignore format: a pair
    for (let left = count; left > 0; left -= TALLEST)
      columns.push({ value, count: Math.min(TALLEST, left) })
  if (odd > 0) columns.push({ value: odd, count: 1 })
  return columns
}
