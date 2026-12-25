/**
 * Adds covers and artist pictures of the most-played music to a development
 * database. They come from Spotify's public oEmbed endpoint, with one request
 * per second.
 */
import { parseArgs } from "util";

import mongoose from "mongoose";

import { addMissingImages } from "../../src/features/metadata/images";

const { values: options } = parseArgs({
  options: {
    mongo: { type: "string", default: "mongodb://127.0.0.1:27117" },
    target: { type: "string", default: "ys_dev" },
    albums: { type: "string", default: "300" },
    artists: { type: "string", default: "300" },
  },
});

// The work is sequential, and other processes share the database server.
await mongoose.connect(`${options.mongo}/${options.target}`, {
  autoIndex: false,
  maxPoolSize: 2,
});
console.log(
  await addMissingImages(Number(options.artists), Number(options.albums)),
);
await mongoose.disconnect();
