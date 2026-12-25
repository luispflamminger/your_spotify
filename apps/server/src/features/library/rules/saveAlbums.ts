import { z } from "zod";

import { isLocalId } from "../../../spotify/localIds";
import { isUnknownName } from "../../../spotify/unknownNames";
import { uniqBy } from "../../../tools/misc";
import { albumKey, getAlbumCoverage } from "../albumCoverage";
import { joinNames } from "../text";
import { defineRule } from "./types";

export const saveLikedAlbums = defineRule({
  action: "add",
  settings: z.object({
    minLikedPercent: z.number().int().min(10).max(100).default(60),
    minTracks: z.number().int().min(2).max(50).default(4),
  }),
  find: async (view, { minLikedPercent, minTracks }) => {
    const [liked, saved, hidden] = await Promise.all([
      view.liked(),
      view.saved(),
      view.hiddenArtists(),
    ]);
    const savedKeys = new Set(saved.map(albumKey));
    const albums = uniqBy(
      liked.map((track) => track.album),
      (album) => album.id,
    ).filter(
      (album) =>
        !isLocalId(album.id) &&
        !isUnknownName(album.name) &&
        album.type !== "compilation" &&
        (album.totalTracks ?? 0) >= minTracks &&
        !savedKeys.has(albumKey(album)) &&
        !album.artists.some((artist) => hidden.has(artist.id)),
    );
    const coverage = await getAlbumCoverage(view, albums);
    const candidates = albums
      .map((album) => {
        // With songs of other editions, there can be more than on this one.
        const likedSongs = Math.min(
          coverage.get(albumKey(album))?.liked ?? 0,
          album.totalTracks!,
        );
        return { album, likedSongs, share: likedSongs / album.totalTracks! };
      })
      .filter(({ share }) => share * 100 >= minLikedPercent)
      .sort((a, b) => b.share - a.share || b.likedSongs - a.likedSongs);
    // One edition of an album is enough.
    return uniqBy(candidates, ({ album }) => albumKey(album)).map(
      ({ album, likedSongs }) => ({
        key: albumKey(album),
        aliases: albums
          .filter((other) => albumKey(other) === albumKey(album))
          .map(({ id }) => id),
        entry: {
          kind: "album",
          id: album.id,
          name: album.name,
          image: album.image,
        },
        subtitle: joinNames(
          album.artists.map((artist) => artist.name),
          3,
        ),
        reason:
          likedSongs === album.totalTracks
            ? `You like all ${album.totalTracks} songs`
            : `You like ${likedSongs} of ${album.totalTracks} songs`,
      }),
    );
  },
});
