import { Types } from "mongoose";
import { beforeEach, expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { Timesplit } from "../../tools/types";
import { AlbumModel, ArtistModel, InfosModel, TrackModel } from "../Models";
import { User } from "../schemas/user";
import { searchArtist } from "./artist";
import {
  getHistory,
  getListeningOf,
  getMostListenedOf,
  getRankOf,
  getRanks,
} from "./listening";
import {
  albumDateRatio,
  differentArtistsPer,
  findLongestSessions,
  getBest,
  ItemType,
} from "./stats";

const MINUTE = 60_000;
let user: User;

/** One play of song "a1" is by artist "a", from album "album-a". */
const play = (songId: string, playedAt: string, minutes = 3) => ({
  owner: user._id,
  id: songId,
  albumId: `album-${songId[0]}`,
  primaryArtistId: songId[0]!,
  artistIds: [songId[0]!],
  durationMs: minutes * MINUTE,
  played_at: new Date(playedAt),
});

beforeEach(async () => {
  ({ user } = await createTestUser());
  user.settings.timezone = "Europe/Berlin";
  for (const letter of ["a", "b", "c"]) {
    await ArtistModel.create({ id: letter, name: `Artist ${letter}` });
    await AlbumModel.create({
      id: `album-${letter}`,
      name: `Album ${letter}`,
      artists: [letter],
      images: [{ url: `${letter}.jpg`, width: 300, height: 300 }],
      // Albums from an import do not have a date yet.
      release_date: { a: "2000-05-01", b: "2010" }[letter],
    });
    for (const number of [1, 2]) {
      await TrackModel.create({
        id: `${letter}${number}`,
        name: `Song ${letter}${number}`,
        album: `album-${letter}`,
        artists: [letter],
      });
    }
  }
});

test("listening of an artist: totals, months and habits in the user's timezone", async () => {
  await InfosModel.insertMany([
    // 23:30 UTC is already the next day, and the next month, in Berlin.
    play("a1", "2024-01-31T23:30:00Z"),
    play("a1", "2024-02-05T10:00:00Z"),
    play("a2", "2024-06-03T18:00:00Z", 4),
    play("b1", "2024-06-03T19:00:00Z"),
  ]);

  const listening = await getListeningOf(ItemType.artist, user, "a");

  expect(listening?.total).toEqual({
    count: 3,
    duration_ms: 10 * MINUTE,
    songs: 2,
  });
  expect(
    listening?.months.map(({ _id, count }) => ({ ..._id, count })),
  ).toEqual([
    { year: 2024, month: 2, count: 2 },
    { year: 2024, month: 6, count: 1 },
  ]);
  expect(listening?.hours[0]?._id).toEqual({ weekday: 1, hour: 11 });
  expect(listening?.first.track.name).toBe("Song a1");
  expect(listening?.first.track.full_album.name).toBe("Album a");
  expect(listening?.recent.map((entry) => entry.id)).toEqual([
    "a2",
    "a1",
    "a1",
  ]);
});

test("listening of an artist without plays is null", async () => {
  expect(await getListeningOf(ItemType.artist, user, "a")).toBeNull();
});

test("most listened songs have their album, and other users do not count", async () => {
  await InfosModel.insertMany([
    play("a1", "2024-01-01T10:00:00Z"),
    play("a2", "2024-01-01T11:00:00Z"),
    play("a2", "2024-01-01T12:00:00Z"),
    { ...play("a1", "2024-01-01T13:00:00Z"), owner: new Types.ObjectId() },
  ]);

  const songs = await getMostListenedOf(ItemType.artist, user, "a", "track", 5);

  expect(songs.map((song) => [song.track.name, song.count])).toEqual([
    ["Song a2", 2],
    ["Song a1", 1],
  ]);
  expect(songs[0].track.album.name).toBe("Album a");
});

test("rank with neighbours, songs with the picture of their album", async () => {
  await InfosModel.insertMany([
    play("a1", "2024-01-01T10:00:00Z"),
    play("a1", "2024-01-01T11:00:00Z"),
    play("b1", "2024-01-01T12:00:00Z"),
  ]);

  const rank = await getRankOf(ItemType.track, user, "b1");

  expect(rank).toMatchObject({ rank: 2, total: 2 });
  expect(rank?.neighbours).toEqual([
    {
      id: "a1",
      name: "Song a1",
      rank: 1,
      count: 2,
      images: [expect.objectContaining({ url: "a.jpg" })],
    },
    expect.objectContaining({ id: "b1", rank: 2, count: 1 }),
  ]);
  expect(await getRankOf(ItemType.track, user, "c1")).toBeNull();
});

test("rankings follow the metric, also for the ranks of another time", async () => {
  await InfosModel.insertMany([
    play("a1", "2024-01-01T10:00:00Z", 2),
    play("a1", "2024-01-01T11:00:00Z", 2),
    play("b1", "2024-01-01T12:00:00Z", 9),
  ]);
  const start = new Date("2024-01-01");
  const end = new Date("2024-01-02");
  const ids = ["a1", "b1", "c1"];

  const byPlays = await getRanks(
    ItemType.track,
    user,
    start,
    end,
    ids,
    "number",
  );
  const byTime = await getRanks(
    ItemType.track,
    user,
    start,
    end,
    ids,
    "duration",
  );
  const best = await getBest(
    ItemType.track,
    user,
    start,
    end,
    10,
    0,
    "duration",
  );

  expect(byPlays).toEqual({ total: 2, ranks: { a1: 1, b1: 2 } });
  expect(byTime).toEqual({ total: 2, ranks: { a1: 2, b1: 1 } });
  expect(best.map((item) => item.track.id)).toEqual(["b1", "a1"]);
});

test("history has whole day totals, also when a page ends within a day", async () => {
  await InfosModel.insertMany([
    play("a1", "2024-03-01T09:00:00Z"),
    play("a2", "2024-03-02T09:00:00Z"),
    play("b1", "2024-03-02T10:00:00Z"),
    // In Berlin, this is the 3rd of March.
    play("b2", "2024-03-02T23:30:00Z"),
  ]);

  const { plays, days } = await getHistory(user._id.toString(), {
    start: new Date(0),
    end: new Date("2024-04-01"),
    offset: 0,
    number: 2,
    timezone: "Europe/Berlin",
  });

  expect(plays.map((entry) => entry.day)).toEqual(["2024-03-03", "2024-03-02"]);
  expect(days.map((day) => [day._id, day.count])).toEqual([
    ["2024-03-03", 1],
    ["2024-03-02", 2],
  ]);
});

test("sessions end after ten minutes without music", () => {
  const start = Date.parse("2024-01-01T10:00:00Z");
  const at = (minute: number) => ({
    played_at: new Date(start + minute * MINUTE),
    durationMs: 3 * MINUTE,
  });

  const sessions = findLongestSessions(
    [at(0), at(5), at(30), at(33), at(45), at(100)],
    2,
  );

  expect(sessions.map((session) => session.length / MINUTE)).toEqual([15, 5]);
  expect(findLongestSessions([], 2)).toEqual([]);
});

test("average release year leaves out albums without a date", async () => {
  await InfosModel.insertMany([
    play("a1", "2024-01-01T10:00:00Z"),
    play("b1", "2024-01-01T11:00:00Z"),
    play("c1", "2024-01-01T12:00:00Z"),
  ]);
  const range = [new Date("2024-01-01"), new Date("2024-02-01")] as const;

  expect(await albumDateRatio(user, ...range, Timesplit.month)).toEqual([
    { _id: { year: 2024, month: 1 }, totalYear: 2005, count: 2 },
  ]);
  expect(await differentArtistsPer(user, ...range, Timesplit.all)).toEqual([
    { _id: null, differents: 3 },
  ]);
});

test("search finds names with special characters, best matches first", async () => {
  await ArtistModel.create([
    { id: "x1", name: "The (Band) Extended" },
    { id: "x2", name: "(Band)" },
    { id: "x3", name: "Banda" },
  ]);

  const found = await searchArtist("(band");

  expect(found.map((artist) => artist.id)).toEqual(["x2", "x1"]);
});
