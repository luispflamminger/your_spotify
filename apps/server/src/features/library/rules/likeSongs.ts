import { z } from "zod";

import { isUnknownName } from "../../../spotify/unknownNames";
import { getTrackInfos, TrackInfo } from "../queries";
import { songKey } from "../recordings";
import { createLikedMatcher } from "../songs";
import { formatMonth, joinNames } from "../text";
import { daysAgo, PlayStats } from "../view";
import { defineRule } from "./types";

// Releases with fewer plays do not add much to a song.
const MIN_PLAYS_OF_RELEASE = 3;

export const likePlayedSongs = defineRule({
  action: "add",
  settings: z.object({
    minPlays: z.number().int().min(3).max(500).default(15),
    minDays: z.number().int().min(1).max(100).default(5),
  }),
  find: async (view, { minPlays, minDays }) => {
    const [plays, liked, hidden] = await Promise.all([
      view.playsOfYear(),
      view.liked(),
      view.hiddenArtists(),
    ]);
    const played = [...plays].filter(
      ([, stats]) => stats.plays >= MIN_PLAYS_OF_RELEASE,
    );
    const tracks = await getTrackInfos(played.map(([id]) => id));
    const isLiked = createLikedMatcher(liked);

    // The plays of a song can be spread over the single and the album.
    const songs = new Map<string, { track: TrackInfo; stats: PlayStats }[]>();
    for (const [id, stats] of played) {
      const track = tracks.get(id);
      if (
        track &&
        !isUnknownName(track.name) &&
        !track.artists.some((artist) => hidden.has(artist.id))
      ) {
        const song = songKey(track);
        songs.set(song, [...(songs.get(song) ?? []), { track, stats }]);
      }
    }

    const candidates = [...songs].flatMap(([song, releases]) => {
      if (
        releases.some(({ track }) =>
          isLiked({ id: track.id, song, isrc: track.isrc }),
        )
      ) {
        return [];
      }
      releases.sort((a, b) => b.stats.plays - a.stats.plays);
      const total = {
        song,
        aliases: releases.flatMap(({ track: { id, isrc } }) =>
          isrc ? [id, isrc] : [id],
        ),
        track: releases[0]!.track,
        plays: releases.reduce((sum, { stats }) => sum + stats.plays, 0),
        days: new Set(releases.flatMap(({ stats }) => [...stats.days])).size,
        lastPlayedAt: new Date(
          Math.max(
            ...releases.map(({ stats }) => stats.lastPlayedAt.getTime()),
          ),
        ),
      };
      return total.plays >= minPlays && total.days >= minDays ? [total] : [];
    });
    return candidates
      .sort((a, b) => b.plays - a.plays)
      .map(({ song, aliases, track, plays: count, days, lastPlayedAt }) => ({
        key: song,
        aliases,
        entry: {
          kind: "track",
          id: track.id,
          name: track.name,
          image: track.album.image,
        },
        subtitle: joinNames(
          track.artists.map((artist) => artist.name),
          3,
        ),
        reason: [
          `Played ${count} times on ${days} days in the last 12 months`,
          ...(lastPlayedAt < daysAgo(90)
            ? [`last in ${formatMonth(lastPlayedAt)}`]
            : []),
        ].join(", "),
      }));
  },
});
