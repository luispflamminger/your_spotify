import { Types } from "mongoose";

import {
  ArtistModel,
  InfosModel,
  RadarArtistModel,
  RadarProfileModel,
} from "../../database/Models";
import { basicMatch } from "../../database/queries/statsTools";
import {
  ArtistChoice,
  RadarArtist,
  RadarSimilarArtist,
} from "../../database/schemas/radar";
import { HAS_NAME } from "../../spotify/unknownNames";
import { YourSpotifyError } from "../../tools/errors/error";
import { getGenreProfile, getSimilarArtists } from "../genres";
import { getFollowedArtists, getLikedTracks, getSavedAlbums } from "../library";
import { nameKey } from "./names";

const HOUR_MS = 60 * 60 * 1000;
const YEAR_MS = 365.25 * 24 * HOUR_MS;
/** Listening time counts half after two years. */
const HALF_LIFE_YEARS = 2;

/**
 * From this score on, an artist is watched: about 90 minutes of listening in
 * the last year, or two liked songs and 40 minutes.
 */
export const WATCH_SCORE = 15;
/** Clear favourites: good enough evidence for a short or common name. */
export const STRONG_SCORE = 40;
const FOLLOWED_POINTS = 20;

export const isWatched = ({
  score,
  choice,
}: Pick<RadarArtist, "score" | "choice">) =>
  choice === "pinned" || (choice !== "muted" && score >= WATCH_SCORE);

/** The roots keep one signal from hiding all others. */
export const getScore = (signals: {
  /** Listening time in hours, recent years weighted higher. */
  recentHours: number;
  likedSongs: number;
  savedAlbums: number;
  followed: boolean;
}) =>
  Math.round(
    12 * Math.sqrt(signals.recentHours) +
      5 * Math.sqrt(signals.likedSongs) +
      8 * Math.sqrt(signals.savedAlbums) +
      (signals.followed ? FOLLOWED_POINTS : 0),
  );

const plural = (count: number, one: string) =>
  `${count.toLocaleString("en")} ${count === 1 ? one : `${one}s`}`;

/** For example "41 h of listening, followed, 12 liked songs". */
export function describeInterest(
  artist: Pick<
    RadarArtist,
    "listenedMs" | "likedSongs" | "savedAlbums" | "followed" | "choice"
  >,
) {
  const minutes = Math.round(artist.listenedMs / 60_000);
  const reasons = [
    ...(minutes >= 60
      ? [`${Math.round(minutes / 60).toLocaleString("en")} h of listening`]
      : minutes >= 5
        ? [`${minutes} min of listening`]
        : []),
    ...(artist.followed ? ["followed"] : []),
    ...(artist.likedSongs > 0 ? [plural(artist.likedSongs, "liked song")] : []),
    ...(artist.savedAlbums > 0
      ? [plural(artist.savedAlbums, "saved album")]
      : []),
  ].slice(0, 3);
  return artist.choice === "pinned"
    ? ["pinned", ...reasons].join(", ")
    : reasons.join(", ");
}

interface Signals {
  listenedMs: number;
  recentHours: number;
  likedSongs: number;
  savedAlbums: number;
  followed: boolean;
}

async function getSignals(userId: string, now: Date) {
  const signals = new Map<string, Signals>();
  const of = (id: string) => {
    let entry = signals.get(id);
    if (!entry) {
      entry = {
        listenedMs: 0,
        recentHours: 0,
        likedSongs: 0,
        savedAlbums: 0,
        followed: false,
      };
      signals.set(id, entry);
    }
    return entry;
  };
  const [plays, liked, saved, followed] = await Promise.all([
    InfosModel.aggregate<{
      _id: { artistId: string; yearsAgo: number };
      ms: number;
    }>([
      ...basicMatch(userId, new Date(0), now),
      {
        $group: {
          _id: {
            artistId: "$primaryArtistId",
            yearsAgo: {
              $floor: {
                $divide: [{ $subtract: [now, "$played_at"] }, YEAR_MS],
              },
            },
          },
          ms: { $sum: { $ifNull: ["$msPlayed", "$durationMs"] } },
        },
      },
    ]),
    getLikedTracks(userId),
    getSavedAlbums(userId),
    getFollowedArtists(userId),
  ]);
  for (const { _id, ms } of plays) {
    if (_id.artistId) {
      const entry = of(_id.artistId);
      entry.listenedMs += ms;
      entry.recentHours +=
        (ms / HOUR_MS) * 0.5 ** (_id.yearsAgo / HALF_LIFE_YEARS);
    }
  }
  for (const { artists } of liked) {
    if (artists[0]) {
      of(artists[0].id).likedSongs += 1;
    }
  }
  for (const { artists } of saved) {
    if (artists[0]) {
      of(artists[0].id).savedAlbums += 1;
    }
  }
  for (const { id } of followed) {
    of(id).followed = true;
  }
  return signals;
}

const isLocal = (id: string) => id.startsWith("local-");

/**
 * The same artist can have a real ID and local ones, because the streaming
 * history gives only names. Two real IDs with one name are two artists.
 */
function groupIds(
  artists: { id: string; name: string }[],
  signals: Map<string, Signals>,
) {
  const byName = new Map<string, { id: string; name: string }[]>();
  for (const artist of artists) {
    const key = nameKey(artist.name);
    byName.set(key, [...(byName.get(key) ?? []), artist]);
  }
  const time = (id: string) => signals.get(id)?.listenedMs ?? 0;
  return [...byName.entries()].flatMap(([key, sameName]) => {
    const sorted = sameName.toSorted((a, b) => time(b.id) - time(a.id));
    const real = sorted.filter(({ id }) => !isLocal(id));
    const local = sorted.filter(({ id }) => isLocal(id)).map(({ id }) => id);
    const [main, ...others] = real.length > 0 ? real : [sorted[0]!];
    return [
      { ...main!, key, ids: [...new Set([main!.id, ...local])] },
      ...others.map((artist) => ({ ...artist, key, ids: [artist.id] })),
    ];
  });
}

/** Works out the score of each artist that the user has something to do with. */
export async function updateArtists(userId: string, now = new Date()) {
  const owner = new Types.ObjectId(userId);
  const signals = await getSignals(userId, now);
  const [names, choices] = await Promise.all([
    ArtistModel.find(
      {
        id: { $in: [...signals.keys()] },
        name: { $nin: [...HAS_NAME.$nin, "Various Artists"] },
      },
      { _id: 0, id: 1, name: 1 },
    ).lean<{ id: string; name: string }[]>(),
    RadarArtistModel.find({ owner, choice: { $exists: true } }).lean(),
  ]);
  const artists = groupIds(names, signals).map(({ id, name, key, ids }) => {
    const parts = ids.map((entry) => signals.get(entry)!);
    const sum = (field: "listenedMs" | "likedSongs" | "savedAlbums") =>
      parts.reduce((total, part) => total + part[field], 0);
    const combined = {
      listenedMs: Math.round(sum("listenedMs")),
      likedSongs: sum("likedSongs"),
      savedAlbums: sum("savedAlbums"),
      followed: parts.some((part) => part.followed),
    };
    const recentHours = parts.reduce(
      (total, part) => total + part.recentHours,
      0,
    );
    return {
      owner,
      artistId: id,
      artistIds: ids,
      name,
      key,
      ...combined,
      score: getScore({ ...combined, recentHours }),
    };
  });

  // The choice stays when a local ID becomes a real one.
  const rows: RadarArtist[] = artists.map((artist) => {
    const chosen = choices.find((entry) =>
      entry.artistIds.some((id) => artist.artistIds.includes(id)),
    );
    return chosen ? { ...artist, choice: chosen.choice } : artist;
  });
  const known = new Set(rows.flatMap(({ artistIds }) => artistIds));
  const orphans = choices.filter(
    ({ artistIds }) => !artistIds.some((id) => known.has(id)),
  );
  // Artists far below the limit are not needed: they are most of all.
  const kept = rows.filter(
    ({ score, choice }) => choice || score >= WATCH_SCORE / 3,
  );
  await RadarArtistModel.bulkWrite(
    kept.map((row) => ({
      replaceOne: {
        filter: { owner, artistId: row.artistId },
        replacement: row,
        upsert: true,
      },
    })),
    { ordered: false },
  );
  await RadarArtistModel.deleteMany({
    owner,
    artistId: { $nin: [...kept, ...orphans].map(({ artistId }) => artistId) },
  });
  await updateTaste(userId, now);
  return kept.filter(isWatched).length;
}

const FAVOURITES = 80;
const MAX_SIMILAR = 600;
const MIN_SIMILARITY = 0.3;
const MAIN_GENRE_SHARE = 0.04;
const TASTE_YEARS = 2;

/**
 * The genres that somebody likes most. Who listens to a bit of everything has
 * no genre with a large share, so there half of the largest one is enough.
 */
export function pickMainGenres<T extends { share: number }>(genres: T[]) {
  const largest = Math.max(0, ...genres.map(({ share }) => share));
  const limit = Math.min(MAIN_GENRE_SHARE, largest / 2);
  return genres.filter(({ share }) => share > 0 && share >= limit);
}

/** Prepares what "Might interest you" needs, because it is slow to work out. */
async function updateTaste(userId: string, now: Date) {
  const favourites = await RadarArtistModel.find({
    owner: new Types.ObjectId(userId),
    choice: { $ne: "muted" },
    score: { $gte: WATCH_SCORE },
  })
    .sort({ score: -1 })
    .limit(FAVOURITES)
    .lean();
  const idsWithName = new Map(
    favourites.flatMap(({ artistIds, name }) =>
      artistIds.map((id) => [id, name] as const),
    ),
  );
  const [similarities, profile] = await Promise.all([
    getSimilarArtists([...idsWithName.keys()]),
    getGenreProfile(userId, {
      start: new Date(now.getTime() - TASTE_YEARS * YEAR_MS),
      end: now,
    }),
  ]);
  const similar = new Map<string, RadarSimilarArtist>();
  // The best favourites come first, so their names come first too.
  for (const [id, favourite] of idsWithName) {
    for (const artist of similarities.get(id) ?? []) {
      if (artist.score < MIN_SIMILARITY) {
        continue;
      }
      const key = nameKey(artist.name);
      const entry = similar.get(key) ?? {
        name: artist.name,
        key,
        similarTo: [],
        score: 0,
      };
      if (!entry.similarTo.includes(favourite)) {
        entry.similarTo.push(favourite);
        entry.score += artist.score;
      }
      similar.set(key, entry);
    }
  }
  await RadarProfileModel.updateOne(
    { owner: new Types.ObjectId(userId) },
    {
      $set: {
        updatedAt: now,
        similar: [...similar.values()]
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_SIMILAR),
        genres: pickMainGenres(profile.genres).map(
          ({ genre, label, share }) => ({ genre, label, share }),
        ),
      },
    },
    { upsert: true },
  );
}

class UnknownArtistError extends YourSpotifyError {
  type = "NOT_FOUND" as const;
  code = "UNKNOWN_ARTIST";
}

/** Pins or mutes an artist, or lets the score decide again. */
export async function chooseArtist(
  userId: string,
  artistId: string,
  choice: ArtistChoice | null,
) {
  const owner = new Types.ObjectId(userId);
  const update = choice
    ? { $set: { choice } }
    : { $unset: { choice: 1 as const } };
  const { matchedCount } = await RadarArtistModel.updateOne(
    { owner, artistIds: artistId },
    update,
  );
  if (matchedCount > 0) {
    return;
  }
  const artist = await ArtistModel.findOne({ id: artistId }).lean();
  if (!artist) {
    throw new UnknownArtistError("This artist is not known");
  }
  if (choice) {
    await RadarArtistModel.create({
      owner,
      artistId,
      artistIds: [artistId],
      name: artist.name,
      key: nameKey(artist.name),
      score: 0,
      choice,
    });
  }
}
