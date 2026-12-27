import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each(['development', 'production', 'test'])(
  'remembers a choice and an empty place in %s',
  async (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    const data = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
      },
    })
    const first = await import('./keepsakes')
    expect(first.keepsake()).toBe(mode === 'development' ? 'mirror' : null)
    expect(data.size).toBe(0)
    const changed = vi.fn()
    const off = first.onKeep(changed)
    first.keep('pocket-watch')
    first.keep('pocket-watch')
    expect(changed).toHaveBeenCalledTimes(1)
    off()
    vi.resetModules()
    const second = await import('./keepsakes')
    expect(second.keepsake()).toBe('pocket-watch')
    second.keep(null)
    vi.resetModules()
    expect((await import('./keepsakes')).keepsake()).toBeNull()
  },
)

it('allows a choice for this visit if storage is denied', async () => {
  vi.stubGlobal('window', {
    get localStorage() {
      throw new Error('Storage denied')
    },
  })
  const { keep, keepsake } = await import('./keepsakes')
  expect(keepsake()).toBeNull()
  keep('bourbon')
  expect(keepsake()).toBe('bourbon')
})
