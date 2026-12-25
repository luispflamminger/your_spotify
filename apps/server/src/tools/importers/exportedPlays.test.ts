import { expect, test } from "vitest";

import {
  exportEntry,
  trackIdOf,
  writeExport,
} from "../../../test/exportEntries";
import { estimateDuration } from "./exportedCatalog";
import { readExportFile, toPlatform } from "./exportedPlays";

test.each([
  ["ios", "ios"],
  ["iOS 15.0.2 (iPhone12,1)", "ios"],
  ["Android OS 8.0.0 API 26 (OnePlus, ONEPLUS A3003)", "android"],
  ["Windows 10 (10.0.19041; x64; AppX)", "windows"],
  ["osx", "mac"],
  ["OS X 10.15.7 [x86 8]", "mac"],
  ["Linux [x86-64 0]", "linux"],
  ["web_player windows 10;chrome 79.0.3945.79;desktop", "web"],
  ["WebPlayer (websocket RFC6455)", "web"],
  ["cast", "tv"],
  ["tizen", "tv"],
  ["Partner google cast_tv;Chromecast;;5.5.8--1.56.500000", "tv"],
  ["Partner android_tv Sony;BRAVIA 4K UR2;;tpapi", "tv"],
  ["Partner google cast_voice;Google_Nest_Mini;;4.7.4--1.54.250118", "speaker"],
  ["Partner sonos_ppc Sonos;Play1;;tpapi", "speaker"],
  ["Partner scei_playstation_5 sony;ps5;", "console"],
  ["Android-tablet OS 12 API 32", "android"],
  ["something new", "other"],
])("maps the platform %s to %s", (text, platform) => {
  expect(toPlatform(text)).toBe(platform);
});

test("reads the files of old and new exports", async () => {
  // Before 2023, the files had more personal data, and null for some flags.
  const old = {
    ts: "2019-03-01T10:00:00Z",
    username: "somebody",
    platform: "Android OS 9 API 28 (samsung, SM-A530F)",
    ms_played: 1000,
    conn_country: "ZZ",
    ip_addr_decrypted: "192.0.2.1",
    user_agent_decrypted: "unknown",
    city: "Berlin",
    region: "BE",
    metro_code: "0",
    master_metadata_track_name: "Old",
    master_metadata_album_artist_name: "A",
    master_metadata_album_album_name: null,
    spotify_track_uri: `spotify:track:${trackIdOf("Old")}`,
    episode_name: null,
    episode_show_name: null,
    spotify_episode_uri: null,
    reason_start: "clickrow",
    reason_end: "",
    shuffle: null,
    skipped: null,
    offline: null,
    offline_timestamp: 0,
    incognito_mode: null,
  };
  const [path] = await writeExport([
    old,
    exportEntry("New", "B", "2025-01-01T00:00:00Z"),
  ]);
  const plays = await readExportFile(path!);
  expect(plays[0]).toEqual({
    trackId: trackIdOf("Old"),
    trackName: "Old",
    artistName: "A",
    albumName: "Unknown album",
    playedAt: new Date("2019-03-01T10:00:00Z"),
    msPlayed: 1000,
    details: { msPlayed: 1000, platform: "android", reasonStart: "clickrow" },
  });
  expect(plays[1]!.details).toEqual({
    msPlayed: 200_000,
    skipped: false,
    shuffle: false,
    offline: false,
    platform: "ios",
    country: "DE",
    reasonStart: "trackdone",
    reasonEnd: "trackdone",
  });
  expect(JSON.stringify(plays)).not.toContain("192.0.2.1");
});

test("keeps the position of entries that are not music", async () => {
  const noTrack = {
    master_metadata_track_name: null,
    master_metadata_album_artist_name: null,
    master_metadata_album_album_name: null,
    spotify_track_uri: null,
  };
  const ts = "2025-01-01T00:00:00Z";
  const [path] = await writeExport([
    exportEntry("Podcast", "", ts, {
      ...noTrack,
      episode_name: "Episode",
      episode_show_name: "Show",
      spotify_episode_uri: "spotify:episode:1",
    }),
    exportEntry("Video", "", ts, noTrack),
    exportEntry("Local", "Me", ts, {
      spotify_track_uri: "spotify:local:Me:Album:Local:200",
    }),
    exportEntry("Bad time", "A", "yesterday"),
    exportEntry("Music", "A", ts),
  ]);
  const plays = await readExportFile(path!);
  expect(plays.map((play) => play?.trackName)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    "Music",
  ]);
});

test("rejects other files", async () => {
  const [notAList, otherList] = await writeExport({ a: 1 }, [
    { endTime: "2025-01-01 10:00", msPlayed: 5 },
  ]);
  await expect(readExportFile(notAList!)).rejects.toThrow();
  await expect(readExportFile(otherList!)).rejects.toThrow();
});

test.each([
  ["the longest confirmed play", [180_000, 180_300, 90_000], 180_300],
  // The user went back in the track once.
  ["not a single longer play", [250_000, 180_000, 180_000], 180_000],
  ["the longest play if no two agree", [170_000, 120_000], 170_000],
  ["any play if none was complete", [], 60_000],
])("estimates the length: %s", (_, completeMs, expected) => {
  expect(estimateDuration({ completeMs, longestMs: 60_000 })).toBe(expected);
});
