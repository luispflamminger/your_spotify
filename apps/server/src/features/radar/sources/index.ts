import { landstreicher } from "./landstreicher";
import { musicbrainzArtists, musicbrainzCity } from "./musicbrainz";
import { privatclub } from "./privatclub";
import { ticketmaster } from "./ticketmaster";
import { trinity } from "./trinity";
import { ConcertSource } from "./types";

/** Add a new source here. */
export const concertSources: ConcertSource[] = [
  privatclub,
  landstreicher,
  trinity,
  ticketmaster,
  musicbrainzCity,
  musicbrainzArtists,
];

export type { ConcertSource, SourceEvent, SourceRequest } from "./types";
export { SourceFormatError } from "./types";
