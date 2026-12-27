import { useSyncExternalStore } from 'react'

/**
 * What the room itself has to offer the controls over it, while it is up: the dressing
 * compartment, and music. The room says what it has and the controls show it where it
 * belongs, so neither draws the other's buttons. With no such room there is nothing here,
 * and nothing is shown.
 */
export interface RoomOffer {
  /** Goes to the dressing compartment. */
  openLook: () => void
  /** Comes back from it, wearing what is on. */
  closeLook: () => void
  /** Where in the dressing compartment the hand is kept, while somebody is in there. */
  handSlot: HTMLElement | null
  music: boolean
  setMusic: (on: boolean) => void
}

let offer: RoomOffer | null = null
const listeners = new Set<() => void>()

export function offerRoom(next: RoomOffer | null): void {
  offer = next
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useRoomOffer(): RoomOffer | null {
  return useSyncExternalStore(
    subscribe,
    () => offer,
    () => null,
  )
}
