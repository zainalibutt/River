/**
 * What somebody meant by the figure they typed, in chips: 1,500 and 1500 and 1.5k alike.
 * With amounts shown in big blinds a bare figure is that many of them. Null when it is not
 * a figure at all.
 */
export function typedAmount(text: string, bigBlind: number | null): number | null {
  const said = /^(\d+(?:\.\d*)?|\.\d+)\s*(k|m|bb)?$/i.exec(text.replace(/[,\s]/g, ''))
  if (said === null) return null
  const figure = Number(said[1])
  const unit = said[2]?.toLowerCase()
  const each = unit === 'k' ? 1_000 : unit === 'm' ? 1_000_000 : (bigBlind ?? 1)
  if (unit === 'bb' && bigBlind === null) return null
  const chips = Math.round(figure * each)
  return Number.isSafeInteger(chips) && chips > 0 ? chips : null
}
