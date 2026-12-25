// Fills an empty database with invented music, so that each page has something
// to show. It also has what real databases have: albums without a cover or a
// date, songs that only exist in an import, and long names.
import { randomBytes } from "node:crypto";

import { MongoClient, ObjectId } from "mongodb";

export const OWNER_ID = "5f0000000000000000000001";
export const GUEST_TOKEN = "invented-guest-token";

const HOUR = 3_600_000;
const COLOURS = ["#c8553d", "#588b8b", "#f28f3b", "#2d3047", "#93b7be"];
const ARTISTS = [
  "Paper Lanterns",
  "The Slow Elevators",
  "Ana Example",
  "An Orchestra With a Name That Does Not Fit on a Phone",
  "Low Tide",
];

const cover = (index) => {
  const colour = encodeURIComponent(COLOURS[index % COLOURS.length]);
  return [
    {
      url: `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><rect width='300' height='300' fill='${colour}'/></svg>`,
      width: 300,
      height: 300,
    },
  ];
};

const user = (id, username, settings = {}) => ({
  _id: new ObjectId(id),
  username,
  admin: id === OWNER_ID,
  spotifyId: `spotify-${username}`,
  accessToken: "invented",
  refreshToken: "invented",
  expiresIn: Date.now() + 1000 * HOUR,
  scopes: [],
  lastTimestamp: Date.now(),
  tracks: [],
  publicToken: id === OWNER_ID ? GUEST_TOKEN : null,
  settings: {
    historyLine: true,
    preferredStatsPeriod: "month",
    nbElements: 10,
    metricUsed: "number",
    darkMode: "follow",
    blacklistedArtists: [],
    dateFormat: "default",
    ...settings,
  },
});

/** Returns the ids that the addresses of the pages need. */
export async function seed(endpoint) {
  const client = await MongoClient.connect(endpoint);
  const db = client.db();
  // Safe to run again: the name of the database is only used by this test.
  await db.dropDatabase();

  const artists = ARTISTS.map((name, index) => ({
    id: `artist-${index}`,
    name,
    genres: ["invented pop"],
    images: index === 4 ? [] : cover(index),
  }));
  const albums = artists.map((artist, index) => ({
    id: `album-${index}`,
    name: `${artist.name}, Volume ${index + 1}`,
    artists: [artist.id],
    images: artist.images,
    ...(index === 3 ? {} : { release_date: `${1994 + index * 7}-03-01` }),
  }));
  const tracks = albums.flatMap((album, index) =>
    Array.from({ length: 8 }, (_, number) => ({
      id: `${number === 7 ? "local-" : ""}track-${index}-${number}`,
      name: `Invented Song ${index + 1}.${number + 1}`,
      album: album.id,
      artists: number === 2 ? [album.artists[0], "artist-2"] : album.artists,
      duration_ms: 150_000 + number * 20_000,
      track_number: number + 1,
      disc_number: 1,
    })),
  );
  const plays = Array.from({ length: 900 }, (_, index) => {
    // Squares favour the first songs, so that there is a clear order.
    const track = tracks[(index * index) % tracks.length];
    return {
      owner: new ObjectId(OWNER_ID),
      id: track.id,
      albumId: track.album,
      primaryArtistId: track.artists[0],
      artistIds: track.artists,
      durationMs: track.duration_ms,
      played_at: new Date(Date.now() - 60_000 - index * 11 * HOUR),
    };
  });
  // A few songs in a row, for the longest sessions.
  plays.slice(0, 8).forEach((play, index) => {
    play.played_at = new Date(Date.now() - 60_000 - index * 200_000);
  });

  await db.collection("artists").insertMany(artists);
  await db.collection("albums").insertMany(albums);
  await db.collection("tracks").insertMany(tracks);
  await db.collection("infos").insertMany(plays);
  await db.collection("users").insertMany([
    { ...user(OWNER_ID, "ana"), firstListenedAt: plays.at(-1).played_at },
    // Has not listened to anything yet.
    user("5f0000000000000000000002", "ben"),
  ]);
  // A migration creates this key on a real server.
  await db
    .collection("privatedatas")
    .insertOne({ jwtPrivateKey: randomBytes(32).toString("hex") });
  await client.close();
  return { artist: "artist-0", album: "album-0", song: tracks[1].id };
}
