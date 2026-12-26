// Fills an empty database with invented music, so that each page has something
// to show. It also has what real databases have: albums without a cover or a
// date, an artist known only by name, long names, and music without a name.
import { createHmac, randomBytes } from "node:crypto";

import { MongoClient, ObjectId } from "mongodb";

import { createPersona, storePersona } from "../server/test/personas.ts";

export const OWNER_ID = "5f0000000000000000000001";
export const GUEST_TOKEN = "invented-guest-token";

const HOUR = 3_600_000;
const COLOURS = ["#c8553d", "#588b8b", "#f28f3b", "#2d3047", "#93b7be"];
const LIBRARY_SCOPES = [
  "user-library-read",
  "user-library-modify",
  "user-follow-read",
  "user-follow-modify",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
];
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
  scopes: LIBRARY_SCOPES,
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

/** Two concerts of artists that the user plays, and a festival. */
async function seedRadar(db, owner) {
  const nameKey = (name) => name.toLowerCase().replace(/[^a-z]/g, "");
  const act = (name, role = "main") => ({
    jamBaseId: `jambase:${nameKey(name)}`,
    name,
    key: nameKey(name),
    role,
  });
  const today = new Date();
  const place = { latitude: 39.96, longitude: -83 };
  await db
    .collection("featuresettings")
    .insertOne({
      owner,
      feature: "radar",
      value: {
        place: {
          city: "Columbus",
          country: "US",
          timeZone: "America/New_York",
          ...place,
        },
      },
    });
  await db
    .collection("radarartists")
    .insertMany(
      ARTISTS.map((name, index) => ({
        owner,
        artistId: `artist-${index}`,
        artistIds: [`artist-${index}`],
        name,
        key: nameKey(name),
        score: 60 - 12 * index,
        listenedMs: (50 - 10 * index) * HOUR,
        likedSongs: index,
        savedAlbums: 0,
        followed: false,
      })),
    );
  const concert = (index, acts, changes = {}) => {
    const day = new Date(today.getTime() + (9 + 20 * index) * 24 * HOUR)
      .toISOString()
      .slice(0, 10);
    return {
      key: `jambase:${index}`,
      url: `https://www.jambase.com/show/${index}`,
      title: acts[0].name,
      day,
      lastDay: day,
      time: "19:30",
      timeZone: "America/New_York",
      festival: false,
      venue: "Invented Hall",
      city: "Columbus",
      ...place,
      artists: acts,
      status: "scheduled",
      tickets: { seller: "Box Office", url: "https://tickets.example.org" },
      changes: [],
      firstSeenAt: today,
      seenAt: today,
      updatedAt: today,
      ...changes,
    };
  };
  await db
    .collection("radarconcerts")
    .insertMany([
      concert(0, [act(ARTISTS[0]), act("Somebody Else", "support")], {
        changes: [
          { at: today, field: "date", from: "2026-01-01", to: "2026-02-01" },
        ],
      }),
      concert(1, [act(ARTISTS[3])], { status: "cancelled" }),
      concert(2, [act("Someone"), act(ARTISTS[1]), act(ARTISTS[4])], {
        title: "The Invented Festival of a Very Long Name",
        festival: true,
        time: undefined,
      }),
    ]);
}

/**
 * Some likes, saved albums and a playlist.
 *
 * @param removed songs that Spotify has no name for, liked and in the playlist
 */
async function seedLibrary(db, owner, tracks, removed = []) {
  const firstSeenAt = new Date();
  const liked = [...tracks.slice(0, 12), ...removed].map(({ id }) => ({
    kind: "track",
    id,
  }));
  const saved = [...new Set([tracks.at(0).album, tracks.at(-1).album])].map(
    (id) => ({ kind: "album", id }),
  );
  const followed = [{ kind: "artist", id: tracks[0].artists[0] }];
  await db
    .collection("libraryitems")
    .insertMany(
      [...liked, ...saved, ...followed].map((item, index) => ({
        ...item,
        owner,
        addedAt: new Date(Date.now() - index * 700 * HOUR),
        firstSeenAt,
        announced: true,
      })),
    );
  await db
    .collection("libraryplaylists")
    .insertOne({
      owner,
      id: "playlist-1",
      name: "Invented Evenings",
      creatorId: "spotify-ana",
      own: true,
      snapshotId: "1",
      itemsSnapshotId: "1",
      total: 5 + removed.length,
      position: 0,
      items: [...tracks.slice(0, 5), ...removed].map(({ id }) => ({
        id,
        addedAt: firstSeenAt,
      })),
      firstSeenAt,
    });
  const synced = { syncedAt: firstSeenAt, fullSyncedAt: firstSeenAt };
  await db
    .collection("librarystates")
    .insertOne({
      owner,
      lists: {
        tracks: synced,
        albums: synced,
        artists: synced,
        playlists: synced,
      },
    });
}

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** The cookie of a signed-in user, as the server makes it. */
function createToken(userId, key) {
  const content = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ userId })}`;
  const signature = createHmac("sha256", key).update(content);
  return `${content}.${signature.digest("base64url")}`;
}

/** Adds a user with an invented history, and signs the user in. */
async function seedPersona(db, name, index, key) {
  const id = `5f00000000000000000001${String(index).padStart(2, "0")}`;
  const persona = createPersona(name, Date.now());
  const { timezone, locale, plays, tracks } = persona;
  await db
    .collection("users")
    .insertOne({
      ...user(id, name, { timezone }),
      firstListenedAt: plays[0].played_at,
    });
  const owner = new ObjectId(id);
  await storePersona(db, persona, owner);
  await seedLibrary(db, owner, tracks);
  return { name, timezone, locale, token: createToken(id, key) };
}

/** Genres of the artists, except for the last one, which nobody looked up. */
async function seedGenres(db) {
  const others = [
    "indie pop",
    "techno",
    "bebop",
    "salsa",
    "doom metal",
    "folk",
  ];
  const now = new Date();
  await db
    .collection("artistgenres")
    .insertMany(
      ARTISTS.slice(0, -1).map((name, index) => ({
        artistId: `artist-${index}`,
        name,
        tags: {},
        genres: ["hip hop", ...others.slice(index, index + 3)].map((genre) => ({
          genre,
          weight: 0.25,
          source: "musicbrainz",
          confidence: 0.8,
        })),
        checkedAt: now,
        nextCheckAt: new Date(now.getTime() + 100 * 24 * HOUR),
        misses: 0,
      })),
    );
}

/**
 * Returns the ids that the addresses of the pages need.
 *
 * @param personas names from personas.ts, each becomes a user
 */
export async function seed(endpoint, personas = []) {
  const client = await MongoClient.connect(endpoint);
  const db = client.db();
  // Safe to run again: the name of the database is only used by this test.
  await db.dropDatabase();

  const artists = ARTISTS.map((name, index) => ({
    // An import knows the last one only by its name.
    id: index === 4 ? "local-artist" : `artist-${index}`,
    provisional: index === 4,
    name,
    genres: ["invented pop"],
    images: index === 4 ? [] : cover(index),
  }));
  const albums = artists.map((artist, index) => ({
    id: index === 4 ? "local-album" : `album-${index}`,
    provisional: index === 4,
    name: `${artist.name}, Volume ${index + 1}`,
    artists: [artist.id],
    images: artist.images,
    ...(index === 3 ? {} : { release_date: `${1994 + index * 7}-03-01` }),
  }));
  const tracks = albums.flatMap((album, index) =>
    Array.from({ length: 8 }, (_, number) => ({
      id: `track-${index}-${number}`,
      provisional: index === 4,
      name: `Invented Song ${index + 1}.${number + 1}`,
      album: album.id,
      artists: number === 2 ? [album.artists[0], "artist-2"] : album.artists,
      duration_ms: 150_000 + number * 20_000,
      track_number: number + 1,
      disc_number: 1,
    })),
  );
  // Older versions stored music that Spotify has removed like this.
  artists.push({ id: "removed-artist", name: null, genres: [], images: [] });
  albums.push({
    id: "removed-album",
    name: null,
    artists: ["removed-artist"],
    images: [],
  });
  const removed = ["removed-album", null].map((album, index) => ({
    id: `removed-${index}`,
    name: null,
    album,
    artists: album ? ["removed-artist"] : [],
    duration_ms: 0,
  }));
  tracks.push(...removed);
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
  // Migrations create the key and the preferences on a real server.
  const key = randomBytes(32).toString("hex");
  await db.collection("privatedatas").insertOne({ jwtPrivateKey: key });
  await db
    .collection("globalpreferences")
    .insertOne({ allowRegistrations: true, allowAffinity: true });

  const owner = new ObjectId(OWNER_ID);
  const firstSeenAt = new Date();
  await seedLibrary(db, owner, tracks, removed);
  await db
    .collection("activities")
    .insertOne({
      owner,
      kind: "library.followed",
      title: "Followed The Slow Elevators",
      detail: "You often listen to this artist",
      link: "/artist/artist-1",
      createdAt: firstSeenAt,
    });
  await seedRadar(db, owner);
  await seedGenres(db);
  const signedIn = await Promise.all(
    personas.map((name, index) => seedPersona(db, name, index, key)),
  );
  await client.close();
  return {
    personas: signedIn,
    artist: "artist-0",
    album: "album-0",
    song: tracks[1].id,
    songOfLocalArtist: tracks[36].id,
  };
}
