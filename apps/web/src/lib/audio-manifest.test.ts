import { readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import manifest from '../../public/audio/manifest.json'

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url))

describe('the record of where the carriage and intro sounds came from', () => {
  const entries = [...manifest.effects, ...manifest.music]

  it.each(['carriage', 'intro'])('has every one in %s, with its licence', (folder) => {
    const shipped = readdirSync(`${PUBLIC}audio/${folder}`).map((file) =>
      file.replace(/\.\w+$/, ''),
    )
    for (const name of new Set(shipped)) {
      const entry = entries.find(({ file }) => file === `audio/${folder}/${name}.m4a`)
      expect(entry, name).toMatchObject({
        licence: expect.stringMatching(/./),
        attribution: expect.stringMatching(/./),
      })
    }
  })

  it('names files that are there, at the size it says, once each', () => {
    for (const { file, bytes } of manifest.effects) {
      expect(statSync(PUBLIC + file).size, file).toBe(bytes)
    }
    for (const { file } of manifest.music) expect(statSync(PUBLIC + file).size).toBeGreaterThan(0)
    expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length)
  })
})
