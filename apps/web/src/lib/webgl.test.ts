import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readTableView, TABLE_VIEW_KEY } from './table-view'

type Canvas = () => Pick<HTMLCanvasElement, 'getContext'>

function canvas(context: unknown) {
  const getContext = vi.fn(() => {
    if (context instanceof Error) throw context
    return context
  })
  return { getContext, make: (() => ({ getContext })) as unknown as Canvas }
}

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('window', {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('whether the 3D room can be drawn here', () => {
  it('is asked once, and the context is given back', async () => {
    const { canDrawRoom } = await import('./webgl')
    const loseContext = vi.fn()
    const { getContext, make } = canvas({ getExtension: () => ({ loseContext }) })
    expect(canDrawRoom(true, make)).toBe(true)
    expect(canDrawRoom(true, make)).toBe(true)
    expect(getContext).toHaveBeenCalledTimes(1)
    expect(getContext).toHaveBeenCalledWith('webgl2')
    expect(loseContext).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['gives none', null],
    ['throws', new Error('no graphics')],
  ])('is no where the browser %s, and the remembered choice is kept', async (_, context) => {
    const { canDrawRoom } = await import('./webgl')
    const held: Record<string, string> = { [TABLE_VIEW_KEY]: 'three' }
    const storage = { getItem: (key: string) => held[key] ?? null }
    expect(readTableView(storage, canDrawRoom(true, canvas(context).make))).toBe('two')
    expect(held[TABLE_VIEW_KEY]).toBe('three')
  })

  it('is not asked at all where the build has no 3D room, or on the server', async () => {
    const { canDrawRoom } = await import('./webgl')
    const { getContext, make } = canvas({ getExtension: () => null })
    expect(canDrawRoom(false, make)).toBe(false)
    vi.stubGlobal('window', undefined)
    expect(canDrawRoom(true, make)).toBe(false)
    expect(getContext).not.toHaveBeenCalled()
  })

  it.each([true, false])('is drawn by the server as the build has it: %s', async (on) => {
    vi.stubEnv('NEXT_PUBLIC_RIVER_3D', on ? 'on' : 'off')
    const { useRoomOffered } = await import('./webgl')
    const Offered = () => createElement('i', null, String(useRoomOffered()))
    expect(renderToStaticMarkup(createElement(Offered))).toBe(`<i>${on}</i>`)
  })
})
