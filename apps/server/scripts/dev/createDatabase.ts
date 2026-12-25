/**
 * Creates a development database with real plays: copies a database, adds a
 * user, and imports a streaming history and a library snapshot with the code
 * of the server. See README.md.
 */
import { readFile, rm } from "fs/promises";
import { parseArgs } from "util";

import mongoose, { Types } from "mongoose";

import {
  GlobalPreferencesModel,
  InfosModel,
  TrackModel,
  UserModel,
} from "../../src/database/Models";
import { createPrivateData } from "../../src/database/queries/privateData";
import { SpotifyArtist } from "../../src/database/schemas/artist";
import { SpotifyTrack } from "../../src/database/schemas/track";
import { getMetadataStatus } from "../../src/features/metadata/status";
import {
  upsertArtistsFromSpotify,
  upsertCatalogFromSpotifyTracks,
} from "../../src/spotify/catalog";
import { runImporter } from "../../src/tools/importers/importer";
import { credentials } from "../../src/tools/oauth/credentials";
import { convertHistory } from "./exportFormat";

const { values: options } = parseArgs({
  options: {
    mongo: { type: "string", default: "mongodb://127.0.0.1:27117" },
    source: { type: "string" },
    target: { type: "string", default: "ys_dev" },
    history: { type: "string" },
    library: { type: "string" },
  },
});

// Old imports refer to files of another machine.
const NOT_COPIED = new Set(["importerstates", "users", "privatedatas"]);

interface PlaylistEntry {
  item?: SpotifyTrack;
  track?: SpotifyTrack;
}

interface LibrarySnapshot {
  me: { id: string };
  tracks: { track: SpotifyTrack }[];
  albums: {
    album: SpotifyTrack["album"] & { tracks?: { items: SpotifyTrack[] } };
  }[];
  artists: SpotifyArtist[];
  top_long?: SpotifyArtist[];
  playlist_items: Record<string, PlaylistEntry[]>;
}

const seconds = (start: number) =>
  `${((Date.now() - start) / 1000).toFixed(1)}s`;

async function copyDatabase(source: string, target: string) {
  const from = mongoose.connection.useDb(source).db!;
  for (const { name } of await from.listCollections().toArray()) {
    if (!NOT_COPIED.has(name)) {
      await from
        .collection(name)
        .aggregate([{ $match: {} }, { $out: { db: target, coll: name } }])
        .toArray();
    }
  }
}

async function createDevUser(spotifyId: string) {
  // The user that owns the copied plays.
  const play = await InfosModel.findOne().lean();
  const user = await UserModel.create({
    _id: play?.owner ?? new Types.ObjectId(),
    username: "dev",
    spotifyId,
    admin: true,
    accessToken: "fake-access-token",
    refreshToken: "fake-refresh-token",
    expiresIn: Date.UTC(2099, 0, 1),
    scopes: credentials.spotify.scopes.split(" "),
    lastTimestamp: Date.now(),
    settings: {
      historyLine: true,
      preferredStatsPeriod: "month",
      nbElements: 10,
      metricUsed: "duration",
      darkMode: "follow",
      timezone: "Europe/Berlin",
      dateFormat: "default",
      blacklistedArtists: [],
    },
  });
  const [first] = await InfosModel.find()
    .sort({ played_at: 1 })
    .limit(1)
    .lean();
  if (first) {
    await UserModel.updateOne(
      { _id: user._id },
      { firstListenedAt: first.played_at },
    );
  }
  await createPrivateData();
  await GlobalPreferencesModel.updateOne(
    {},
    { $set: { allowRegistrations: false, allowAffinity: true } },
    { upsert: true },
  );
  return user;
}

async function importHistory(userId: string, historyPath: string) {
  const files = await convertHistory(historyPath);
  try {
    let started = false;
    await runImporter(null, "full-privacy", userId, files.paths, (success) => {
      started = success;
    });
    if (!started) {
      throw new Error("The import did not start");
    }
  } finally {
    await rm(files.directory, { recursive: true });
  }
}

async function importLibrary(library: LibrarySnapshot) {
  await upsertArtistsFromSpotify([
    ...library.artists,
    ...(library.top_long ?? []),
  ]);
  const albumTracks = library.albums.flatMap(({ album }) => {
    const { tracks, ...withoutTracks } = album;
    return (tracks?.items ?? []).map((track) => ({
      ...track,
      album: withoutTracks as SpotifyTrack["album"],
    }));
  });
  const playlistTracks = Object.values(library.playlist_items)
    .flat()
    .flatMap((entry) => entry.item ?? entry.track ?? []);
  await upsertCatalogFromSpotifyTracks([
    ...library.tracks.map((entry) => entry.track),
    ...playlistTracks,
    ...albumTracks,
  ]);
}

/**
 * Copies the images that addImages.ts added to the old database, because
 * getting them again takes minutes.
 */
async function keepImages(oldDatabase: string, newDatabase: string) {
  for (const name of ["albums", "artists"]) {
    await mongoose.connection
      .useDb(oldDatabase)
      .collection(name)
      .aggregate([
        { $match: { "images.0": { $exists: true } } },
        { $project: { _id: 0, id: 1, oldImages: "$images" } },
        {
          $merge: {
            into: { db: newDatabase, coll: name },
            on: "id",
            whenNotMatched: "discard",
            whenMatched: [
              {
                $set: {
                  images: {
                    $cond: [
                      { $eq: [{ $size: "$images" }, 0] },
                      "$$new.oldImages",
                      "$images",
                    ],
                  },
                },
              },
            ],
          },
        },
      ])
      .toArray();
  }
}

/** MongoDB cannot rename a database, only move its collections. */
async function moveCollections(source: string, target: string) {
  const { connection } = mongoose;
  const admin = connection.db!.admin();
  const collections = await connection
    .useDb(source)
    .db!.listCollections()
    .toArray();
  for (const { name } of collections) {
    await admin.command({
      renameCollection: `${source}.${name}`,
      to: `${target}.${name}`,
      dropTarget: true,
    });
  }
}

async function main() {
  const { source, target, history, library: libraryPath } = options;
  // Built under another name, so that servers can use the old one meanwhile.
  const building = `${target}_new`;
  // The copy fails when the models create their indexes meanwhile.
  mongoose.set({ autoIndex: false, autoCreate: false });
  await mongoose.connect(`${options.mongo}/${building}`);
  await mongoose.connection.dropDatabase();
  if (source) {
    const start = Date.now();
    await copyDatabase(source, building);
    console.log(`Copied ${source} in ${seconds(start)}`);
  }
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.syncIndexes()),
  );

  const library: LibrarySnapshot | undefined = libraryPath
    ? JSON.parse(await readFile(libraryPath, "utf8"))
    : undefined;
  const user = await createDevUser(library?.me.id ?? "dev");
  if (history) {
    const start = Date.now();
    await importHistory(user._id.toString(), history);
    console.log(
      `Imported in ${seconds(start)}, ${await InfosModel.countDocuments()} plays, ${await TrackModel.countDocuments({ provisional: true })} provisional tracks`,
    );
  }
  if (library) {
    const start = Date.now();
    await importLibrary(library);
    console.log(`Added the library in ${seconds(start)}`);
  }
  await keepImages(target, building);

  await moveCollections(building, target);
  await mongoose.connection.dropDatabase();
  const targetConnection = mongoose.connection.useDb(target);
  const counts: Record<string, number> = {};
  for (const { name } of await targetConnection
    .db!.listCollections()
    .toArray()) {
    counts[name] = await targetConnection.collection(name).countDocuments();
  }
  await mongoose.disconnect();
  await mongoose.connect(`${options.mongo}/${target}`);
  console.log(
    JSON.stringify(
      { database: target, counts, status: await getMetadataStatus(user) },
      null,
      2,
    ),
  );
  await mongoose.disconnect();
}

await main();
