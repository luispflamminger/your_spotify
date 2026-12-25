import { ArtistModel } from "../../database/Models";
import { getTrackInfos } from "../library/queries";
import { simplify } from "../library/recordings";
import { getContext, Song } from "./context";
import { uniqueSongs } from "./mix";
import { isSpotifyId } from "./spotifyPlaylists";

const MAX_SONGS = 8;
const MAX_ARTISTS = 5;

/** Words of the query must start words of the text. Better matches first. */
function matchScore(query: string, text: string) {
  const words = ` ${text}`;
  if (!query.split(" ").every((word) => words.includes(` ${word}`))) {
    return 0;
  }
  return text === query ? 3 : text.startsWith(query) ? 2 : 1;
}

/**
 * Finds songs and artists of the user's music for a new mix. An empty query
 * gives what the user played most in the last weeks.
 */
export async function searchSeeds(userId: string, query: string) {
  const context = await getContext(userId);
  const wanted = simplify(query);
  const songs = uniqueSongs(context.songs.values()).filter((song) =>
    isSpotifyId(song.id),
  );

  const plays = wanted
    ? new Map(songs.map((song) => [song.id, song.plays]))
    : recentPlays(context.plays);
  const playsOf = (song: Song) => plays.get(song.id) ?? 0;
  const artistPlays = new Map<string, number>();
  for (const song of songs) {
    const id = song.artistIds[0]!;
    artistPlays.set(id, (artistPlays.get(id) ?? 0) + playsOf(song));
  }

  const nameOf = (id: string) => context.artists.get(id)?.name ?? "";
  const names = new Map(
    [...artistPlays.keys()].map((id) => [id, simplify(nameOf(id))]),
  );
  const bestSongs = songs
    .map((song) => {
      const title = simplify(song.name);
      const artist = names.get(song.artistIds[0]!)!;
      return {
        song,
        match: wanted
          ? Math.max(
              matchScore(wanted, title),
              matchScore(wanted, `${title} ${artist}`) && 1,
              matchScore(wanted, `${artist} ${title}`) && 1,
            )
          : playsOf(song) && 1,
      };
    })
    .filter(({ match }) => match > 0)
    .sort(
      (a, b) =>
        b.match * Math.log1p(1 + playsOf(b.song)) -
          a.match * Math.log1p(1 + playsOf(a.song)) ||
        (a.song.id < b.song.id ? -1 : 1),
    )
    .slice(0, MAX_SONGS);
  const bestArtists = [...artistPlays]
    .map(([id, count]) => ({
      id,
      count,
      match: wanted ? matchScore(wanted, names.get(id)!) : count && 1,
    }))
    .filter(({ match }) => match > 0)
    .sort(
      (a, b) =>
        b.match * Math.log1p(1 + b.count) - a.match * Math.log1p(1 + a.count) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, MAX_ARTISTS);

  const [infos, artists] = await Promise.all([
    getTrackInfos(bestSongs.map(({ song }) => song.id)),
    ArtistModel.find(
      { id: { $in: bestArtists.map(({ id }) => id) } },
      { _id: 0, id: 1, name: 1, images: 1 },
    ).lean(),
  ]);
  const artistById = new Map(artists.map((artist) => [artist.id, artist]));
  return {
    songs: bestSongs.flatMap(({ song }) => infos.get(song.id) ?? []),
    artists: bestArtists.flatMap(({ id }) => {
      const artist = artistById.get(id);
      return artist
        ? [{ id, name: artist.name, image: artist.images?.at(-1)?.url }]
        : [];
    }),
  };
}

const RECENT_MS = 30 * 24 * 60 * 60 * 1000;

function recentPlays({
  times,
  songs,
  songIds,
}: {
  times: Float64Array;
  songs: Uint32Array;
  songIds: string[];
}) {
  const counts = new Map<string, number>();
  // Relative to the last play, for users who did not listen for a while.
  const from = (times.at(-1) ?? 0) - RECENT_MS;
  for (let i = times.length - 1; i >= 0 && times[i]! >= from; i -= 1) {
    const id = songIds[songs[i]!]!;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}
