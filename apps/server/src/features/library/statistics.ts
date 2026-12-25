import { PlayCount } from "./playHistory";
import {
  getArtistImages,
  getLikedTracksWithoutPlaylist,
  LikedTrack,
  PlaylistWithItems,
} from "./queries";
import { songKey } from "./recordings";
import { createLikedMatcher, getSongs } from "./songs";
import { createLibraryView, LibraryView } from "./view";

const LIST_LENGTH = 12;
const HOUR_MS = 60 * 60 * 1000;

/** What lists of songs show. */
const toListEntry = (track: LikedTrack, plays: Map<string, PlayCount>) => {
  const played = plays.get(songKey(track));
  return {
    id: track.id,
    name: track.name,
    artists: track.artists,
    albumId: track.album.id,
    image: track.album.image,
    addedAt: track.addedAt,
    plays: played?.plays ?? 0,
    lastPlayedAt: played?.lastPlayedAt,
  };
};

/** Likes per month, also for months without likes. */
function countByMonth(dates: Date[], timezone: string) {
  if (dates.length === 0) {
    return [];
  }
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
  });
  const counts = new Map<string, number>();
  for (const date of dates) {
    const month = format.format(date);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  const last = format.format(new Date());
  const months: { month: string; count: number }[] = [];
  let month = [...counts.keys()].reduce((a, b) => (a < b ? a : b));
  while (month <= last) {
    months.push({ month, count: counts.get(month) ?? 0 });
    const [year, number] = month.split("-").map(Number) as [number, number];
    month =
      number === 12
        ? `${year + 1}-01`
        : `${year}-${String(number + 1).padStart(2, "0")}`;
  }
  return months;
}

/** How much of the listening time went to liked songs and saved albums. */
async function getShareInLibrary(view: LibraryView) {
  const [songs, plays, playsOfYear, liked, saved] = await Promise.all([
    view.playedTracks(),
    view.plays(),
    view.playsOfYear(),
    view.liked(),
    view.saved(),
  ]);
  const isLiked = createLikedMatcher(liked);
  const savedIds = new Set(saved.map((album) => album.id));
  const inLibrary = new Set(
    songs
      .filter((song) => isLiked(song) || savedIds.has(song.album))
      .map((song) => song.id),
  );
  const shareOf = (counts: Map<string, PlayCount>) => {
    let total = 0;
    let library = 0;
    for (const [id, { time }] of counts) {
      total += time;
      library += inLibrary.has(id) ? time : 0;
    }
    return total === 0 ? null : library / total;
  };
  return { allTime: shareOf(plays), lastYear: shareOf(playsOfYear) };
}

async function getMostLikedArtists(liked: LikedTrack[]) {
  const counts = new Map<string, { id: string; name: string; count: number }>();
  for (const { artists } of liked) {
    const [artist] = artists;
    if (artist) {
      const entry = counts.get(artist.id) ?? { ...artist, count: 0 };
      entry.count += 1;
      counts.set(artist.id, entry);
    }
  }
  const artists = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, LIST_LENGTH);
  const images = await getArtistImages(artists.map(({ id }) => id));
  return artists.map((artist) => ({ ...artist, image: images.get(artist.id) }));
}

export async function getLibraryOverview(userId: string) {
  const view = createLibraryView(userId);
  const [liked, saved, followed, playlists, plays, withoutPlaylist, share] =
    await Promise.all([
      view.liked(),
      view.saved(),
      view.followed(),
      view.playlists(),
      view.playedSongs(),
      getLikedTracksWithoutPlaylist(userId),
      getShareInLibrary(view),
    ]);
  // Most songs are liked while they play, and that play is not a later one.
  const neverPlayedSince = liked.filter((track) => {
    const lastPlayedAt = plays.get(songKey(track))?.lastPlayedAt;
    return (
      !lastPlayedAt ||
      lastPlayedAt.getTime() < track.addedAt.getTime() + HOUR_MS
    );
  });
  const oldestFirst = liked.toReversed();
  return {
    counts: {
      tracks: liked.length,
      albums: saved.length,
      artists: followed.length,
      playlists: playlists.length,
      ownPlaylists: playlists.filter((playlist) => playlist.own).length,
    },
    likesByMonth: countByMonth(
      liked.map((track) => track.addedAt),
      await view.timezone(),
    ),
    listeningInLibrary: share,
    withoutPlaylist: withoutPlaylist.length,
    neverPlayedSince: {
      count: neverPlayedSince.length,
      tracks: neverPlayedSince
        .toReversed()
        .slice(0, LIST_LENGTH)
        .map((track) => toListEntry(track, plays)),
    },
    oldestLikes: oldestFirst
      .slice(0, LIST_LENGTH)
      .map((track) => toListEntry(track, plays)),
    mostLikedArtists: await getMostLikedArtists(liked),
  };
}

/** The playlist that shares most of its songs with this one. */
function findMostSimilar(
  playlist: PlaylistWithItems,
  songsOf: Map<string, Set<string>>,
  others: PlaylistWithItems[],
) {
  const songs = songsOf.get(playlist.id)!;
  let best: { id: string; name: string; shared: number } | undefined;
  for (const other of others) {
    if (other.id === playlist.id) {
      continue;
    }
    const otherSongs = songsOf.get(other.id)!;
    let shared = 0;
    for (const song of songs) {
      shared += otherSongs.has(song) ? 1 : 0;
    }
    if (shared > (best?.shared ?? 0)) {
      best = { id: other.id, name: other.name, shared };
    }
  }
  return best && { ...best, share: best.shared / songs.size };
}

/** The state of the playlists whose songs are known. */
export async function getPlaylistsHealth(userId: string) {
  const view = createLibraryView(userId);
  const [playlists, liked, playedSongs, playsOfYear] = await Promise.all([
    view.playlists(),
    view.liked(),
    view.playedSongs(),
    view.playsOfYear(),
  ]);
  const known = playlists.filter((playlist) => playlist.items !== undefined);
  const songs = await getSongs({
    id: {
      $in: known.flatMap((playlist) => playlist.items!.map(({ id }) => id)),
    },
  });
  const songById = new Map(songs.map((song) => [song.id, song]));
  const isLiked = createLikedMatcher(liked);
  const songsOf = new Map(
    known.map((playlist) => [
      playlist.id,
      new Set(
        playlist.items!.flatMap(({ id }) => songById.get(id)?.song ?? []),
      ),
    ]),
  );
  return {
    playlists: known.map((playlist) => {
      const items = playlist.items!;
      const different = songsOf.get(playlist.id)!;
      const newest = (dates: (Date | undefined)[]) =>
        dates.reduce(
          (latest, date) =>
            date && (!latest || date > latest) ? date : latest,
          undefined,
        );
      return {
        id: playlist.id,
        name: playlist.name,
        image: playlist.image,
        own: playlist.own,
        collaborative: playlist.collaborative,
        total: playlist.total,
        /** Songs that are in the playlist more than once. */
        duplicates: items.length - different.size,
        liked: items.filter(({ id }) => {
          const song = songById.get(id);
          return song && isLiked(song);
        }).length,
        lastAddedAt: newest(items.map((item) => item.addedAt)),
        /** Last play of one of its songs, also from another place. */
        lastPlayedAt: newest(
          [...different].map((song) => playedSongs.get(song)?.lastPlayedAt),
        ),
        playsOfYear: items.reduce(
          (sum, { id }) => sum + (playsOfYear.get(id)?.plays ?? 0),
          0,
        ),
        mostSimilar: findMostSimilar(playlist, songsOf, known),
      };
    }),
    /** Playlists of others: Spotify does not give their songs. */
    unknown: playlists.length - known.length,
    withoutPlaylist: (await getLikedTracksWithoutPlaylist(userId)).length,
  };
}
