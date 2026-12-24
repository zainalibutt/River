/** Whether this browser has been shown where the dressing room is. Told once, and never nagged. */
const KEY = 'river:dressing-seen'

export function dressingSeen(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    // Without somewhere to remember it, it would be told at every table.
    return true
  }
}

export function rememberDressing(): void {
  try {
    window.localStorage.setItem(KEY, '1')
  } catch {
    // Nothing to be done, and nothing lost.
  }
}
