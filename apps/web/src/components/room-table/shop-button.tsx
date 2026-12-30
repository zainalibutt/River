import { useRoomOffer } from '@/components/room-table/room-link'
import { rememberDressing } from '@/lib/dressing-seen'

/** The shop by its own name, where the room has one. The hanger on the portrait goes to the same place. */
export function ShopButton() {
  const room = useRoomOffer()
  if (room === null) return null
  return (
    <button
      type="button"
      className="lobby-toggle-button"
      onClick={() => {
        rememberDressing()
        room.openLook()
      }}
    >
      <span className="cased">SHOP</span>
    </button>
  )
}
