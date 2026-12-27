/**
 * The table's sound: sixteen short effects, played on the moments the table already draws.
 *
 * The effects were synthesised and gated weeks ago and nothing ever played them. They load
 * on the first press or key, because a browser will not start audio before a person has
 * touched the page, and they are small enough - about 160KB together - to fetch in one go.
 * A player's choice to mute is kept in this browser; losing it costs a click, not a hand.
 */

export type SoundEffect =
  | 'card_deal'
  | 'card_flip'
  | 'card_slide'
  | 'chip_place'
  | 'chip_push'
  | 'chip_stack'
  | 'pot_push'
  | 'turn_alert'
  | 'ui_click'
  | 'ui_hover'
  | 'wheel_tick'
  | 'card_peek'
  | 'chip_bet'
  | 'check_tap'
  | 'showdown_hush'
  | 'win_chime'

const EFFECTS: readonly SoundEffect[] = [
  'card_deal',
  'card_flip',
  'card_slide',
  'chip_place',
  'chip_push',
  'chip_stack',
  'pot_push',
  'turn_alert',
  'ui_click',
  'ui_hover',
  'wheel_tick',
  'card_peek',
  'chip_bet',
  'check_tap',
  'showdown_hush',
  'win_chime',
]

/** How loud each effect sits against the others, before the master level. */
const LEVEL: Record<SoundEffect, number> = {
  card_deal: 0.5,
  card_flip: 0.55,
  card_slide: 0.45,
  chip_place: 0.7,
  chip_push: 0.65,
  chip_stack: 0.5,
  pot_push: 0.75,
  turn_alert: 0.6,
  ui_click: 0.3,
  // A touch over a click: it was a fifth of one, and nobody could hear it.
  ui_hover: 0.4,
  wheel_tick: 0.4,
  card_peek: 0.4,
  chip_bet: 0.75,
  check_tap: 0.6,
  // Under the table, not over it: the hush is felt and the chime sits beneath the chips.
  showdown_hush: 0.45,
  win_chime: 0.42,
}

/** The same effect twice within this many milliseconds plays once: a flop is not a crackle. */
const REPEAT_GAP_MS = 40

/**
 * Effects allowed to come faster than that.
 *
 * A pointer crossing the action menu passes over three buttons in a few hundred
 * milliseconds and should sound like it did; the wheel puts out a notch every
 * few pixels. Both are quiet enough that a run of them is texture rather than noise.
 */
const GAP_MS: Partial<Record<SoundEffect, number>> = {
  ui_hover: 16,
  wheel_tick: 18,
}

const MUTED_KEY = 'river:sound-muted'
const FIRST_CLICK_WINDOW_MS = 120

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    return false
  }
}

class TableSound {
  private context: AudioContext | null = null
  private readonly buffers = new Map<SoundEffect, AudioBuffer>()
  private master: GainNode | null = null
  /** What a room's own sound goes through on its way to the master. */
  private house: GainNode | null = null
  private muted: boolean | null = null
  private pendingClick: { expires: number; volume: number } | null = null
  private readonly lastPlayed = new Map<SoundEffect, number>()
  private readonly listeners = new Set<(muted: boolean) => void>()

  isMuted(): boolean {
    if (this.muted === null) this.muted = typeof window === 'undefined' ? false : readMuted()
    return this.muted
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) this.pendingClick = null
    try {
      window.localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
    } catch {
      // Storage unavailable: the choice holds for this visit.
    }
    if (this.master !== null) this.master.gain.value = muted ? 0 : 1
    for (const listener of this.listeners) listener(muted)
  }

  subscribe(listener: (muted: boolean) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Start audio on a person's first press or key; the browser allows nothing sooner. */
  unlock(): void {
    if (typeof window === 'undefined') return
    if (this.context === null) {
      const Context = window.AudioContext
      if (Context === undefined) return
      this.context = new Context()
      this.master = this.context.createGain()
      this.master.gain.value = this.isMuted() ? 0 : 1
      this.master.connect(this.context.destination)
      void this.load(this.context)
    }
    if (this.context.state === 'suspended') void this.context.resume()
  }

  private async load(context: AudioContext): Promise<void> {
    await Promise.all(
      EFFECTS.map(async (effect) => {
        try {
          const response = await fetch(`/audio/${effect}.wav`)
          if (!response.ok) return
          this.buffers.set(effect, await context.decodeAudioData(await response.arrayBuffer()))
          if (effect === 'ui_click') {
            const pending = this.pendingClick
            this.pendingClick = null
            if (
              pending !== null &&
              performance.now() <= pending.expires &&
              context.state === 'running' &&
              (typeof document === 'undefined' || document.visibilityState !== 'hidden')
            )
              this.play(effect, pending.volume)
          }
        } catch {
          // A missing effect is silence, not an error the table should show.
        }
      }),
    )
  }

  /**
   * Where a room may send sound of its own, once a person has let audio start: it goes through
   * the same master level, so muting the table mutes it too. A tab nobody is looking at stops drawing
   * its room, so the room is shut off here and not by anything that waits for a picture.
   */
  output(): { context: AudioContext; master: GainNode } | null {
    if (this.context === null || this.master === null) return null
    if (this.house === null) {
      const { context } = this
      const house = context.createGain()
      this.house = house
      house.connect(this.master)
      if (typeof document !== 'undefined') {
        const away = () => document.visibilityState === 'hidden'
        if (away()) house.gain.value = 0
        document.addEventListener('visibilitychange', () => {
          house.gain.cancelScheduledValues(context.currentTime)
          house.gain.setTargetAtTime(away() ? 0 : 1, context.currentTime, away() ? 0.015 : 0.2)
        })
      }
    }
    return { context: this.context, master: this.house }
  }

  /**
   * Play an effect, a touch varied in pitch so a run of the same one does not machine-gun. A room with
   * walls of its own may have it sent `through` them; whatever that is still ends at the master.
   */
  play(effect: SoundEffect, volume = 1, through?: AudioNode): void {
    const context = this.context
    const buffer = this.buffers.get(effect)
    if (context === null || this.master === null || this.isMuted()) return
    if (buffer === undefined) {
      if (effect === 'ui_click')
        this.pendingClick = { expires: performance.now() + FIRST_CLICK_WINDOW_MS, volume }
      return
    }
    const at = context.currentTime * 1000
    const last = this.lastPlayed.get(effect) ?? Number.NEGATIVE_INFINITY
    if (at - last < (GAP_MS[effect] ?? REPEAT_GAP_MS)) return
    this.lastPlayed.set(effect, at)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = 0.96 + Math.random() * 0.08
    const gain = context.createGain()
    gain.gain.value = LEVEL[effect] * Math.max(0, Math.min(1, volume))
    source.connect(gain)
    gain.connect(through ?? this.master)
    source.start()
  }
}

export const tableSound = new TableSound()
