import {
  ArtistGenresModel,
  ArtistSimilarityModel,
  InfosModel,
} from "../../database/Models";
import { basicMatch } from "../../database/queries/statsTools";
import { StoredGenre } from "../../database/schemas/genres";
import {
  familyOf,
  GENRE_FAMILIES,
  GenreFamily,
  genreLabel,
} from "./vocabulary";

export interface ArtistGenre extends StoredGenre {
  /** For the user interface, for example "UK Drill". */
  label: string;
  family: GenreFamily;
}

export interface SimilarArtist {
  /** Set when the artist is in this database. */
  artistId?: string;
  name: string;
  mbid?: string;
  deezerId?: string;
  /** From 0 to 1. */
  score: number;
}

export interface GenreRange {
  start: Date;
  end: Date;
}

export interface GenreShare {
  genre: string;
  label: string;
  family: GenreFamily;
  /** Playing time, split by the weights of each artist's genres. */
  durationMs: number;
  /** Share of the playing time with a known genre, from 0 to 1. */
  share: number;
  /** Artists with the most playing time in this genre, at most five. */
  artistIds: string[];
}

export interface GenreProfile {
  /** Most played first. */
  genres: GenreShare[];
  families: {
    family: GenreFamily;
    label: string;
    durationMs: number;
    share: number;
  }[];
  /** Share of the playing time whose artists have a genre, from 0 to 1. */
  coverage: number;
}

const TOP_ARTISTS = 5;

/**
 * The genres of each artist, strongest first. Artists without a known genre
 * are not in the map.
 */
export async function getArtistGenres(
  artistIds: string[],
): Promise<Map<string, ArtistGenre[]>> {
  const artists = await ArtistGenresModel.find(
    { artistId: { $in: artistIds }, "genres.0": { $exists: true } },
    { _id: 0, artistId: 1, genres: 1 },
  ).lean();
  return new Map(
    artists.map(({ artistId, genres }) => [
      artistId,
      genres.map((entry) => ({
        ...entry,
        label: genreLabel(entry.genre),
        family: familyOf(entry.genre),
      })),
    ]),
  );
}

/** The user's plays per artist in a range, most played first. */
export async function getArtistPlays(
  userId: string,
  { start, end }: GenreRange,
) {
  return InfosModel.aggregate<{
    artistId: string;
    plays: number;
    durationMs: number;
  }>([
    ...basicMatch(userId, start, end),
    {
      $group: {
        _id: "$primaryArtistId",
        plays: { $sum: 1 },
        durationMs: { $sum: "$durationMs" },
      },
    },
    { $sort: { durationMs: -1, _id: 1 } },
    { $project: { _id: 0, artistId: "$_id", plays: 1, durationMs: 1 } },
  ]);
}

/** What the user listened to in a range, by genre and by family. */
export async function getGenreProfile(
  userId: string,
  range: GenreRange,
): Promise<GenreProfile> {
  const plays = await getArtistPlays(userId, range);
  const genresByArtist = await getArtistGenres(
    plays.map((entry) => entry.artistId),
  );

  const genres = new Map<
    string,
    { durationMs: number; artists: [id: string, durationMs: number][] }
  >();
  const families = new Map<GenreFamily, number>();
  let total = 0;
  let known = 0;
  for (const { artistId, durationMs } of plays) {
    total += durationMs;
    const artistGenres = genresByArtist.get(artistId);
    if (!artistGenres) {
      continue;
    }
    known += durationMs;
    for (const { genre, family, weight } of artistGenres) {
      const entry = genres.get(genre) ?? { durationMs: 0, artists: [] };
      entry.durationMs += durationMs * weight;
      entry.artists.push([artistId, durationMs * weight]);
      genres.set(genre, entry);
      families.set(family, (families.get(family) ?? 0) + durationMs * weight);
    }
  }

  const byDuration = <T extends { durationMs: number }>(a: T, b: T) =>
    b.durationMs - a.durationMs;
  return {
    genres: [...genres]
      .map(([genre, { durationMs, artists }]) => ({
        genre,
        label: genreLabel(genre),
        family: familyOf(genre),
        durationMs: Math.round(durationMs),
        share: durationMs / known,
        artistIds: artists
          .sort((a, b) => b[1] - a[1])
          .slice(0, TOP_ARTISTS)
          .map(([id]) => id),
      }))
      .sort(byDuration),
    families: [...families]
      .map(([family, durationMs]) => ({
        family,
        label: GENRE_FAMILIES[family],
        durationMs: Math.round(durationMs),
        share: durationMs / known,
      }))
      .sort(byDuration),
    coverage: total === 0 ? 0 : known / total,
  };
}

/** The most similar artists of each artist, best first. */
export async function getSimilarArtists(
  artistIds: string[],
): Promise<Map<string, SimilarArtist[]>> {
  const similarities = await ArtistSimilarityModel.find({
    artistId: { $in: artistIds },
  }).lean();
  const edges = similarities.flatMap((entry) => entry.edges);
  const ids = <K extends "mbid" | "deezerId">(key: K) => [
    ...new Set(edges.map((edge) => edge[key]).filter((id) => id !== undefined)),
  ];
  const known = await ArtistGenresModel.find(
    {
      $or: [
        { mbid: { $in: ids("mbid") } },
        { deezerId: { $in: ids("deezerId") } },
      ],
    },
    { _id: 0, artistId: 1, mbid: 1, deezerId: 1 },
  ).lean();
  // Real IDs replace local ones, because only they can be opened in Spotify.
  known.sort(
    (a, b) =>
      Number(b.artistId.startsWith("local-")) -
      Number(a.artistId.startsWith("local-")),
  );
  const byMbid = new Map(known.map((entry) => [entry.mbid, entry]));
  const byDeezerId = new Map(known.map((entry) => [entry.deezerId, entry]));

  return new Map(
    similarities.map((entry) => {
      const merged = new Map<string, SimilarArtist>();
      for (const { source: _source, ...edge } of entry.edges) {
        const match =
          (edge.mbid && byMbid.get(edge.mbid)) ||
          (edge.deezerId && byDeezerId.get(edge.deezerId)) ||
          undefined;
        const key = match?.artistId ?? edge.name.toLowerCase();
        const previous = merged.get(key);
        // Two sources that agree are better than one.
        merged.set(key, {
          ...previous,
          ...edge,
          mbid: edge.mbid ?? previous?.mbid ?? match?.mbid,
          deezerId: edge.deezerId ?? previous?.deezerId ?? match?.deezerId,
          artistId: match?.artistId,
          score: previous
            ? 1 - (1 - previous.score) * (1 - edge.score)
            : edge.score,
        });
      }
      merged.delete(entry.artistId);
      return [
        entry.artistId,
        [...merged.values()].sort((a, b) => b.score - a.score),
      ];
    }),
  );
}
