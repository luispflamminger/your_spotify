import { TrackModel } from "../../database/Models";
import { isUnknownName } from "../../spotify/unknownNames";
import { getArtistNames, LikedTrack } from "./queries";
import { artistKey, normaliseTitle, songKey } from "./recordings";

export interface Song {
  id: string;
  album: string;
  /** Equal for the same song on another release. */
  song: string;
  isrc?: string;
}

const TRACK_FIELDS = {
  _id: 0,
  id: 1,
  name: 1,
  album: 1,
  isrc: 1,
  artists: { $slice: 1 },
} as const;

/** Tracks of the catalogue with what is needed to compare songs. */
export async function getSongs(filter: object): Promise<Song[]> {
  const tracks = await TrackModel.find(filter, TRACK_FIELDS).lean();
  const artists = await getArtistNames(
    tracks.flatMap((track) => track.artists),
  );
  // There are many songs per artist, and this runs for all played songs.
  const artistKeys = new Map(
    [...artists.values()].map((artist) => [artist.id, artistKey(artist)]),
  );
  return tracks.map(({ id, name, album, isrc, artists: [artistId] }) => ({
    id,
    album,
    isrc,
    song: isUnknownName(name)
      ? id
      : `${artistKeys.get(artistId!) ?? ""}|${normaliseTitle(name)}`,
  }));
}

/** Finds out if any release of a song is among the liked songs. */
export function createLikedMatcher(liked: LikedTrack[]) {
  const ids = new Set(liked.map((track) => track.id));
  const isrcs = new Set(liked.flatMap((track) => track.isrc ?? []));
  const songs = new Set(liked.map(songKey));
  return (track: { id: string; song: string; isrc?: string }) =>
    ids.has(track.id) ||
    (track.isrc !== undefined && isrcs.has(track.isrc)) ||
    songs.has(track.song);
}
