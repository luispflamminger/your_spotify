import { Schema } from "mongoose";

/**
 * Where a genre comes from. "similar" is a guess from the genres of similar
 * artists, "listening" one from artists that are played together with it.
 */
export const GENRE_SOURCES = [
  "musicbrainz",
  "wikidata",
  "deezer",
  "similar",
  "listening",
] as const;
export type GenreSource = (typeof GENRE_SOURCES)[number];

export interface StoredGenre {
  /** Name from the vocabulary, see features/genres/vocabulary.ts. */
  genre: string;
  /** Share of this genre in the artist's music. All weights sum up to 1. */
  weight: number;
  source: GenreSource;
  /** How sure we are, from 0 to 1. Guesses are below 0.6. */
  confidence: number;
}

/** A tag as the source gives it. */
export interface SourceTag {
  name: string;
  count: number;
}

/** How the artist was found in the open databases. */
export type IdentityMethod = "spotify-id" | "deezer-title" | "title";

/** What open sources know about one artist. */
export interface ArtistGenres {
  /** Spotify ID, or a local ID that starts with "local-". */
  artistId: string;
  name: string;
  mbid?: string;
  deezerId?: string;
  wikidataId?: string;
  identity?: IdentityMethod;
  /** ISO 3166-1 alpha-2 code. */
  country?: string;
  /** Birth or founding year. */
  beginYear?: number;
  tags: Partial<Record<"musicbrainz" | "wikidata" | "deezer", SourceTag[]>>;
  genres: StoredGenre[];
  /** The scene of the artist, see features/genres/scenes.ts. */
  region?: string;
  checkedAt: Date;
  /** When to ask the sources again. */
  nextCheckAt: Date;
  /** Checks in a row that did not find the artist. */
  misses: number;
  /** The other sources had too little, and Deezer was not asked yet. */
  needsDeezer?: boolean;
  /** ListenBrainz refused to answer, so ask it when it does again. */
  needsListenBrainz?: boolean;
  /** Version of the sources that were asked, see enrichment.ts. */
  version?: number;
}

const tagSchema = new Schema<SourceTag>(
  { name: String, count: Number },
  { _id: false },
);

export const ArtistGenresSchema = new Schema<ArtistGenres>({
  artistId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  mbid: String,
  deezerId: String,
  wikidataId: String,
  identity: { type: String, enum: ["spotify-id", "deezer-title", "title"] },
  country: String,
  beginYear: Number,
  tags: {
    musicbrainz: { type: [tagSchema], default: undefined },
    wikidata: { type: [tagSchema], default: undefined },
    deezer: { type: [tagSchema], default: undefined },
  },
  genres: [
    new Schema<StoredGenre>(
      {
        genre: String,
        weight: Number,
        source: { type: String, enum: GENRE_SOURCES },
        confidence: Number,
      },
      { _id: false },
    ),
  ],
  region: String,
  checkedAt: { type: Date, required: true },
  nextCheckAt: { type: Date, required: true },
  misses: { type: Number, default: 0 },
  needsDeezer: Boolean,
  needsListenBrainz: Boolean,
  version: Number,
});

ArtistGenresSchema.index({ mbid: 1 }, { sparse: true });
ArtistGenresSchema.index({ deezerId: 1 }, { sparse: true });

export type SimilaritySource = "listenbrainz" | "deezer";

export interface SimilarityEdge {
  name: string;
  mbid?: string;
  deezerId?: string;
  /** From 0 to 1, comparable between the sources. */
  score: number;
  source: SimilaritySource;
}

/** Another artist of this database, with a score from 0 to 1. */
export interface ArtistNeighbour {
  artistId: string;
  score: number;
}

/** The artists that belong together with one artist, best first. */
export interface ArtistSimilarity {
  artistId: string;
  /** What the open sources say. */
  edges: SimilarityEdge[];
  /** The artists of `edges`, in both directions, that are in this database. */
  similar?: ArtistNeighbour[];
  /** Artists that the users play in the same sessions and playlists. */
  together?: ArtistNeighbour[];
}

const neighbourSchema = new Schema<ArtistNeighbour>(
  { artistId: String, score: Number },
  { _id: false },
);

export const ArtistSimilaritySchema = new Schema<ArtistSimilarity>({
  artistId: { type: String, required: true, unique: true },
  edges: [
    new Schema<SimilarityEdge>(
      {
        name: String,
        mbid: String,
        deezerId: String,
        score: Number,
        source: { type: String, enum: ["listenbrainz", "deezer"] },
      },
      { _id: false },
    ),
  ],
  similar: { type: [neighbourSchema], default: undefined },
  together: { type: [neighbourSchema], default: undefined },
});
