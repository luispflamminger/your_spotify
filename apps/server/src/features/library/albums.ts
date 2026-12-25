import { isLocalId } from "../../spotify/localIds";
import { uniqBy } from "../../tools/misc";
import { albumKey, getAlbumCoverage } from "./albumCoverage";
import { changeLibrary, ChangeResult, dismissSuggestions } from "./changes";
import { AlbumInfo, getAlbumInfos, LikedTrack } from "./queries";
import { plural } from "./text";
import { createLibraryView, LibraryView } from "./view";

/** Under this name, albums are dismissed. */
const ALBUMS_FOR_YOU = "albums-for-you";

const MIN_TRACKS = 5;
const MAX_ALBUMS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
/** From this share on, an album counts as heard: intros and bonus tracks. */
const HEARD_SHARE = 0.9;

export interface AlbumProgress {
  id: string;
  name: string;
  image?: string;
  releaseDate?: string;
  artists: { id: string; name: string }[];
  totalTracks: number;
  liked: number;
  /** Songs that the user has played or likes, on any release. */
  heard: number;
  plays: number;
  lastPlayedAt?: Date;
  reason: string;
}

export interface AlbumForYou extends AlbumProgress {
  /** 0 to 100. */
  score: number;
  /** The parts of the score, each from 0 to 1. */
  parts: {
    liked: number;
    plays: number;
    unheard: number;
    artist: number;
    recent: number;
  };
}

/** Grows fast at first and never reaches 1. `half` gives 0.5. */
const saturate = (value: number, half: number) => value / (value + half);

/** Halves with each `halfLifeDays`. */
const decay = (date: Date | undefined, halfLifeDays: number) =>
  date ? 0.5 ** ((Date.now() - date.getTime()) / DAY_MS / halfLifeDays) : 0;

function rate(
  album: { liked: number; heard: number; plays: number; totalTracks: number },
  likedSongsOfArtist: number,
  lastContact: Date,
) {
  const parts = {
    liked: saturate(album.liked, 2),
    plays: saturate(album.plays, 30),
    unheard: 1 - album.heard / album.totalTracks,
    artist: saturate(likedSongsOfArtist, 5),
    recent: decay(lastContact, 365),
  };
  // Liked songs say most about an album. An album without unheard songs is no
  // discovery, however good it is, so that part scales the others.
  const interest =
    0.45 * parts.liked +
    0.15 * parts.plays +
    0.2 * parts.artist +
    0.2 * parts.recent;
  return {
    parts,
    score: Math.round(100 * interest * (0.4 + 0.6 * parts.unheard)),
  };
}

function explain(liked: number, heard: number, total: number) {
  const unheard = total - heard;
  const likes = `You like ${liked} of its ${total} songs`;
  if (heard === liked) {
    return `${likes}, and never played the other ${unheard}`;
  }
  return `${likes}, and never played ${unheard} of them`;
}

const toProgress = (
  album: AlbumInfo,
  coverage:
    | { liked: number; heard: number; plays: number; lastPlayedAt?: Date }
    | undefined,
): Omit<AlbumProgress, "reason"> => {
  const totalTracks = album.totalTracks ?? 0;
  return {
    id: album.id,
    name: album.name,
    image: album.image,
    releaseDate: album.releaseDate,
    artists: album.artists,
    totalTracks,
    // Two versions of a song on one album can count as two songs.
    liked: Math.min(coverage?.liked ?? 0, totalTracks),
    heard: Math.min(coverage?.heard ?? 0, totalTracks),
    plays: coverage?.plays ?? 0,
    lastPlayedAt: coverage?.lastPlayedAt,
  };
};

/** Albums with liked songs that the user has not saved, best ones first. */
async function findAlbumsForYou(view: LibraryView): Promise<AlbumForYou[]> {
  const [liked, saved, dismissed, removed, hidden] = await Promise.all([
    view.liked(),
    view.saved(),
    view.dismissed(ALBUMS_FOR_YOU),
    view.removed(),
    view.hiddenArtists(),
  ]);
  const savedKeys = new Set(saved.map(albumKey));
  const likedByArtist = new Map<string, number>();
  const newestLike = new Map<string, Date>();
  for (const { artists, album, addedAt } of liked) {
    for (const { id } of artists) {
      likedByArtist.set(id, (likedByArtist.get(id) ?? 0) + 1);
    }
    // The songs are sorted from new to old.
    if (!newestLike.has(album.id)) {
      newestLike.set(album.id, addedAt);
    }
  }
  const candidates = uniqBy(
    liked.map((track: LikedTrack) => track.album),
    (album) => album.id,
  ).filter(
    (album) =>
      !isLocalId(album.id) &&
      album.type !== "compilation" &&
      (album.totalTracks ?? 0) >= MIN_TRACKS &&
      !savedKeys.has(albumKey(album)) &&
      !dismissed.has(album.id) &&
      !removed.album.has(album.id) &&
      !album.artists.some((artist) => hidden.has(artist.id)),
  );
  const coverage = await getAlbumCoverage(
    view,
    candidates.map((album) => album.id),
  );
  const albums = candidates.flatMap((album): AlbumForYou[] => {
    const progress = toProgress(album, coverage.get(album.id));
    const { liked: likes, heard, totalTracks, lastPlayedAt } = progress;
    if (heard >= totalTracks * HEARD_SHARE) {
      return [];
    }
    const likedAt = newestLike.get(album.id)!;
    const { score, parts } = rate(
      progress,
      Math.max(
        ...album.artists.map((artist) => likedByArtist.get(artist.id) ?? 0),
      ),
      lastPlayedAt && lastPlayedAt > likedAt ? lastPlayedAt : likedAt,
    );
    return [
      { ...progress, score, parts, reason: explain(likes, heard, totalTracks) },
    ];
  });
  albums.sort((a, b) => b.score - a.score);
  return uniqBy(albums, albumKey).slice(0, MAX_ALBUMS);
}

/** Saved albums that the user has not heard completely. */
async function findUnfinishedAlbums(
  view: LibraryView,
): Promise<AlbumProgress[]> {
  const saved = await view.saved();
  const coverage = await getAlbumCoverage(
    view,
    saved.map((album) => album.id),
  );
  return saved
    .map((album) => toProgress(album, coverage.get(album.id)))
    .filter(({ heard, totalTracks }) => heard < totalTracks * HEARD_SHARE)
    .map((album) => ({
      ...album,
      reason:
        album.heard === 0
          ? "You saved it, but never played it"
          : `${plural(album.totalTracks - album.heard, "song")} of ${album.totalTracks} left to hear`,
    }))
    .sort((a, b) => b.heard / b.totalTracks - a.heard / a.totalTracks);
}

export async function getAlbumsPage(userId: string) {
  const view = createLibraryView(userId);
  const [forYou, unfinished] = await Promise.all([
    findAlbumsForYou(view),
    findUnfinishedAlbums(view),
  ]);
  return { forYou, unfinished };
}

export async function saveAlbums(
  userId: string,
  ids: string[],
): Promise<ChangeResult> {
  const albums = await getAlbumInfos(ids);
  return changeLibrary(
    userId,
    {
      add: [...albums.values()].map(({ id, name, image }) => ({
        kind: "album",
        id,
        name,
        image,
      })),
    },
    {
      event: "saved",
      title: (changed) => `Saved ${plural(changed.length, "album")}`,
      link: "/library/albums",
      suggestions: (changed) => ({
        rule: ALBUMS_FOR_YOU,
        keys: changed.map(({ id }) => id),
      }),
    },
  );
}

export const dismissAlbums = (userId: string, ids: string[]) =>
  dismissSuggestions(userId, ALBUMS_FOR_YOU, ids);
