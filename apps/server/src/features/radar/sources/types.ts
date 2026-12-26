import { ConcertProvider, EventListing } from "../../../database/schemas/radar";
import { Place } from "../settings";

/** An event as a source gives it. The rest is filled in when it is stored. */
export type SourceEvent = Omit<
  EventListing,
  "provider" | "changedAt" | "goneAt"
>;

export interface SourceRequest {
  /** Only for sources with `perPlace`. */
  place?: Place;
  /** MusicBrainz IDs of watched artists, the most important ones first. */
  mbids: string[];
  /** The first day of interest. */
  today: string;
}

/** One request per day to a page or an API with events. */
export interface ConcertSource {
  id: string;
  provider: ConcertProvider;
  /** Shown to the user, with a link. */
  name: string;
  homepage: string;
  /** What the source covers, for the user. */
  covers: string;
  /** The city of all its events. Not set: the source covers the world. */
  region?: Place;
  /** The source needs one request for each place of a user. */
  perPlace?: boolean;
  /**
   * The answer has all upcoming events, so one that is missing was removed.
   * Otherwise the answer depends on the question or ends after some pages.
   */
  complete: boolean;
  /** No events is a normal answer, for example for a small town. */
  mayBeEmpty?: boolean;
  isEnabled?: () => boolean;
  fetch: (request: SourceRequest) => Promise<SourceEvent[]>;
}

/** The source answered, but not in the format that we know. */
export class SourceFormatError extends Error {}
