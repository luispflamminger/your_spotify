import { Types } from "mongoose";
import { vi } from "vitest";

import { RadarArtistModel } from "../src/database/Models";
import { syncConcerts } from "../src/features/radar/concertSync";
import { FoundEvent, jamBaseApi, Removal } from "../src/features/radar/jambase";
import { nameKey } from "../src/features/radar/names";
import { radarSettings } from "../src/features/radar/settings";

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

const BERLIN = {
  city: "Berlin",
  country: "DE",
  latitude: 52.52,
  longitude: 13.405,
  timeZone: "Europe/Berlin",
};

export const liveInBerlin = (userId: string) =>
  radarSettings.update(userId, { place: BERLIN });

export const act = (name: string, role: "main" | "support" = "main") => ({
  jamBaseId: `jambase:${nameKey(name)}`,
  name,
  key: nameKey(name),
  role,
});

export const concert = (
  title: string,
  day: string,
  changes: Partial<FoundEvent> = {},
): FoundEvent => ({
  key: `jambase:${nameKey(title)}:${day}`,
  url: `https://www.jambase.com/show/${nameKey(title)}-${day}`,
  title,
  day,
  lastDay: day,
  time: "20:00",
  timeZone: BERLIN.timeZone,
  festival: false,
  venue: "Kulturhalle",
  city: "Berlin",
  latitude: BERLIN.latitude,
  longitude: BERLIN.longitude,
  artists: [act(title)],
  status: "scheduled",
  ...changes,
});

/** Reads concerts as if JamBase had these events. Knows no Spotify IDs. */
export async function readConcerts(
  events: FoundEvent[],
  now = new Date(),
  { removals = [] }: { removals?: Removal[] } = {},
) {
  vi.spyOn(jamBaseApi, "getArtistIds").mockResolvedValue(new Map());
  const getEvents = vi
    .spyOn(jamBaseApi, "getEvents")
    .mockImplementation(async ({ kind }) => ({
      events: events.filter(({ festival }) => kind === "concerts" || festival),
      removals,
      pages: 1,
    }));
  getEvents.mockClear();
  await syncConcerts(now);
  return getEvents.mock.calls.map(([query]) => query);
}
