import { useSyncExternalStore } from 'react'
import { phoneWindow } from './phone-layout'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/** Whether the table would be the phone's here, which is always flat. Null until there is a window to ask. */
export function usePhoneViewport(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, phoneWindow, () => null)
}
