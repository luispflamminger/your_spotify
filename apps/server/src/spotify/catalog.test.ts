import { expect, test } from "vitest";

import { exportEntry, trackIdOf, writeExport } from "../../test/exportEntries";
import { createTestUser } from "../../test/helpers";
import { spotify } from "../../test/setup";
import { blacklistArtist, blacklistByArtist } from "../database";
import {
  AlbumModel,
  ArtistModel,
  InfosModel,
  SkipModel,
  TrackModel,
  UserModel,
} from "../database/Models";
import { runImporter } from "../tools/importers/importer";
import {
  mergeKnownNames,
  upsertArtistsFromSpotify,
  upsertCatalogFromSpotifyTracks,
} from "./catalog";
import { localAlbumId, localArtistId } from "./localIds";

let minutes = 0;
/** Imports one play per call argument: track, artist, album. */
async function importPlays(
  userId: string,
  ...plays: [track: string, artist: string, album: string][]
) {
  const paths = await writeExport(
    plays.flatMap(([track, artist, album]) => {
      minutes += 10;
      const at = (seconds: number) =>
        new Date(Date.UTC(2024, 0, 1, 0, minutes, seconds)).toISOString();
      const entry = { master_metadata_album_album_name: album };
      return [
        exportEntry(track, artist, at(0), entry),
        exportEntry(track, artist, at(30), { ...entry, ms_played: 3000 }),
      ];
    }),
  );
  await runImporter(null, "full-privacy", userId, paths, () => {});
}

const playOf = (track: string) =>
  InfosModel.findOne({ id: trackIdOf(track) }).lean();
const skipOf = (track: string) =>
  SkipModel.findOne({ id: trackIdOf(track) }).lean();

/** All data without the fields that the database makes. */
async function dump() {
  const models = [TrackModel, AlbumModel, ArtistModel, InfosModel, SkipModel];
  return Promise.all(
    models.map((model) =>
      (model as typeof TrackModel).find().sort({ _id: 1 }).lean(),
    ),
  );
}

test("a real track gives its artist and album to the other tracks", async () => {
  const { userId } = await createTestUser();
  await importPlays(
    userId,
    ["One", "Star", "Hits"],
    ["Two", "Star", "Hits"],
    ["Three", "Star", "Other"],
  );
  const star = spotify.artist("Star");
  const guest = spotify.artist("Guest");
  const hits = spotify.album("Hits", [star]);
  const one = spotify.track("One", hits, {
    artists: [star, guest],
    duration_ms: 210_000,
  });
  const added = await upsertCatalogFromSpotifyTracks([one]);
  expect(added).toEqual({
    trackIds: [],
    albumIds: [hits.id],
    artistIds: [star.id, guest.id],
  });

  expect(await playOf("One")).toMatchObject({
    albumId: hits.id,
    primaryArtistId: star.id,
    artistIds: [star.id, guest.id],
    durationMs: 210_000,
  });
  expect(await playOf("Two")).toMatchObject({
    albumId: hits.id,
    primaryArtistId: star.id,
    artistIds: [star.id],
    durationMs: 200_000,
  });
  const other = localAlbumId("Star", "Other");
  expect(await playOf("Three")).toMatchObject({
    albumId: other,
    primaryArtistId: star.id,
  });
  for (const track of ["One", "Two", "Three"]) {
    expect((await skipOf(track))!.primaryArtistId).toBe(star.id);
  }
  expect(await TrackModel.distinct("id", { provisional: true })).toEqual(
    [trackIdOf("Two"), trackIdOf("Three")].sort(),
  );
  expect(await AlbumModel.findOne({ id: other }).lean()).toMatchObject({
    artists: [star.id],
  });
  expect(await ArtistModel.countDocuments({ provisional: true })).toBe(0);
  expect(await AlbumModel.countDocuments({ provisional: true })).toBe(1);
});

test("storing the same tracks again changes nothing", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Star", "Hits"], ["Two", "Star", "Hits"]);
  const one = spotify.track(
    "One",
    spotify.album("Hits", [spotify.artist("Star")]),
  );
  await upsertCatalogFromSpotifyTracks([one]);
  const before = await dump();
  expect(await upsertCatalogFromSpotifyTracks([one])).toEqual({
    trackIds: [],
    albumIds: [],
    artistIds: [],
  });
  await mergeKnownNames();
  expect(await dump()).toEqual(before);
});

test("tells artists with the same name apart by their tracks", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Twin", "A"], ["Two", "Twin", "B"]);
  const twin1 = spotify.artist("Twin", { id: "twinOne" });
  const twin2 = spotify.artist("Twin", { id: "twinTwo" });
  await upsertCatalogFromSpotifyTracks([
    spotify.track("One", spotify.album("A", [twin1])),
  ]);
  // A guess, until the track itself is known.
  expect((await playOf("Two"))!.primaryArtistId).toBe("twinOne");
  await upsertCatalogFromSpotifyTracks([
    spotify.track("Two", spotify.album("B", [twin2])),
  ]);
  expect((await playOf("One"))!.primaryArtistId).toBe("twinOne");
  expect((await playOf("Two"))!.primaryArtistId).toBe("twinTwo");
  expect((await skipOf("Two"))!.primaryArtistId).toBe("twinTwo");
});

test("does not merge an artist whose name is different", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Star", "Hits"], ["Two", "Star", "Best"]);
  const various = spotify.artist("Various Artists");
  await upsertCatalogFromSpotifyTracks([
    spotify.track("One", spotify.album("Compilation", [various])),
  ]);
  expect((await playOf("One"))!.primaryArtistId).toBe(various.id);
  expect((await playOf("Two"))!.primaryArtistId).toBe(localArtistId("Star"));
  // The album of the first track has no track any more.
  expect(await AlbumModel.distinct("id", { provisional: true })).toEqual([
    localAlbumId("Star", "Best"),
  ]);
});

test("keeps the blacklist right", async () => {
  const { userId } = await createTestUser();
  await importPlays(
    userId,
    ["One", "Hidden", "A"],
    ["Two", "Hidden", "B"],
    ["Three", "Mix", "C"],
  );
  await blacklistArtist(userId, localArtistId("Hidden"));
  await blacklistByArtist(userId, localArtistId("Hidden"));
  const hidden = spotify.artist("Hidden");
  const other = spotify.artist("Other");
  await upsertCatalogFromSpotifyTracks([
    spotify.track("One", spotify.album("A", [hidden])),
    // Real data: the first artist of this track is not the hidden one.
    spotify.track("Two", spotify.album("B", [hidden]), {
      artists: [other, hidden],
    }),
    // And the hidden artist made this one.
    spotify.track("Three", spotify.album("C", [spotify.artist("Mix")]), {
      artists: [hidden],
    }),
  ]);
  const user = await UserModel.findById(userId).lean();
  expect(user!.settings.blacklistedArtists).toEqual([hidden.id]);
  expect((await playOf("One"))!.blacklistedBy).toEqual(["artist"]);
  expect((await playOf("Two"))!.blacklistedBy).toBeUndefined();
  expect((await playOf("Three"))!.blacklistedBy).toEqual(["artist"]);
});

test("keeps an artist blacklisted that has another name at Spotify", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Old Name", "A"], ["Two", "Old Name", "B"]);
  const artist = spotify.artist("New Name");
  // A play of the real artist that is stored already.
  await upsertCatalogFromSpotifyTracks([
    spotify.track("Known", spotify.album("C", [artist])),
  ]);
  await importPlays(userId, ["Known", "New Name", "C"]);
  await blacklistArtist(userId, localArtistId("Old Name"));
  await blacklistByArtist(userId, localArtistId("Old Name"));
  await upsertCatalogFromSpotifyTracks([
    spotify.track("One", spotify.album("A", [artist])),
  ]);
  const user = await UserModel.findById(userId).lean();
  expect(user!.settings.blacklistedArtists).toEqual([
    localArtistId("Old Name"),
    artist.id,
  ]);
  for (const track of ["One", "Two", "Known"]) {
    expect((await playOf(track))!.blacklistedBy).toEqual(["artist"]);
  }
});

test("a removed track does not replace the name from the history", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Star", "Hits"]);
  const nameless = spotify.artist("", { id: "various" });
  await upsertCatalogFromSpotifyTracks([
    spotify.track("One", spotify.album("", [nameless]), {
      id: trackIdOf("One"),
      name: "",
      duration_ms: 0,
    }),
  ]);
  expect(await TrackModel.findOne().lean()).toMatchObject({
    name: "One",
    provisional: true,
  });
});

test("ignores local files and episodes", async () => {
  const album = spotify.album("Hits", [spotify.artist("Star")]);
  const local = { ...spotify.track("Local", album), id: null, is_local: true };
  const episode = { id: "episode", type: "episode", name: "Talk" };
  await upsertCatalogFromSpotifyTracks([local, episode] as never[]);
  expect(await TrackModel.countDocuments()).toBe(0);
});

test("a followed artist replaces a provisional one, with a picture", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Star", "Hits"]);
  const images = [{ url: "https://example.com/a", width: 1, height: 1 }];
  const star = spotify.artist("Star", { images });
  await upsertArtistsFromSpotify([star]);
  expect(await ArtistModel.find().lean()).toMatchObject([
    { id: star.id, images },
  ]);
  expect((await playOf("One"))!.primaryArtistId).toBe(star.id);
});

test("finishes a merge that a restart interrupted", async () => {
  const { userId } = await createTestUser();
  await importPlays(userId, ["One", "Star", "Hits"], ["Two", "Star", "Hits"]);
  const star = spotify.artist("Star");
  const hits = spotify.album("Hits", [star]);
  // The real documents are stored, but nothing is rewritten yet.
  await ArtistModel.create(star);
  await AlbumModel.create({ ...hits, artists: [star.id] });
  await ArtistModel.create({
    id: localArtistId("Unused"),
    name: "Unused",
    provisional: true,
  });
  await mergeKnownNames();
  expect(await playOf("Two")).toMatchObject({
    albumId: hits.id,
    primaryArtistId: star.id,
  });
  expect(await ArtistModel.distinct("id")).toEqual([star.id]);
  expect(await AlbumModel.distinct("id")).toEqual([hits.id]);
});
