import { denominations } from '@river/engine'

export interface Column {
  value: number
  count: number
}

/** A column taller than this is hard to count at a glance, so it becomes two. */
export const TALLEST = 20

/**
 * An amount as the chips somebody would really have in front of them.
 *
 * The fewest chips that make a stack look like nobody sat down with it, so big chips are
 * changed for smaller ones until there are about `want` of them. Every change is for exactly
 * what the chip was worth: what is drawn is always worth what is owed, whatever the amount.
 */
export function handful(amount: number, want: number): Column[] {
  const values = denominations()
    .map((d) => d.value)
    .sort((a, b) => b - a)
  const counts = new Map<number, number>()
  const put = (value: number, count: number) => counts.set(value, (counts.get(value) ?? 0) + count)
  const fewest = (sum: number, from: number) => {
    let left = sum
    for (const value of values.slice(from)) {
      const count = Math.floor(left / value)
      if (count > 0) put(value, count)
      left -= count * value
    }
  }
  fewest(Math.max(0, Math.floor(amount)), 0)
  const total = () => [...counts.values()].reduce((a, b) => a + b, 0)
  for (let i = 0; i < values.length - 1; i++) {
    const value = values[i] as number
    const next = values[i + 1] as number
    // Keep most of the big ones: a stack should still say how deep it is.
    let spare = Math.ceil((counts.get(value) ?? 0) / 2)
    while (spare > 0 && total() + Math.floor(value / next) - 1 <= want) {
      put(value, -1)
      fewest(value, i + 1)
      spare--
    }
  }
  const columns: Column[] = []
  for (const value of values) {
    for (let left = counts.get(value) ?? 0; left > 0; left -= TALLEST)
      columns.push({ value, count: Math.min(TALLEST, left) })
  }
  return columns
}
