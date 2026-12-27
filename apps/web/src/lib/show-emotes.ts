/** Whether this browser shows what the other players do at the table. */
export const EMOTES_CHANGED = 'river:show-emotes'
const KEY = 'river-show-emotes'

export function showsEmotes(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'no'
  } catch {
    return true
  }
}

export function showEmotes(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? 'yes' : 'no')
  } catch {
    // Storage itself is blocked: there is nowhere to keep it.
  }
  window.dispatchEvent(new Event(EMOTES_CHANGED))
}
