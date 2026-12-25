import { mkdtemp, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

let nextFile = 1;

/** A play as the present extended streaming history has it. */
export function exportEntry(
  name: string,
  artist: string,
  ts: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    ts,
    platform: "ios",
    ms_played: 200_000,
    conn_country: "DE",
    ip_addr: "192.0.2.1",
    master_metadata_track_name: name,
    master_metadata_album_artist_name: artist,
    master_metadata_album_album_name: `${artist} Album`,
    spotify_track_uri: `spotify:track:${trackIdOf(name)}`,
    episode_name: null,
    episode_show_name: null,
    spotify_episode_uri: null,
    audiobook_title: null,
    audiobook_uri: null,
    audiobook_chapter_uri: null,
    audiobook_chapter_title: null,
    reason_start: "trackdone",
    reason_end: "trackdone",
    shuffle: false,
    skipped: false,
    offline: false,
    offline_timestamp: 1_600_000_000,
    incognito_mode: false,
    ...overrides,
  };
}

/** The same ID as FakeSpotify gives to a track with this name. */
export const trackIdOf = (name: string) =>
  `tr${name.replace(/\W/g, "")}`.padEnd(22, "x").slice(0, 22);

/** Writes one export file per list of entries and returns their paths. */
export async function writeExport(...files: unknown[]) {
  const directory = await mkdtemp(join(tmpdir(), "ys-test-export-"));
  return Promise.all(
    files.map(async (entries) => {
      const path = join(directory, `${nextFile++}.json`);
      await writeFile(path, JSON.stringify(entries));
      return path;
    }),
  );
}
