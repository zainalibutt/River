import { describe, expect, it } from 'vitest'
import { readTableView, TABLE_VIEW_KEY, writeTableView } from './table-view'

function storage(held: Record<string, string> = {}) {
  return {
    held,
    getItem: (key: string) => held[key] ?? null,
    setItem: (key: string, value: string) => {
      held[key] = value
    },
  }
}

describe('the view a table opens in', () => {
  it('is flat until somebody chooses otherwise, and then what they chose', () => {
    const kept = storage()
    expect(readTableView(kept, true)).toBe('two')
    writeTableView(kept, 'three')
    expect(readTableView(kept, true)).toBe('three')
    writeTableView(kept, 'two')
    expect(readTableView(kept, true)).toBe('two')
  })

  it('is flat wherever the room is not offered, whatever was once chosen', () => {
    expect(readTableView(storage({ [TABLE_VIEW_KEY]: 'three' }), false)).toBe('two')
  })

  it('is flat for anything it does not know, or a browser that keeps nothing', () => {
    expect(readTableView(storage({ [TABLE_VIEW_KEY]: 'sideways' }), true)).toBe('two')
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readTableView(blocked, true)).toBe('two')
    expect(() => writeTableView(blocked, 'three')).not.toThrow()
  })
})
