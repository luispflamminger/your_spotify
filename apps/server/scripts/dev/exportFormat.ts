import { createReadStream } from "fs";
import { mkdtemp, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { createInterface } from "readline";
import { createGunzip } from "zlib";

// About as many plays as Spotify puts into one file.
const PLAYS_PER_FILE = 16_000;

/** One line of a history file: a play with short keys. */
interface ShortPlay {
  ts: string;
  ms: number;
  t: string | null;
  ar: string | null;
  al: string | null;
  u: string | null;
  sk: boolean | null;
  sh: boolean | null;
  rs: string | null;
  re: string | null;
  p: string | null;
  c: string | null;
  off: boolean | null;
  inc: boolean | null;
}

/** An entry as Spotify's extended streaming history has it. */
export const toExportEntry = (play: ShortPlay) => ({
  ts: play.ts,
  platform: play.p,
  ms_played: play.ms,
  conn_country: play.c,
  ip_addr: "192.0.2.1",
  master_metadata_track_name: play.t,
  master_metadata_album_artist_name: play.ar,
  master_metadata_album_album_name: play.al,
  spotify_track_uri: play.u,
  episode_name: null,
  episode_show_name: null,
  spotify_episode_uri: null,
  reason_start: play.rs,
  reason_end: play.re,
  shuffle: play.sh,
  skipped: play.sk,
  offline: play.off,
  offline_timestamp: null,
  incognito_mode: play.inc,
});

/** Writes entries to files like those of a Spotify export. */
export class ExportWriter {
  readonly paths: string[] = [];

  private entries: object[] = [];

  private constructor(readonly directory: string) {}

  static async create() {
    return new ExportWriter(await mkdtemp(join(tmpdir(), "ys-export-")));
  }

  async add(entry: object) {
    this.entries.push(entry);
    if (this.entries.length >= PLAYS_PER_FILE) {
      await this.flush();
    }
  }

  async flush() {
    if (this.entries.length === 0) {
      return;
    }
    const path = join(
      this.directory,
      `Streaming_History_Audio_${this.paths.length}.json`,
    );
    await writeFile(path, JSON.stringify(this.entries), { mode: 0o600 });
    this.paths.push(path);
    this.entries = [];
  }
}

/** Converts a gzipped file with one short play per line. */
export async function convertHistory(historyPath: string) {
  const writer = await ExportWriter.create();
  const lines = createInterface({
    input: createReadStream(historyPath).pipe(createGunzip()),
  });
  for await (const line of lines) {
    await writer.add(toExportEntry(JSON.parse(line)));
  }
  await writer.flush();
  return writer;
}
