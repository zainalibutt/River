import { describe, expect, it } from 'vitest'
import { cuesFor, deciding, HOMEWARD, shotAt } from './director'
import { lightsUp } from './secret'
import { type Act, arrange, DEMO_HAND, HERO } from './stage'

/** The furthest the camera goes in a sixtieth of a second when each act is only known from its own moment. */
function jolts(hand: readonly Act[]): { step: number; at: number } {
  const acts = [...hand].sort((a, b) => a.at - b.at)
  let known: Act[] = []
  let [cues, calm] = [cuesFor(known), deciding(known)]
  let was: number[] | null = null
  let worst = { step: 0, at: 0 }
  for (let t = 0; t < (acts.at(-1)?.at ?? 0) + 8; t += 1 / 60) {
    const now = acts.filter((act) => act.at <= t)
    if (now.length !== known.length) {
      known = now
      ;[cues, calm] = [cuesFor(known), deciding(known)]
    }
    const shot = shotAt(cues, t, false, calm)
    const here = [...shot.at, ...shot.aim, shot.fov / 20]
    const step = was === null ? 0 : Math.hypot(...here.map((x, i) => x - (was?.[i] ?? 0)))
    if (step > worst.step) worst = { step, at: t }
    was = here
  }
  return worst
}

describe('a hand told as it happens', () => {
  arrange(5)
  const flop = DEMO_HAND.find((act) => act.kind === 'board') as Act
  const push = DEMO_HAND.find((act) => act.kind === 'allin') as Act
  const river = DEMO_HAND.findLast((act) => act.kind === 'board') as Act
  const upTo = (at: number) => DEMO_HAND.filter((act) => act.at <= at)
  const turn = (at: number): Act => ({ at, kind: 'turn', seat: HERO })

  it('never cuts, whatever comes in the middle of a shot', () => {
    expect(jolts(DEMO_HAND).step).toBeLessThan(0.12)
    for (const wait of [0.2, 0.8, 1.6, 2.4, 3.6]) {
      for (const from of [flop, push])
        expect(jolts([...upTo(from.at), turn(from.at + wait)]).step, `turn ${wait}`).toBeLessThan(
          0.12,
        )
      const card: Act = { ...river, at: push.at + wait + 1 }
      expect(jolts([...upTo(push.at), card]).step, `card ${wait}`).toBeLessThan(0.12)
    }
  })

  it('waits for hands shown one after another, and for whoever is paid', () => {
    const shown = DEMO_HAND.filter((act) => act.kind === 'reveal')
    const paid = DEMO_HAND.find((act) => act.kind === 'win') as Act
    const late = [
      ...DEMO_HAND.filter((act) => act.kind !== 'reveal' && act.kind !== 'win'),
      ...shown.map((act, i) => ({ ...act, at: river.at + 4 + i * 3 })),
      { ...paid, at: river.at + 6 + shown.length * 3 },
    ]
    expect(jolts(late).step).toBeLessThan(0.12)
  })

  it('keeps the room lit while the viewer decides, whatever is outside', () => {
    expect(lightsUp([[10, 20]], 9)).toBe(1)
    for (let t = 10 + HOMEWARD; t <= 20; t += 0.5) expect(lightsUp([[10, 20]], t)).toBe(0)
    expect(lightsUp([[10, 20]], 22)).toBe(1)
  })
})
