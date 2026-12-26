/** Chinese, Japanese and Korean characters are as wide as the font size. */
export const isFullWidth = (character: string) =>
  character.codePointAt(0)! > 0x2e80;

/** Marks around names from right to left (see bidi.ts). */
export const isInvisible = (character: string) =>
  /[\u2066-\u2069]/.test(character);
