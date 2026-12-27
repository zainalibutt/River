import { afterEach, describe, expect, it, vi } from 'vitest'

describe('a tab that nobody is looking at', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })
  it('has the whole room silent without waiting for a picture, and back when they are', async () => {
    const heard: string[] = []
    const gain = () => ({
      gain: {
        value: 1,
        setTargetAtTime(to: number) {
          this.value = to
        },
        cancelScheduledValues: () => {},
      },
      connect: () => {},
    })
    const page = {
      visibilityState: 'visible',
      told: [] as (() => void)[],
      addEventListener: (kind: string, tell: () => void) => {
        heard.push(kind)
        page.told.push(tell)
      },
    }
    class AudioContext {
      state = 'running'
      currentTime = 1
      destination = {}
      createGain = gain
      resume = () => {}
    }
    vi.stubGlobal('document', page)
    vi.stubGlobal('window', { AudioContext, localStorage: { getItem: () => null } })
    vi.stubGlobal('fetch', async () => ({ ok: false }))
    const { tableSound } = await import('@/lib/table-sound')
    tableSound.unlock()
    const way = tableSound.output()?.master.gain
    expect(way?.value).toBe(1)
    page.visibilityState = 'hidden'
    for (const tell of page.told) tell()
    expect(way?.value).toBe(0)
    page.visibilityState = 'visible'
    for (const tell of page.told) tell()
    expect(way?.value).toBe(1)
    expect(tableSound.output()?.master.gain).toBe(way)
    expect(heard).toEqual(['visibilitychange'])
  })
})
