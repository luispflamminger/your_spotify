import { AlbumModel, ArtistModel, TrackModel } from "../database/Models";
import { NOT_LOCAL_ID, localAlbumId, localArtistId } from "./localIds";
import { isUnknownName } from "./unknownNames";

interface KnownAlbum {
  id: string;
  /** The artist of the album whose name is part of the local ID. */
  artistId: string;
}

/**
 * All stored real artists and albums by the local ID that their names lead
 * to. If several have the same name, the one with the most stored tracks
 * wins: it is most likely the one that the user listens to, and the metadata
 * of a track corrects a wrong guess later.
 */
export async function loadNameIndex() {
  const [artists, albums, tracks] = await Promise.all([
    ArtistModel.find({ id: NOT_LOCAL_ID }, { _id: 0, id: 1, name: 1 }).lean(),
    AlbumModel.find(
      { id: NOT_LOCAL_ID },
      { _id: 0, id: 1, name: 1, artists: 1 },
    ).lean(),
    TrackModel.find(
      { provisional: { $ne: true } },
      { _id: 0, album: 1, artists: 1 },
    ).lean(),
  ]);

  const trackCounts = new Map<string, number>();
  for (const track of tracks) {
    for (const id of [track.album, ...track.artists]) {
      trackCounts.set(id, (trackCounts.get(id) ?? 0) + 1);
    }
  }
  const isBetter = (id: string, current: string | undefined) => {
    if (!current) {
      return true;
    }
    const difference =
      (trackCounts.get(id) ?? 0) - (trackCounts.get(current) ?? 0);
    // Compare the IDs too, so that the result does not depend on the order.
    return difference === 0 ? id < current : difference > 0;
  };

  const artistIdByLocalId = new Map<string, string>();
  const artistNames = new Map<string, string>();
  for (const { id, name } of artists) {
    if (isUnknownName(name)) {
      continue;
    }
    artistNames.set(id, name);
    const localId = localArtistId(name);
    if (isBetter(id, artistIdByLocalId.get(localId))) {
      artistIdByLocalId.set(localId, id);
    }
  }

  const albumByLocalId = new Map<string, KnownAlbum>();
  for (const { id, name, artists: artistIds } of albums) {
    if (isUnknownName(name)) {
      continue;
    }
    for (const artistId of artistIds) {
      const artistName = artistNames.get(artistId);
      if (artistName === undefined) {
        continue;
      }
      const localId = localAlbumId(artistName, name);
      if (isBetter(id, albumByLocalId.get(localId)?.id)) {
        albumByLocalId.set(localId, { id, artistId });
      }
    }
  }
  return { artistIdByLocalId, albumByLocalId };
}

export type NameIndex = Awaited<ReturnType<typeof loadNameIndex>>;
