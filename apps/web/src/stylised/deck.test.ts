import { expect, it } from 'vitest'
import { PIPS } from './deck'
import { parse } from './pieces'

it('prints as many pips on a number as the number says, however a ten is written', () => {
  for (const code of ['2h', '3s', '4d', '5c', '6h', '7s', '8d', '9c', 'Th', '10h']) {
    const count = Number(code.slice(0, -1).replace('T', '10'))
    expect(PIPS[parse(code).rank]?.length, code).toBe(count)
  }
})
