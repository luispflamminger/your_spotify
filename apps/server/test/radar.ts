import { Types } from "mongoose";

import { RadarArtistModel } from "../src/database/Models";
import { nameKey } from "../src/features/radar/names";
import { BERLIN } from "../src/features/radar/settings";
import {
  ConcertSource,
  SourceEvent,
} from "../src/features/radar/sources/types";

/** Stores an artist as if the job had worked out the score. */
export async function watch(
  userId: string,
  name: string,
  {
    artistId = `artist-${nameKey(name)}`,
    ...changes
  }: { artistId?: string; score?: number; choice?: "pinned" | "muted" } = {},
) {
  await RadarArtistModel.create({
    owner: new Types.ObjectId(userId),
    artistId,
    artistIds: [artistId],
    name,
    key: nameKey(name),
    score: 60,
    listenedMs: 12 * 60 * 60 * 1000,
    likedSongs: 0,
    savedAlbums: 0,
    followed: true,
    ...changes,
  });
  return artistId;
}

export const concert = (
  title: string,
  day: string,
  changes: Partial<SourceEvent> = {},
): SourceEvent => ({
  key: `https://example.org/${nameKey(title)}/${day}`,
  url: `https://example.org/${nameKey(title)}/${day}`,
  title,
  day,
  time: "20:00",
  timeZone: BERLIN.timeZone,
  venue: "Kulturhalle",
  city: "Berlin",
  latitude: BERLIN.latitude,
  longitude: BERLIN.longitude,
  status: "scheduled",
  ...changes,
});

/** A source for concerts in Berlin. */
export const createSource = (
  answer: () => SourceEvent[],
  changes: Partial<ConcertSource> = {},
): ConcertSource => ({
  id: "trinity",
  provider: "trinity",
  name: "Trinity",
  homepage: "https://example.org",
  covers: "Some concerts",
  region: BERLIN,
  complete: true,
  fetch: async () => answer(),
  ...changes,
});
