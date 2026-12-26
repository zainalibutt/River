import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each([
  { name: 'development, old two', build: 'development', old: true, open: false, is: true },
  { name: 'production, old two only', build: 'production', old: true, open: false, is: false },
  { name: 'production, all three', build: 'production', old: true, open: true, is: true },
  { name: 'production, new one only', build: 'production', old: false, open: true, is: false },
])('offers the 3D table in $name: $is', async ({ build, old, open, is }) => {
  vi.stubEnv('NODE_ENV', build)
  vi.stubEnv('NEXT_PUBLIC_RIVER_3D', old ? 'on' : undefined)
  vi.stubEnv('NEXT_PUBLIC_RIVER_3D_ROOM', old ? 'train' : undefined)
  vi.stubEnv('NEXT_PUBLIC_RIVER_3D_PUBLIC', open ? 'on' : undefined)
  vi.resetModules()
  const { THREE_D, TRAIN_ROOM } = await import('./three-d')
  const { TABLE_VIEW_CHOICE } = await import('./table-view')
  expect([THREE_D, TRAIN_ROOM, TABLE_VIEW_CHOICE]).toEqual([is, is, is])
})
