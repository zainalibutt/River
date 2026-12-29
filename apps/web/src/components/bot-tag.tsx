import { isHousePlayer } from '@/lib/house-player'

/** Said of everybody who is not a person, wherever they are named. */
export function BotTag({ playerId }: { playerId: string | null | undefined }) {
  return isHousePlayer(playerId) ? <span className="bot-tag">Bot</span> : null
}
