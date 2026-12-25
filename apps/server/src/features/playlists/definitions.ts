import { z } from "zod";

import { allGenres } from "../genres/vocabulary";

const genreNames = new Set(allGenres().map((genre) => genre.name));
const genre = z
  .string()
  .refine((name) => genreNames.has(name), "This genre is not known");
/** The most genres of one rule. An older version of the app has it, too. */
export const MAX_RULE_GENRES = 40;
const year = z.number().int().min(1900).max(2100);
const days = z.number().int().min(1).max(3650);

export const mixSchema = z.object({
  seeds: z
    .array(
      z.object({ type: z.enum(["track", "artist"]), id: z.string().max(64) }),
    )
    .min(1)
    .max(5),
  length: z.number().int().min(10).max(100).default(30),
  /** 0 has only songs that the user knows well, 1 mostly unknown ones. */
  novelty: z.number().min(0).max(1).default(0.3),
  /** Leaves out songs that were played in the last days. */
  avoidDays: z.number().int().min(0).max(365).default(0),
  maxPerArtist: z.number().int().min(1).max(10).default(2),
  /** Another number gives another mix from the same seeds. */
  variation: z.number().int().min(0).max(1000).default(0),
});
export type MixDefinition = z.infer<typeof mixSchema>;

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const RULE_SORTS = [
  "best",
  "most-played",
  "newest-likes",
  "longest-unheard",
  "shuffle",
] as const;

export const rulesSchema = z.object({
  /** Only liked songs, or everything in the library and the history. */
  source: z.enum(["liked", "all"]).default("liked"),
  /** Songs with any of these genres, narrower genres included. */
  genres: z.array(genre).max(MAX_RULE_GENRES).default([]),
  releasedFrom: year.optional(),
  releasedTo: year.optional(),
  minPlays: z.number().int().min(1).max(10_000).optional(),
  maxPlays: z.number().int().min(0).max(10_000).optional(),
  notPlayedForDays: days.optional(),
  playedInDays: days.optional(),
  likedFrom: z.iso.date().optional(),
  likedTo: z.iso.date().optional(),
  /** Songs that the user listened to at these times. */
  listened: z
    .object({
      seasons: z.array(z.enum(SEASONS)).max(4).default([]),
      years: z.array(year).max(30).default([]),
      /** Local time. `from` can be later than `to`: 22 to 4 is the night. */
      hours: z
        .object({
          from: z.number().int().min(0).max(23),
          to: z.number().int().min(0).max(23),
        })
        .optional(),
      weekdays: z.enum(["weekend", "working-days"]).optional(),
    })
    .optional(),
  sort: z.enum(RULE_SORTS).default("best"),
  limit: z.number().int().min(5).max(500).default(100),
  maxPerArtist: z.number().int().min(1).max(100).optional(),
});
export type RulesDefinition = z.infer<typeof rulesSchema>;

const name = z.string().trim().min(1).max(100);

/** A smart playlist as the client describes it. */
export const smartPlaylistSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mix"), name, definition: mixSchema }),
  z.object({ kind: z.literal("genre"), name, definition: rulesSchema }),
  z.object({ kind: z.literal("rules"), name, definition: rulesSchema }),
]);
export type SmartPlaylistInput = z.infer<typeof smartPlaylistSchema>;
