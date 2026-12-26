import {
  ArtistGenresModel,
  PopularTracksModel,
  TrackModel,
} from "../../database/Models";
import { PopularTrack } from "../../database/schemas/smartPlaylists";
import { isUnknownName } from "../../spotify/unknownNames";
import { getDeezerPopularTracks } from "../../tools/apis/deezerApi";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { logger } from "../../tools/logger";
import { getSimilarArtists, SimilarArtist } from "../genres/queries";
import { storeCatalog } from "../library/catalog";
import { getTrackInfos } from "../library/queries";
import { songKey } from "../library/recordings";
import { Artist, MusicContext, Song } from "./context";
import { MixDefinition } from "./definitions";
import { resolveSeeds } from "./mix";
import { REQUEST_CONFIG } from "./spotifyPlaylists";
import { addScaled, emptyVector, normalise } from "./vectors";

/** The requests that discoveries make. Tests replace them. */
export const discoverySource = { getDeezerPopularTracks };

const MAX_ARTISTS = 10;
const TRACKS_PER_ARTIST = 3;
/** Requests for one mix. More would make the user wait too long. */
const MAX_DEEZER_REQUESTS = 6;
const MAX_SPOTIFY_REQUESTS = 12;
const CACHE_MS = 60 * 24 * 60 * 60 * 1000;
/** Artists with more plays are no discovery. */
const MAX_KNOWN_PLAYS = 15;

interface Found {
  artist: SimilarArtist & { deezerId: string };
  tracks: PopularTrack[];
}

/** Artists that are similar to the seeds and that the user hardly knows. */
async function findArtists(context: MusicContext, seedArtists: string[]) {
  const plays = new Map<string, number>();
  for (const song of context.songs.values()) {
    const id = song.artistIds[0]!;
    plays.set(id, (plays.get(id) ?? 0) + song.plays);
  }
  const found = new Map<string, Found["artist"]>();
  for (const similar of (await getSimilarArtists(seedArtists)).values()) {
    for (const artist of similar) {
      const { deezerId, artistId, score } = artist;
      const isKnown =
        artistId !== undefined && (plays.get(artistId) ?? 0) > MAX_KNOWN_PLAYS;
      if (!deezerId || isKnown || seedArtists.includes(artistId ?? "")) {
        continue;
      }
      const previous = found.get(deezerId)?.score ?? 0;
      // An artist near several seeds fits better.
      found.set(deezerId, {
        ...artist,
        deezerId,
        score: 1 - (1 - previous) * (1 - score),
      });
    }
  }
  return [...found.values()]
    .sort((a, b) => b.score - a.score || (a.deezerId < b.deezerId ? -1 : 1))
    .slice(0, MAX_ARTISTS);
}

/** Popular tracks from the cache, and from Deezer for a few artists. */
async function getPopularTracks(artists: Found["artist"][]): Promise<Found[]> {
  const cached = await PopularTracksModel.find({
    deezerId: { $in: artists.map((artist) => artist.deezerId) },
    checkedAt: { $gt: new Date(Date.now() - CACHE_MS) },
  }).lean();
  const byArtist = new Map(
    cached.map((entry) => [entry.deezerId, entry.tracks]),
  );
  const missing = artists
    .filter((artist) => !byArtist.has(artist.deezerId))
    .slice(0, MAX_DEEZER_REQUESTS);
  for (const { deezerId, name } of missing) {
    const popular = await discoverySource.getDeezerPopularTracks({
      id: Number(deezerId),
      name,
    });
    const tracks = popular
      .flatMap(({ title, isrc }) => (isrc ? [{ title, isrc }] : []))
      .slice(0, TRACKS_PER_ARTIST);
    await PopularTracksModel.updateOne(
      { deezerId },
      { $set: { tracks, checkedAt: new Date() } },
      { upsert: true },
    );
    byArtist.set(deezerId, tracks);
  }
  return artists.flatMap((artist) => {
    const tracks = byArtist.get(artist.deezerId);
    return tracks ? [{ artist, tracks }] : [];
  });
}

/** Finds the tracks at Spotify by their ISRC, a few with each call. */
async function findAtSpotify(userId: string, found: Found[]) {
  const wanted = found.flatMap(({ artist, tracks }) =>
    tracks
      .filter((track) => track.trackId === undefined)
      .map((track, rank) => ({ deezerId: artist.deezerId, track, rank })),
  );
  const stored = await TrackModel.find(
    { isrc: { $in: wanted.map(({ track }) => track.isrc) } },
    { _id: 0, id: 1, isrc: 1 },
  ).lean();
  const known = new Map(stored.map((track) => [track.isrc, track.id]));
  const api = new SpotifyAPI(userId);
  let requests = 0;
  // The first track of each artist before the second one of any.
  for (const { deezerId, track } of wanted.sort((a, b) => a.rank - b.rank)) {
    let trackId: string | null | undefined = known.get(track.isrc);
    if (!trackId) {
      if (requests >= MAX_SPOTIFY_REQUESTS) {
        continue;
      }
      requests += 1;
      const match = await api.searchByIsrc(track.isrc, REQUEST_CONFIG);
      if (match) {
        await storeCatalog({ tracks: [match] });
      }
      trackId = match?.id ?? null;
    }
    track.trackId = trackId;
    await PopularTracksModel.updateOne(
      { deezerId, "tracks.isrc": track.isrc },
      { $set: { "tracks.$.trackId": trackId } },
    );
  }
}

export interface Discoveries {
  /** The user's music together with the new artists. */
  context: MusicContext;
  songs: Song[];
}

/**
 * Finds songs for a mix that the user does not know yet. Uses few requests
 * and a cache, so that the same mix finds the same songs, and gives what it
 * has when a source fails.
 */
export async function findDiscoveries(
  context: MusicContext,
  definition: MixDefinition,
): Promise<Discoveries> {
  const seeds = resolveSeeds(context, definition.seeds);
  const seedArtists = [...new Set(seeds.flatMap((seed) => seed.artistIds))];
  const artists = await findArtists(context, seedArtists);
  let found: Found[] = [];
  try {
    found = await getPopularTracks(artists);
    await findAtSpotify(context.userId, found);
  } catch (e) {
    logger.warn(`Could not look for new songs: ${e?.message ?? e}`);
  }

  const idsByArtist = found.map(({ artist, tracks }) => ({
    artist,
    ids: tracks.flatMap(({ trackId }) => trackId ?? []),
  }));
  const infos = await getTrackInfos(idsByArtist.flatMap(({ ids }) => ids));
  const genres = await ArtistGenresModel.find(
    { deezerId: { $in: artists.map((artist) => artist.deezerId) } },
    { _id: 0, artistId: 1 },
  ).lean();
  const knownGenres = new Set(genres.map((entry) => entry.artistId));

  const newArtists = new Map<string, Artist>();
  const songs: Song[] = [];
  const centre = emptyVector();
  for (const seed of seeds) {
    addScaled(centre, seed.genres, 1);
  }
  const seedGenres = normalise(centre);
  const seedNeighbours = new Map<string, number>();
  for (const { artist, ids } of idsByArtist) {
    for (const id of ids) {
      const info = infos.get(id);
      const main = info?.artists[0];
      if (!info || !main || isUnknownName(info.name) || context.songs.has(id)) {
        continue;
      }
      seedNeighbours.set(main.id, artist.score);
      const known = context.artists.get(main.id);
      // Most new artists have no genres yet. Similar artists mostly share
      // them, but a guess must count less than knowledge.
      const vector =
        known && knownGenres.has(main.id)
          ? known.vector
          : seedGenres.map((value) => value * (0.5 + artist.score / 2));
      newArtists.set(
        main.id,
        known ?? {
          id: main.id,
          name: main.name,
          genres: [],
          vector,
          neighbours: new Map(),
        },
      );
      songs.push({
        id,
        key: songKey(info),
        name: info.name,
        durationMs: info.durationMs,
        artistIds: info.artists.map((entry) => entry.id),
        albumId: info.album.id,
        year: Number(info.album.releaseDate?.slice(0, 4)) || undefined,
        plays: 0,
        genres: vector,
      });
    }
  }

  const all = new Map([...context.artists, ...newArtists]);
  for (const id of seedArtists) {
    const seed = all.get(id);
    if (seed) {
      const neighbours = new Map([...seedNeighbours, ...seed.neighbours]);
      all.set(id, { ...seed, neighbours });
    }
  }
  return { context: { ...context, artists: all }, songs };
}
