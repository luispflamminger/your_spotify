import { z } from "zod";

import { LibraryEntry } from "../changes";
import { LibraryView } from "../view";

/** One release of a song that is liked more than once. */
export interface SongVersion {
  id: string;
  name: string;
  album: string;
  albumType: string;
  image?: string;
  releaseDate?: string;
  durationMs: number;
  addedAt: Date;
  plays: number;
}

export interface Suggestion {
  /** Identifies the suggestion within its rule, also in later runs. */
  key: string;
  /**
   * IDs and ISRCs of all releases that the suggestion stands for. If one of
   * them was dismissed or removed, the user does not want the others either.
   */
  aliases?: string[];
  entry: LibraryEntry;
  /** Artists of a song or an album. */
  subtitle?: string;
  /** Explains the suggestion to the user. */
  reason: string;
  /** For duplicates: all releases. The one to keep is `entry`. */
  versions?: SongVersion[];
}

export interface RuleDefinition<S extends z.ZodObject = z.ZodObject> {
  settings: S;
  action: "add" | "remove";
  /** The user must check each suggestion, so there is no automatic mode. */
  manualOnly?: boolean;
  /** Returns the suggestions, the most convincing ones first. */
  find: (view: LibraryView, settings: z.infer<S>) => Promise<Suggestion[]>;
}

/** Keeps the type of the settings schema for `find`. */
export const defineRule = <S extends z.ZodObject>(rule: RuleDefinition<S>) =>
  rule;
