import {
  ArtistRole,
  EventArtist,
  EventStatus,
  ListedArtist,
  TicketStatus,
} from "../../database/schemas/radar";
import { removeDiacritics, uniqBy } from "../../tools/misc";

/**
 * Makes spellings of one name equal: "OG KEEMO" and "OG Keemo", "Mr. Hurley
 * und die Pulveraffen" and "Mr. Hurley & Die Pulveraffen". Only complete
 * names are compared, because short names are part of many others.
 */
export function nameKey(name: string) {
  const plain = removeDiacritics(name.normalize("NFKC"))
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/€/g, "e")
    .replace(/\s(?:&|\+|und|and)\s/g, " and ")
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}]/gu, "");
  // Some names have only symbols, for example "!!!".
  return plain || name.trim().toLowerCase();
}

// What promoters add to the title when something changes. German and English.
const NOTES: { pattern: RegExp; status?: EventStatus; soldOut?: true }[] = [
  { pattern: /\b(?:abgesagt|f[aä]llt aus|cancell?ed)\b/i, status: "cancelled" },
  { pattern: /\b(?:verschoben|postponed)\b/i, status: "postponed" },
  { pattern: /\b(?:ausverkauft|sold[ -]?out)\b/i, soldOut: true },
  {
    pattern:
      /\b(?:hoch)?verlegt\b|\brescheduled\b|\bnachholtermin\b|\bneuer termin\b|\b(?:zusatz|extra)[ -]?(?:show|konzert|termin)\b|\btba\b/i,
  },
];
const isNote = (text: string) =>
  NOTES.some(({ pattern }) => pattern.test(text));

/** Takes notes such as "- VERSCHOBEN" or "(sold out)" out of a title. */
export function readTitle(rawTitle: string): {
  title: string;
  status?: EventStatus;
  tickets?: TicketStatus;
} {
  const notes = NOTES.filter(({ pattern }) => pattern.test(rawTitle));
  const title =
    rawTitle
      .replace(/\s*[([]([^)\]]*)[)\]]/g, (whole, text: string) =>
        isNote(text) ? "" : whole,
      )
      .split(/\s+[-–—|*:]+\s+|:\s+/)
      .filter((part) => !isNote(part))
      .join(" - ")
      .replace(/\s+/g, " ")
      .trim() || rawTitle.trim();
  // "Rescheduled" next to "postponed" means that the new date is known.
  const moved = /rescheduled|nachholtermin|neuer termin/i.test(rawTitle);
  const status = notes.find((note) => note.status)?.status;
  return {
    // Without a note there is nothing to rebuild.
    title: notes.length > 0 ? title : rawTitle.replace(/\s+/g, " ").trim(),
    status: moved && status === "postponed" ? undefined : status,
    tickets: notes.some((note) => note.soldOut) ? "sold-out" : undefined,
  };
}

const SUPPORT =
  /[\s,+|/]+(?:support(?:ed)?(?: by)?|special guests?|guests?|feat|ft|featuring|w\/)[.:]?\s+/i;
// "&", "," and "and" are often part of a name, the others rarely.
const SEPARATOR = /(\s+[+|/•]\s+|\s+(?:&|and|und|x|vs\.?)\s+|,\s+)/i;
const IN_NAMES = /^(?:&|and|und|x|vs\.?|,)$/i;
// "X & Band" is a concert of X.
const NOT_AN_ARTIST =
  /^(?:(?:his |her |the |die |seine |ihre )?(?:band|friends|freunde|guests?|gäste|orchest(?:ra|er)|trio|quartett?|live band|ensemble)|more|many more|weitere|mehr|support|special guests?|dj[ -]?set|t\.?b\.?a\.?)$/i;

/** Splits a part of a title, but keeps names that `isKnown` accepts. */
function splitActs(
  text: string,
  role: ArtistRole,
  isKnown: (key: string) => boolean,
): EventArtist[] {
  // Every second entry is a separator.
  const pieces = text.trim().split(SEPARATOR);
  const acts: EventArtist[] = [];
  let i = 0;
  while (i < pieces.length) {
    let end = i;
    for (let j = pieces.length - 1; j > i; j -= 2) {
      if (isKnown(nameKey(pieces.slice(i, j + 1).join("")))) {
        end = j;
        break;
      }
    }
    const name = pieces
      .slice(i, end + 1)
      .join("")
      .trim();
    const isPart = [pieces[i - 1], pieces[end + 1]].some(
      (separator) => separator && IN_NAMES.test(separator.trim()),
    );
    if (name && !(i > 0 && NOT_AN_ARTIST.test(name))) {
      acts.push({
        name,
        key: nameKey(name),
        role,
        // "Anne & Band" is Anne, not a duo.
        ...(isPart && !NOT_AN_ARTIST.test(pieces[end + 2]?.trim() ?? "")
          ? { partOfTitle: true }
          : {}),
      });
    }
    i = end + 2;
  }
  return acts;
}

/**
 * Finds the artists in the title of an event. Titles have no fixed format,
 * so `isKnown` tells which names exist: "Earth, Wind & Fire" stays one name
 * when somebody in the database has it.
 */
export function parseLineUp(
  title: string,
  isKnown: (key: string) => boolean,
): EventArtist[] {
  const whole = nameKey(title);
  if (isKnown(whole)) {
    return [{ name: title.trim(), key: whole, role: "main" }];
  }
  const text = title
    // "A (support: B)" names an artist, "A (UK)" does not.
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (_, inside: string) =>
      SUPPORT.test(` ${inside} `) ? ` ${inside}` : "",
    )
    // The name of the tour follows after a dash.
    .split(/\s+[-–—]\s+/)
    .filter((part, i) => i === 0 || SUPPORT.test(` ${part} `))
    .join(" ");
  const [main = "", ...supports] = text.split(SUPPORT);
  return uniqBy(
    [
      ...splitActs(main, "main", isKnown),
      ...supports.flatMap((part) => splitActs(part, "support", isKnown)),
    ],
    (artist) => artist.key,
  );
}

export const toEventArtists = (artists: ListedArtist[]): EventArtist[] =>
  uniqBy(
    artists.map((artist) => ({ ...artist, key: nameKey(artist.name) })),
    (artist) => artist.key,
  );

const words = (text: string) =>
  removeDiacritics(text.normalize("NFKC"))
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** "Huxleys" and "Huxleys Neue Welt", "Privatclub" and "Privatclub Berlin". */
export function isSameVenue(a: string, b: string) {
  const [short, long] = [words(a), words(b)].sort(
    (first, second) => first.length - second.length,
  ) as [string[], string[]];
  return (
    nameKey(a) === nameKey(b) ||
    (short.length > 0 && short.every((word, i) => long[i] === word))
  );
}

const MIN_SHARED_WORDS = 0.6;

export function isSimilarTitle(a: string, b: string) {
  const first = new Set(words(a));
  const second = new Set(words(b));
  const shared = [...first].filter((word) => second.has(word)).length;
  const all = new Set([...first, ...second]).size;
  return all > 0 && shared / all >= MIN_SHARED_WORDS;
}
