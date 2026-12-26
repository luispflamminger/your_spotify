/**
 * Measures the import of a synthetic streaming history in a new database,
 * which it deletes afterwards. Prints the time and the peak memory of the
 * whole process. The second import must not change the numbers.
 */
import { rm } from "fs/promises";
import { parseArgs } from "util";

import mongoose from "mongoose";

import { createUser, storeInUser } from "../../src/database";
import { InfosModel, SkipModel, TrackModel } from "../../src/database/Models";
import { getMetadataStatus } from "../../src/features/metadata/status";
import { runImporter } from "../../src/tools/importers/importer";
import { ExportWriter, toExportEntry } from "./exportFormat";

const { values: options } = parseArgs({
  options: {
    mongo: { type: "string", default: "mongodb://127.0.0.1:27117" },
    plays: { type: "string", default: "130000" },
    tracks: { type: "string", default: "34000" },
    artists: { type: "string", default: "9700" },
  },
});

const PLAY_INTERVAL_MS = 45 * 60 * 1000;
const START = Date.UTC(2015, 0, 1);

// The same numbers on each run, so that results can be compared.
let seed = 1;
const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
/** Small numbers are much more frequent, like favourite tracks. */
const skewed = (count: number) => Math.floor(count * random() ** 2.5);

async function writeExport() {
  seed = 1;
  const writer = await ExportWriter.create();
  const tracks = Number(options.tracks);
  const artists = Number(options.artists);
  for (let i = 0; i < Number(options.plays); i += 1) {
    // Each track occurs at least once.
    const track = i < tracks ? i : skewed(tracks);
    const artist = track % artists;
    const skipped = random() < 0.2;
    await writer.add(
      toExportEntry({
        ts: new Date(START + i * PLAY_INTERVAL_MS).toISOString(),
        ms: skipped ? 5_000 : 150_000 + (track % 100) * 1000,
        t: `Track ${track}`,
        ar: `Artist ${artist}`,
        al: `Album ${artist}-${track % 3}`,
        u: `spotify:track:${String(track).padStart(22, "0")}`,
        sk: skipped,
        sh: false,
        rs: "trackdone",
        re: skipped ? "fwdbtn" : "trackdone",
        p: "iOS 15.0 (iPhone12,1)",
        c: "DE",
        off: false,
        inc: false,
      }),
    );
  }
  await writer.flush();
  return writer;
}

async function main() {
  await mongoose.connect(`${options.mongo}/ys_benchmark_${process.pid}`);
  try {
    await Promise.all(
      Object.values(mongoose.models).map((model) => model.init()),
    );
    const user = await createUser("benchmark", "benchmark", true);
    const tokens = { accessToken: "fake", refreshToken: "fake" };
    await storeInUser("_id", user._id, tokens);
    for (const run of ["first import", "same import again"]) {
      const files = await writeExport();
      const start = Date.now();
      let answeredAfter = 0;
      await runImporter(
        null,
        "full-privacy",
        user._id.toString(),
        files.paths,
        () => {
          answeredAfter = Date.now() - start;
        },
      );
      const totalMs = Date.now() - start;
      await rm(files.directory, { recursive: true });
      console.log(run, {
        uploadAnsweredAfterMs: answeredAfter,
        totalMs,
        peakMemoryMb: Math.round(process.resourceUsage().maxRSS / 1024),
        plays: await InfosModel.countDocuments(),
        skips: await SkipModel.countDocuments(),
        tracks: await TrackModel.countDocuments(),
      });
    }
    const start = Date.now();
    await getMetadataStatus(user);
    console.log("metadata status", { ms: Date.now() - start });
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

await main();
