// Average width of a letter in the bold condensed display font, as a part of
// the font size. Measured with long titles, slightly too wide on purpose.
const NARROW = /[iljtfrI1.,'’!|() -]/;
const WIDE = /[mwMW@%&]/;
const isFullWidth = (character: string) => character.codePointAt(0)! > 0x2e80;

/** Marks around names from right to left (see services/bidi.ts). */
const INVISIBLE = /[\u2066-\u2069]/;
// The display font does not have these, and the others are not condensed.
const OTHER_SCRIPT = /[^\p{Script=Latin}\p{Script=Common}]|(?![0-9])\p{Nd}/u;

function letterWidth(character: string) {
  if (INVISIBLE.test(character)) {
    return 0;
  }
  if (isFullWidth(character)) {
    return 1;
  }
  if (OTHER_SCRIPT.test(character)) {
    return 0.66;
  }
  if (NARROW.test(character)) {
    return 0.27;
  }
  if (WIDE.test(character)) {
    return 0.72;
  }
  const isCapital =
    character === character.toUpperCase() &&
    character !== character.toLowerCase();
  return isCapital ? 0.56 : 0.48;
}

const textWidth = (text: string) =>
  [...text].reduce((sum, character) => sum + letterWidth(character), 0);

function countLines(words: number[], size: number, width: number) {
  let lines = 1;
  let used = 0;
  for (const word of words) {
    const needed = word * size;
    if (used > 0 && used + 0.24 * size + needed > width) {
      lines += 1;
      used = needed;
    } else {
      used += (used > 0 ? 0.24 * size : 0) + needed;
    }
  }
  return lines;
}

interface Box {
  /** Width and height of the box, and the limits of the size, in stage units. */
  width: number;
  height: number;
  max: number;
  min?: number;
  lineHeight?: number;
}

/**
 * The largest font size with which a text fits into a box. Calculated and not
 * measured, so that it is right in the first frame and in an exported image.
 */
export function fitText(
  text: string,
  { width, height, max, min = 5, lineHeight = 0.92 }: Box,
) {
  const words = text.split(/\s+/).map(textWidth);
  const longest = Math.max(...words);
  for (let size = max; size > min; size -= 0.5) {
    if (
      longest * size <= width &&
      countLines(words, size, width) * size * lineHeight <= height
    ) {
      return size;
    }
  }
  return min;
}
