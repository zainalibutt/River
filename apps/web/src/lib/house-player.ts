/** One of the house's players, who has no account: the server gives every one of them this prefix. */
export function isHousePlayer(playerId: string | null | undefined): boolean {
  return playerId?.startsWith('bot:') ?? false
}
