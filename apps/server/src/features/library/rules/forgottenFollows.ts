import { z } from "zod";

import { InfosModel } from "../../../database/Models";
import { simplify } from "../recordings";
import { formatMonth } from "../text";
import { daysAgo, getIdsByArtistName } from "../view";
import { defineRule } from "./types";

/** Finds followed artists that the user no longer listens to. */
export const unfollowForgottenArtists = defineRule({
  action: "remove",
  manualOnly: true,
  settings: z.object({
    yearsWithoutPlay: z.number().int().min(1).max(10).default(2),
  }),
  find: async (view, { yearsWithoutPlay }) => {
    const since = daysAgo(365 * yearsWithoutPlay);
    const [firstPlayedAt, followed, liked, saved] = await Promise.all([
      view.firstPlayedAt(),
      view.followed(),
      view.liked(),
      view.saved(),
    ]);
    // Without plays from before that time, nobody knows what was forgotten.
    if (!firstPlayedAt || firstPlayedAt > since) {
      return [];
    }
    // An artist with a saved album stays: another rule follows such artists.
    const inLibrary = new Set(
      [...liked, ...saved]
        .flatMap((item) => item.artists)
        .map((artist) => artist.id),
    );
    const candidates = followed.filter(
      ({ id, addedAt }) =>
        !inLibrary.has(id) && (addedAt === undefined || addedAt < since),
    );
    const ids = await getIdsByArtistName(
      candidates.map((artist) => artist.name),
    );
    const lastPlays = await Promise.all(
      candidates.map((artist) =>
        InfosModel.findOne(
          {
            owner: view.userId,
            artistIds: { $in: ids.get(simplify(artist.name)) ?? [artist.id] },
          },
          { played_at: 1 },
        )
          .sort({ played_at: -1 })
          .lean(),
      ),
    );
    return candidates
      .map((artist, i) => ({ artist, lastPlayedAt: lastPlays[i]?.played_at }))
      .filter(({ lastPlayedAt }) => !lastPlayedAt || lastPlayedAt < since)
      .sort(
        (a, b) =>
          (a.lastPlayedAt?.getTime() ?? 0) - (b.lastPlayedAt?.getTime() ?? 0),
      )
      .map(({ artist: { id, name, image }, lastPlayedAt }) => ({
        key: id,
        entry: { kind: "artist", id, name, image },
        reason: lastPlayedAt
          ? `Last played in ${formatMonth(lastPlayedAt)}, and no liked songs`
          : "Never played, and no liked songs",
      }));
  },
});
