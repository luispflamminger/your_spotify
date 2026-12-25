import { insertNew } from "../../database/insertNew";
import { AlbumModel, ArtistModel, TrackModel } from "../../database/Models";
import { Album } from "../../database/schemas/album";
import { Artist } from "../../database/schemas/artist";
import { Track } from "../../database/schemas/track";
import {
  albumSearchUrl,
  artistSearchUrl,
  localAlbumId,
  localArtistId,
} from "../../spotify/localIds";
import { NameIndex, loadNameIndex } from "../../spotify/nameIndex";
import { longWriteDbLock } from "../lock";
import { chunk } from "../misc";
import { ExportedPlay } from "./exportedPlays";

const INSERT_BATCH = 1000;
// Spotify's reason for a play that reached the end of the track.
const TRACK_DONE = "trackdone";
// Plays of the whole track differ by some milliseconds.
const SAME_LENGTH_MS = 1000;

interface ExportedTrack {
  name: string;
  artistName: string;
  albumName: string;
  /** Listening times of the plays that reached the end of the track. */
  completeMs: number[];
  longestMs: number;
}

/**
 * Estimates the length of a track from its plays. The listening time of a
 * complete play is longer than the track when the user went back in it, so
 * the longest time counts only if a second play confirms it.
 */
export function estimateDuration({
  completeMs,
  longestMs,
}: Pick<ExportedTrack, "completeMs" | "longestMs">) {
  const times = completeMs.toSorted((a, b) => b - a);
  const confirmed = times.find(
    (time, i) => time - (times[i + 1] ?? -Infinity) <= SAME_LENGTH_MS,
  );
  return confirmed ?? times[0] ?? longestMs;
}

/** The tracks of an extended streaming history, without their plays. */
export class ExportedCatalog {
  private readonly tracks = new Map<string, ExportedTrack>();

  add(play: ExportedPlay) {
    let track = this.tracks.get(play.trackId);
    if (!track) {
      track = {
        name: play.trackName,
        artistName: play.artistName,
        albumName: play.albumName,
        completeMs: [],
        longestMs: 0,
      };
      this.tracks.set(play.trackId, track);
    }
    track.longestMs = Math.max(track.longestMs, play.msPlayed);
    if (play.details.reasonEnd === TRACK_DONE) {
      track.completeMs.push(play.msPlayed);
    }
  }

  /**
   * Stores the tracks that are not in the database as provisional tracks,
   * with the albums and artists that they need. Albums and artists that are
   * stored already are found by name.
   */
  async store() {
    // One lock for everything: a merge in between could delete an artist that
    // the next tracks refer to.
    await longWriteDbLock.run(async () => {
      const stored = new Set(
        (await TrackModel.find({}, { _id: 0, id: 1 }).lean()).map(
          (track) => track.id,
        ),
      );
      const names = await loadNameIndex();
      const artists = new Map<string, Artist>();
      const albums = new Map<string, Album>();
      const tracks: Track[] = [];
      for (const [id, track] of this.tracks) {
        if (stored.has(id)) {
          continue;
        }
        const { albumId, artistId } = findOrCreate(
          track,
          names,
          albums,
          artists,
        );
        tracks.push(provisionalTrack(id, track, albumId, artistId));
      }
      // Artists before albums before tracks, so that no stored document ever
      // refers to a missing one.
      for (const part of chunk([...artists.values()], INSERT_BATCH)) {
        await insertNew(ArtistModel, part);
      }
      for (const part of chunk([...albums.values()], INSERT_BATCH)) {
        await insertNew(AlbumModel, part);
      }
      for (const part of chunk(tracks, INSERT_BATCH)) {
        await insertNew(TrackModel, part);
      }
    });
  }
}

/**
 * Returns the IDs for the album and artist of a track. Adds provisional ones
 * to `albums` and `artists` if no real one has the name.
 */
function findOrCreate(
  { artistName, albumName }: ExportedTrack,
  { artistIdByLocalId, albumByLocalId }: NameIndex,
  albums: Map<string, Album>,
  artists: Map<string, Artist>,
) {
  const newAlbumId = localAlbumId(artistName, albumName);
  const knownAlbum = albumByLocalId.get(newAlbumId);
  if (knownAlbum) {
    // The album also tells apart several artists with the same name.
    return { albumId: knownAlbum.id, artistId: knownAlbum.artistId };
  }

  const newArtistId = localArtistId(artistName);
  const artistId = artistIdByLocalId.get(newArtistId) ?? newArtistId;
  if (artistId === newArtistId && !artists.has(newArtistId)) {
    artists.set(newArtistId, provisionalArtist(newArtistId, artistName));
  }
  if (!albums.has(newAlbumId)) {
    albums.set(
      newAlbumId,
      provisionalAlbum(newAlbumId, albumName, artistName, artistId),
    );
  }
  return { albumId: newAlbumId, artistId };
}

// The provisional documents lack the fields that the history does not have.

const provisionalArtist = (id: string, name: string) =>
  ({
    id,
    name,
    type: "artist",
    genres: [],
    images: [],
    external_urls: { spotify: artistSearchUrl(name) },
    provisional: true,
  }) as unknown as Artist;

const provisionalAlbum = (
  id: string,
  name: string,
  artistName: string,
  artistId: string,
) =>
  ({
    id,
    name,
    type: "album",
    artists: [artistId],
    genres: [],
    images: [],
    copyrights: [],
    external_urls: { spotify: albumSearchUrl(artistName, name) },
    provisional: true,
  }) as unknown as Album;

const provisionalTrack = (
  id: string,
  track: ExportedTrack,
  albumId: string,
  artistId: string,
) =>
  ({
    id,
    name: track.name,
    type: "track",
    album: albumId,
    artists: [artistId],
    duration_ms: estimateDuration(track),
    is_local: false,
    uri: `spotify:track:${id}`,
    href: `https://api.spotify.com/v1/tracks/${id}`,
    external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    provisional: true,
  }) as unknown as Track;
