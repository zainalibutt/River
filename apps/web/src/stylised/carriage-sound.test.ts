import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { tableSound } from '@/lib/table-sound'
import { room } from './acoustics'

vi.mock('./acoustics', () => ({ room: vi.fn(() => ({ near: {} })) }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.resetModules()
})

function output() {
  const start = vi.fn()
  const stop = vi.fn()
  const node = () => ({
    connect: (to: AudioNode) => to,
    gain: { setTargetAtTime: vi.fn() },
    pan: {},
    start,
    stop,
  })
  const context = {
    state: 'running',
    currentTime: 1,
    createBufferSource: node,
    createGain: node,
    createStereoPanner: node,
    decodeAudioData: async () => ({}),
    createBuffer: () => ({ copyToChannel: () => {} }),
  } as unknown as AudioContext
  const master = {} as GainNode
  vi.spyOn(tableSound, 'output').mockReturnValue({ context, master })
  const muted = vi.spyOn(tableSound, 'isMuted').mockReturnValue(false)
  return { context, master, muted, start, stop }
}

describe('small sounds in the carriage', () => {
  it('asks only on use, shares a read and has both formats for every call', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(new ArrayBuffer(1)))
    vi.stubGlobal('fetch', fetch)
    const { carriage } = await import('./carriage-sound')
    const { context, master, muted, start, stop } = output()
    expect(fetch).not.toHaveBeenCalled()
    muted.mockReturnValue(true)
    for (const play of Object.values(carriage)) play()
    expect(fetch).not.toHaveBeenCalled()
    muted.mockReturnValue(false)
    const end = carriage.watchTick(-0.4)
    carriage.watchTick(-0.4)?.()
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1))
    expect(room).toHaveBeenCalledWith(context, master)
    end?.()
    expect(stop).toHaveBeenCalledOnce()
    for (const play of Object.values(carriage)) play()
    const urls = new Set(fetch.mock.calls.map(([url]) => url))
    // The glass and the revolver are worked out here, and are in no file.
    const made = new Set(['clink', 'ratchet', 'hammer', 'down', 'ember', 'laid'])
    expect(urls.size).toBe(Object.keys(carriage).filter((name) => !made.has(name)).length)
    let total = 0
    for (const url of urls) {
      expect(url).toMatch(/^\/audio\/carriage\/[a-z-]+\.(ogg|m4a)$/)
      for (const kind of ['ogg', 'm4a']) {
        const bytes = readFileSync(
          path.join(__dirname, '../../public', url.replace(/\.[^.]+$/, `.${kind}`)),
        )
        expect(bytes.toString('ascii', kind === 'ogg' ? 0 : 4, kind === 'ogg' ? 4 : 8)).toBe(
          kind === 'ogg' ? 'OggS' : 'ftyp',
        )
        total += bytes.length
      }
    }
    expect(total).toBeLessThan(600000)
    muted.mockReturnValue(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(start).toHaveBeenCalledTimes(1)
  })
})
