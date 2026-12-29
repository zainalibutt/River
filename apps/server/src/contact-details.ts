/**
 * Whether a line of chat carries a way to reach somebody away from the table: a
 * link, an email address or a phone number.
 *
 * Refused at open tables, where people do not know each other and some of them are
 * children. Chips are talked about in numbers, so a number has to be as long as a
 * phone's, and written as one, to count.
 */
export function hasContactDetails(text: string): boolean {
  return LINK.test(text) || EMAIL.test(text) || PHONE.test(text)
}

const LINK =
  /https?:|www\.|\b[a-z0-9-]{2,}\.(?:com|net|org|uk|co|io|gg|me|tv|app|xyz|info|link|ly|ru)\b/i
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
/** Ten digits or more from a plus or a nought, however they are spaced. Commas are for chips. */
const PHONE = /(?<![\d,.])(?:\+|0)(?:[\s().-]*\d){9,}/
