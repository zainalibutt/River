import { initials } from '@/components/table-2d/table-2d'
import { faceOf } from '@/lib/seat-cast'

/** Who is speaking: the face they have at the table, or their initials where they have none there. */
export function ChatFace({ playerId, name }: { playerId: string; name: string | null }) {
  const face = faceOf(playerId)
  return face === null ? (
    initials(name)
  ) : (
    <img src={`/flat/${face}.webp`} width={192} height={192} alt="" draggable={false} />
  )
}
