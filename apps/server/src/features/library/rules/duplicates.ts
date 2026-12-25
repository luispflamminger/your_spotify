import { z } from "zod";

import { albumKey } from "../albumCoverage";
import { PlayCount } from "../playHistory";
import { LikedTrack } from "../queries";
import { groupSameRecordings } from "../recordings";
import { joinNames } from "../text";
import { defineRule, SongVersion } from "./types";

const ALBUM_TYPES = ["album", "single", "compilation"];

const rankOfType = (track: LikedTrack) => {
  const rank = ALBUM_TYPES.indexOf(track.album.type);
  return rank === -1 ? ALBUM_TYPES.length : rank;
};

function explain(best: LikedTrack, others: LikedTrack[]) {
  const count = others.length + 1;
  const times = count === 2 ? "twice" : `${count} times`;
  if (others.every((track) => track.album.id === best.album.id)) {
    return `Liked ${times} on the same release`;
  }
  if (others.every((track) => albumKey(track.album) === albumKey(best.album))) {
    return `Liked ${times}, on different editions of the same release`;
  }
  if (
    best.album.type === "album" &&
    others.every((track) => track.album.type === "single")
  ) {
    return `Liked ${times}: on the album and as a single`;
  }
  return `Liked ${times} on different releases`;
}

/** Finds songs that are liked more than once and suggests which one to keep. */
export const removeDuplicates = defineRule({
  action: "remove",
  manualOnly: true,
  settings: z.object({}),
  find: async (view) => {
    const [liked, plays] = await Promise.all([view.liked(), view.plays()]);
    const playsOf = (track: LikedTrack) =>
      (plays.get(track.id) as PlayCount | undefined)?.plays ?? 0;
    const toVersion = (track: LikedTrack): SongVersion => ({
      id: track.id,
      name: track.name,
      album: track.album.name,
      albumType: track.album.type,
      image: track.album.image,
      releaseDate: track.album.releaseDate,
      durationMs: track.durationMs,
      addedAt: track.addedAt,
      plays: playsOf(track),
    });
    return groupSameRecordings(liked).map((group) => {
      // Prefer the album, then the release that the user plays, then the one
      // that was liked first.
      const [best, ...others] = group.toSorted(
        (a, b) =>
          rankOfType(a) - rankOfType(b) ||
          playsOf(b) - playsOf(a) ||
          a.addedAt.getTime() - b.addedAt.getTime(),
      ) as [LikedTrack, ...LikedTrack[]];
      return {
        key: group
          .map((track) => track.id)
          .sort()
          .join("+"),
        entry: {
          kind: "track",
          id: best.id,
          name: best.name,
          image: best.album.image,
        },
        subtitle: joinNames(
          best.artists.map((artist) => artist.name),
          3,
        ),
        reason: explain(best, others),
        versions: [best, ...others].map(toVersion),
      };
    });
  },
});
