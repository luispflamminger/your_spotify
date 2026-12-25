/**
 * Writes the collected genre data of a database into a file, or reads such a
 * file into another database, so that nobody has to ask the public databases
 * for the same artists twice.
 *
 *   pnpm dev:genres export --source ys_genres --file genres.jsonl.gz
 *   pnpm dev:genres import --target ys_dev --file genres.jsonl.gz
 */
import { createReadStream, createWriteStream } from "fs";
import { createInterface } from "readline";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { parseArgs } from "util";
import { createGunzip, createGzip } from "zlib";

import mongoose from "mongoose";

import {
  ArtistGenresModel,
  ArtistSimilarityModel,
} from "../../src/database/Models";
import {
  ArtistGenres,
  ArtistSimilarity,
} from "../../src/database/schemas/genres";
import { updateGenres } from "../../src/features/genres/update";
import { chunk } from "../../src/tools/misc";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    mongo: { type: "string", default: "mongodb://127.0.0.1:27117" },
    source: { type: "string", default: "ys_genres" },
    target: { type: "string" },
    file: { type: "string" },
  },
});

/** One line of the file: what the sources say about one artist. */
interface Line {
  genres: Omit<ArtistGenres, "genres">;
  edges: ArtistSimilarity["edges"];
}

const BATCH = 500;

async function* readDatabase() {
  // The final genres depend on the plays of a database, so they stay out.
  const artists = ArtistGenresModel.find({}, { _id: 0, __v: 0, genres: 0 })
    .lean()
    .cursor();
  for await (const genres of artists) {
    const similarity = await ArtistSimilarityModel.findOne({
      artistId: genres.artistId,
    }).lean();
    yield `${JSON.stringify({ genres, edges: similarity?.edges ?? [] })}\n`;
  }
}

async function exportGenres(file: string) {
  await mongoose.connect(`${options.mongo}/${options.source}`);
  await pipeline(
    Readable.from(readDatabase()),
    createGzip(),
    createWriteStream(file),
  );
  return { artists: await ArtistGenresModel.countDocuments() };
}

async function importGenres(file: string, target: string) {
  await mongoose.connect(`${options.mongo}/${target}`);
  const lines: Line[] = [];
  for await (const line of createInterface(
    createReadStream(file).pipe(createGunzip()),
  )) {
    lines.push(JSON.parse(line));
  }
  for (const batch of chunk(lines, BATCH)) {
    await ArtistGenresModel.bulkWrite(
      batch.map(({ genres }) => ({
        updateOne: {
          filter: { artistId: genres.artistId },
          update: { $set: genres },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    await ArtistSimilarityModel.bulkWrite(
      batch.map(({ genres: { artistId }, edges }) => ({
        updateOne: {
          filter: { artistId },
          update: { $set: { edges } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }
  return updateGenres();
}

const [action] = positionals;
if (action === "export" && options.file) {
  console.log(await exportGenres(options.file));
} else if (action === "import" && options.file && options.target) {
  console.log(await importGenres(options.file, options.target));
} else {
  console.error(
    "Usage: export --file <file> | import --target <db> --file <file>",
  );
  process.exitCode = 1;
}
await mongoose.disconnect();
