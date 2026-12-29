/** One of six colours of enamel, always the same one for the same person. */
export const enamelOf = (playerId: string) =>
  [...playerId].reduce((sum, letter) => (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973, 7) % 6
