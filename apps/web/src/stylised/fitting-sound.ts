/** The small sounds of the dressing compartment. All of it goes through the table's own sound, and is muted with it. */

import { tableSound } from '@/lib/table-sound'
import { carriage } from './carriage-sound'
import { sound, type Voice } from './voices'

let seed = 1
let drawers = 0
let catches = 0
let fittings = 0
function made(voice: Voice, volume: number, length = 0.1, pan = 0.25): void {
  const out = tableSound.output()
  if (out === null || tableSound.isMuted() || out.context.state !== 'running') return
  seed = (seed * 7 + 3) % 97
  sound(out.context, out.master, voice, out.context.currentTime + 0.005, {
    volume,
    pan,
    length,
    seed,
  })
}

export const hear = {
  /** A wheel going over a notch. */
  notch: () => tableSound.play('wheel_tick', 0.5),
  /** A hanger's hook over a join in the rail, and the cloth on it coming after. */
  hanger: () => made('click', 0.028),
  cloth: () => {
    if (++fittings % 9 === 0) carriage.wave(0.25)
    else made('cloth', 0.05, 0.42)
  },
  /** A cutting going past a thumb. */
  cutting: () => made('flick', 0.045),
  /** Something small taken up off velvet, or put back on it. */
  lift: () => made('whisk', 0.03, 0.12),
  down: () => made('land', 0.07),
  /** A drawer, a card and a catch. */
  drawer: () => {
    drawers++
    if (drawers % 12 === 6) carriage.drawerOpen(0.25)
    else if (drawers % 12 === 0) carriage.drawerShut(0.25)
    else made('knock', 0.05)
  },
  card: () => made('glide', 0.09, 0.26),
  over: () => tableSound.play('ui_hover', 0.35),
  catch: () => {
    if (++catches % 8 === 0) carriage.pressMain(0.25)
    else tableSound.play('ui_click', 0.7)
  },
  /** The coin, each time it goes over. */
  coin: () => made('click', 0.02, 0.1, -0.1),
}

/** A browser will not start sound until somebody has touched the page: the first touch in here will do. */
export const wake = () => tableSound.unlock()
