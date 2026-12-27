import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const imported = vi.hoisted(() => ({ rooms: 0 }))
vi.mock('@/stylised/loading-screen', () => ({}))
vi.mock('@/components/river-venue', () => ({}))
vi.mock('@/stylised/venue', () => {
  imported.rooms++
  return {}
})

/** A page with 3D chosen on it, left alone for a minute. Says what was asked for, in order. */
async function ahead({
  offered = true,
  saves = false,
  matches = '',
  size = [1440, 900],
  leavesAfter = 60_000,
} = {}) {
  vi.stubEnv('NEXT_PUBLIC_RIVER_3D', offered ? 'on' : undefined)
  vi.stubEnv('NEXT_PUBLIC_RIVER_3D_ROOM', offered ? 'train' : undefined)
  const asked: string[] = []
  vi.stubGlobal('navigator', { connection: { saveData: saves } })
  vi.stubGlobal('window', {
    innerWidth: size[0],
    innerHeight: size[1],
    matchMedia: (query: string) => ({ matches: matches !== '' && query.includes(matches) }),
    setTimeout,
    clearTimeout,
  })
  vi.stubGlobal('fetch', async (file: string) => {
    asked.push(file)
    return { arrayBuffer: async () => new ArrayBuffer(0) }
  })
  const { fetchTrainAhead } = await import('./night-train')
  const stop = fetchTrainAhead()
  await vi.advanceTimersByTimeAsync(leavesAfter)
  stop()
  await vi.advanceTimersByTimeAsync(60_000)
  await vi.dynamicImportSettled()
  await vi.advanceTimersByTimeAsync(0)
  return asked
}

describe('what is fetched ahead for the train', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    imported.rooms = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('is the train first, and then the room and whoever is always in it', async () => {
    const { TRAIN_FILES, REGULARS } = await import('./night-train')
    const { STYLISED_CAST } = await import('@/stylised/cast')
    vi.resetModules()
    const asked = await ahead()
    expect(asked.slice(0, 2)).toEqual(Object.values(TRAIN_FILES))
    expect(imported.rooms).toBe(1)
    // Under the very names the room will ask for, or they are fetched twice.
    expect(asked.slice(2)).toEqual(REGULARS.map((id) => STYLISED_CAST[id].asset))
  })

  it.each([
    ['it is not offered', { offered: false }],
    ['the connection is to be spared', { saves: true }],
    ['the window is narrow', { matches: 'max-width' }],
    ['the table would be the phone one', { size: [390, 844] }],
    ['the table would be the phone one, on a tablet held upright', { size: [1000, 1300] }],
    ['motion is to be kept down', { matches: 'reduced-motion' }],
    ['the page is left before it settles', { leavesAfter: 2000 }],
  ])('is nothing where %s', async (_, page) => {
    expect(await ahead(page)).toEqual([])
    expect(imported.rooms).toBe(0)
  })
})
