import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { createLibraryUser, daysAgo, play } from "../../../test/library";
import { spotify } from "../../../test/setup";
import {
  ActivityModel,
  LibraryDismissalModel,
  LibraryItemModel,
  UserModel,
} from "../../database/Models";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { getActivities, undoActivity } from "../activity";
import { getAlbumsPage, restoreAlbums } from "./albums";
import {
  acceptSuggestions,
  dismissRuleSuggestions,
  getCareOverview,
  getSuggestions,
  restoreRuleSuggestions,
  runAutomaticRules,
  updateRule,
} from "./care";
import { getLibraryStatus } from "./status";
import { syncLibrary } from "./sync";

let userId: string;

beforeEach(async () => {
  ({ userId } = await createLibraryUser());
});

afterEach(() => vi.restoreAllMocks());

const sync = () => syncLibrary(userId, { complete: true });

const namesOf = async (rule: Parameters<typeof getSuggestions>[1]) =>
  (await getSuggestions(userId, rule)).suggestions.map(
    ({ entry }) => entry.name,
  );

const lastActivity = async () =>
  (await getActivities(userId, { limit: 1 })).items[0]!;
const undoLast = async () =>
  undoActivity(userId, (await lastActivity())._id.toString());

/** An album with songs. The first `liked` songs are liked. */
function addAlbum(
  name: string,
  artist: any,
  { songs = 5, liked = 0, ...overrides }: Record<string, any> = {},
) {
  const album = spotify.album(name, [artist], {
    total_tracks: songs,
    ...overrides,
  });
  const tracks: any[] = Array.from({ length: songs }, (_, i) =>
    spotify.track(`${name} song ${i}`, album),
  );
  tracks.slice(0, liked).forEach((track) => spotify.like(track));
  return { album, tracks };
}

/** Saves albums of `count` artists who are not followed. */
function saveAlbumsOf(count: number, prefix = "Artist"): any[] {
  return Array.from({ length: count }, (_, i) => {
    const artist = spotify.artist(`${prefix} ${i}`);
    spotify.saveAlbum(addAlbum(`${prefix} album ${i}`, artist).album);
    return artist;
  });
}

test("suggests to follow the artists of saved albums", async () => {
  const [first, second] = saveAlbumsOf(2);
  spotify.follow(second);
  spotify.saveAlbum(
    addAlbum("Compilation", spotify.artist("Various Artists")).album,
  );
  await sync();
  const { suggestions } = await getSuggestions(userId, "follow-album-artists");
  expect(suggestions).toMatchObject([
    {
      key: first.id,
      entry: { name: "Artist 0" },
      reason: "You saved Artist album 0",
    },
  ]);
});

test("suggests to follow artists with enough liked songs", async () => {
  addAlbum("Liked", spotify.artist("Often liked"), { liked: 5 });
  addAlbum("Other", spotify.artist("Less liked"), { liked: 4 });
  await sync();
  expect(await namesOf("follow-liked-artists")).toEqual(["Often liked"]);
  const preview = await getSuggestions(userId, "follow-liked-artists", {
    minLikedSongs: 4,
  });
  expect(preview.suggestions).toHaveLength(2);
  expect(await namesOf("follow-liked-artists")).toHaveLength(1);
});

test("suggests to save albums with mostly liked songs", async () => {
  const artist = spotify.artist("Artist");
  addAlbum("Complete", artist, { liked: 5 });
  addAlbum("Most", artist, { liked: 3 });
  addAlbum("Few", artist, { liked: 2 });
  addAlbum("Single", artist, { songs: 1, liked: 1, album_type: "single" });
  addAlbum("Loved", artist, { liked: 5 });
  spotify.saveAlbum(addAlbum("Loved (Deluxe Edition)", artist).album);
  await sync();
  const { suggestions } = await getSuggestions(userId, "save-liked-albums");
  expect(suggestions).toMatchObject([
    { entry: { name: "Complete" }, reason: "You like all 5 songs" },
    { entry: { name: "Most" }, reason: "You like 3 of 5 songs" },
  ]);
});

test("suggests to like songs that are played often", async () => {
  const artist = spotify.artist("Artist");
  const { tracks } = addAlbum("Album", artist);
  spotify.saveAlbum(tracks[0].album);
  const single = spotify.track(
    "Album song 1",
    spotify.album("Single", [artist], { album_type: "single" }),
    { id: "single" },
  );
  spotify.playlist("Mine", [single]);
  // The second song is liked, but as a single.
  spotify.like(single);
  await sync();
  const spread = (days: number, plays: number) =>
    Array.from({ length: plays }, (_, i) => daysAgo(1 + (i % days)));
  await play(userId, tracks[0].id, spread(6, 16));
  await play(userId, tracks[1].id, spread(6, 16));
  await play(userId, tracks[2].id, spread(2, 30));
  await play(userId, tracks[3].id, spread(6, 14));
  const { suggestions } = await getSuggestions(userId, "like-played-songs");
  expect(suggestions).toHaveLength(1);
  expect(suggestions[0]!.reason).toContain("16 times on 6 days");
});

test("finds a song that is liked twice, and keeps the album version", async () => {
  const artist = spotify.artist("Artist");
  const { tracks } = addAlbum("Album", artist);
  const single = spotify.track(
    "Album song 0",
    spotify.album("Single", [artist], { album_type: "single" }),
    { id: "single", duration_ms: 181_000 },
  );
  spotify.like(single, "2020-01-01T00:00:00Z");
  spotify.like(tracks[0], "2021-01-01T00:00:00Z");
  await sync();
  const { suggestions } = await getSuggestions(userId, "remove-duplicates");
  expect(suggestions).toMatchObject([
    {
      reason: "Liked twice: on the album and as a single",
      versions: [{ id: tracks[0].id }, { id: "single" }],
    },
  ]);
  const { key } = suggestions[0]!;

  await acceptSuggestions(userId, "remove-duplicates", [key], {
    keep: { [key]: "single" },
  });
  expect(spotify.savedTracks.map(({ id }) => id)).toEqual(["single"]);
  await undoLast();
  expect(spotify.savedTracks.map(({ id }) => id).sort()).toEqual(
    [tracks[0].id, "single"].sort(),
  );
  // Undo means that the user wants both.
  expect(await namesOf("remove-duplicates")).toEqual([]);
});

test("finds followed artists that the user forgot", async () => {
  const [saved] = saveAlbumsOf(1);
  const { tracks } = addAlbum("Old", spotify.artist("Old love"));
  const { tracks: recent } = addAlbum("New", spotify.artist("Current"));
  const likedArtist = spotify.artist("Liked");
  addAlbum("Liked", likedArtist, { liked: 1 });
  spotify.playlist("Mine", [tracks[0], recent[0]]);
  for (const artist of [
    saved,
    likedArtist,
    tracks[0].artists[0],
    recent[0].artists[0],
  ]) {
    spotify.follow(artist);
  }
  await sync();
  await play(userId, tracks[0].id, [daysAgo(1000)]);
  await play(userId, recent[0].id, [daysAgo(1000), daysAgo(20)]);
  expect(await namesOf("unfollow-forgotten")).toEqual([]);

  // Only a user with an old history can have forgotten somebody.
  await UserModel.updateOne(
    { _id: userId },
    { firstListenedAt: daysAgo(1500) },
  );
  expect(await namesOf("unfollow-forgotten")).toEqual(["Old love"]);
});

test("a dismissed suggestion stays away until it is restored", async () => {
  const [artist] = saveAlbumsOf(2);
  await sync();
  await dismissRuleSuggestions(userId, "follow-album-artists", [artist.id]);
  await sync();
  expect(await namesOf("follow-album-artists")).toEqual(["Artist 1"]);
  expect(await getCareOverview(userId)).toContainEqual(
    expect.objectContaining({ id: "follow-album-artists", open: 1, hidden: 1 }),
  );
  await restoreRuleSuggestions(userId, "follow-album-artists");
  expect(await namesOf("follow-album-artists")).toHaveLength(2);
});

test("does not suggest an artist again who was unfollowed", async () => {
  const [artist] = saveAlbumsOf(1);
  spotify.follow(artist);
  await sync();
  spotify.followed = [];
  await sync();
  expect(await namesOf("follow-album-artists")).toEqual([]);
});

test("accepts suggestions in chunks and undoes only its own changes", async () => {
  const artists = saveAlbumsOf(45);
  await sync();
  // Followed at Spotify since the last sync.
  spotify.follow(artists[3]);

  const result = await acceptSuggestions(
    userId,
    "follow-album-artists",
    artists.map(({ id }) => id),
  );
  expect(result.changed).toHaveLength(44);
  expect(result.unchanged).toMatchObject([{ id: artists[3].id }]);
  expect(spotify.followed).toHaveLength(45);
  expect(await namesOf("follow-album-artists")).toEqual([]);
  expect(await lastActivity()).toMatchObject({
    kind: "library.followed",
    title: "Followed 44 artists",
    canUndo: true,
  });

  await undoLast();
  expect(spotify.followed).toEqual([artists[3].id]);
  await sync();
  expect(await namesOf("follow-album-artists")).toEqual([]);
});

test("records exactly what changed when a write fails", async () => {
  const artists = saveAlbumsOf(45);
  await sync();
  spotify.failNext("PUT", /library/, 429, {
    after: 1,
    body: { error: { status: 429, reason: "QUOTA_EXCEEDED" } },
    headers: { "Retry-After": "1" },
  });
  const keys = artists.map(({ id }) => id);
  const result = await acceptSuggestions(userId, "follow-album-artists", keys);
  expect(result).toMatchObject({ error: "rate-limit" });
  expect(result.changed).toHaveLength(40);
  expect(result.failed).toHaveLength(5);
  expect((await lastActivity()).title).toBe("Followed 40 artists");
  await new Promise((resolve) => setTimeout(resolve, 1100));
  // The rest is still open.
  expect(await namesOf("follow-album-artists")).toHaveLength(5);
  await undoLast();
  expect(spotify.followed).toEqual([]);
});

test("a missing permission changes nothing and asks for a sign-in", async () => {
  const [artist] = saveAlbumsOf(1);
  await sync();
  spotify.failNext("PUT", /library/, 403, {
    body: { error: { status: 403, message: "Insufficient client scope" } },
  });
  const result = await acceptSuggestions(userId, "follow-album-artists", [
    artist.id,
  ]);
  expect(result).toMatchObject({ error: "permission", changed: [] });
  expect(await getLibraryStatus(userId)).toMatchObject({
    needsReconnect: true,
  });
  expect((await getActivities(userId, { limit: 1 })).items).toEqual([]);
});

test("undo keeps what the user changed afterwards", async () => {
  const [first, second, third] = saveAlbumsOf(3);
  await sync();
  await acceptSuggestions(
    userId,
    "follow-album-artists",
    [first, second, third].map(({ id }) => id),
  );
  // The user unfollows one artist, and another one only for a moment.
  spotify.followed = [first.id];
  await sync();
  spotify.follow(second);
  await sync();
  await undoLast();
  expect(spotify.followed).toEqual([second.id]);
});

test("a failed undo can be tried again", async () => {
  const [artist] = saveAlbumsOf(1);
  await sync();
  await acceptSuggestions(userId, "follow-album-artists", [artist.id]);
  spotify.failNext("DELETE", /library/, 500);
  await expect(undoLast()).rejects.toThrow("Could not undo");
  await undoLast();
  expect(spotify.followed).toEqual([]);
});

test("the automatic mode acts only on later changes", async () => {
  saveAlbumsOf(2, "Old");
  await sync();
  await updateRule(userId, "follow-album-artists", { mode: "auto" });
  expect(await runAutomaticRules(userId)).toBe(0);

  const [artist] = saveAlbumsOf(1, "New");
  await sync();
  expect(await runAutomaticRules(userId)).toBe(1);
  expect(spotify.followed).toEqual([artist.id]);
  expect((await lastActivity()).title).toBe("Followed 1 artist automatically");
  // The backlog still waits for the user.
  expect(await namesOf("follow-album-artists")).toHaveLength(2);

  // An undone change must not come back.
  await undoLast();
  await sync();
  expect(await runAutomaticRules(userId)).toBe(0);
});

test("the automatic mode that was set before the first sync has a backlog", async () => {
  saveAlbumsOf(2);
  await updateRule(userId, "follow-album-artists", { mode: "auto" });
  expect(await runAutomaticRules(userId)).toBe(0);
  await sync();
  expect(await runAutomaticRules(userId)).toBe(0);
  expect(spotify.writes).toEqual([]);
});

test("the automatic mode asks when there is too much to do", async () => {
  await sync();
  await updateRule(userId, "follow-album-artists", { mode: "auto" });
  saveAlbumsOf(30);
  await sync();
  expect(await runAutomaticRules(userId)).toBe(0);
  expect(spotify.writes).toEqual([]);
  expect((await lastActivity()).title).toBe(
    "30 new suggestions wait for your review",
  );
  await runAutomaticRules(userId);
  expect((await getActivities(userId, { limit: 9 })).items).toHaveLength(1);
});

test("rules that remove something are never automatic", async () => {
  for (const rule of ["remove-duplicates", "unfollow-forgotten"] as const) {
    await expect(updateRule(userId, rule, { mode: "auto" })).rejects.toThrow(
      "no automatic mode",
    );
  }
});

test("a rule that is off finds nothing", async () => {
  saveAlbumsOf(1);
  await sync();
  await updateRule(userId, "follow-album-artists", { mode: "off" });
  const [rule] = await getCareOverview(userId);
  expect(rule).toMatchObject({ mode: "off", open: 0 });
});

test("a change is in the local copy at once", async () => {
  const [artist] = saveAlbumsOf(1);
  await sync();
  await acceptSuggestions(userId, "follow-album-artists", [artist.id]);
  expect(
    await LibraryItemModel.exists({
      kind: "artist",
      id: artist.id,
      removedAt: null,
    }),
  ).toBeTruthy();
});

/** A song on two releases, played often enough on both to be suggested. */
async function playTwoReleases() {
  const artist = spotify.artist("Artist");
  const { tracks } = addAlbum("Album", artist);
  const single = spotify.track(
    "Album song 0",
    spotify.album("Single", [artist], { album_type: "single" }),
    { id: "single" },
  );
  const album = tracks[0];
  spotify.playlist("Mine", [single, album]);
  await sync();
  const spread = (plays: number) =>
    Array.from({ length: plays }, (_, i) => daysAgo(1 + (i % 6)));
  await play(userId, album.id, spread(16));
  await play(userId, single.id, spread(20));
  return { album, single };
}

test("does not like a song again after another release was unliked", async () => {
  const { album } = await playTwoReleases();
  await updateRule(userId, "like-played-songs", { mode: "auto" });
  await updateRule(userId, "like-played-songs", { mode: "suggest" });
  spotify.like(album);
  await sync();
  await updateRule(userId, "like-played-songs", { mode: "auto" });
  spotify.savedTracks = [];
  await sync();
  expect(await runAutomaticRules(userId)).toBe(0);
  expect(spotify.savedTracks).toEqual([]);
  expect(await getSuggestions(userId, "like-played-songs")).toEqual({
    suggestions: [],
    hidden: 1,
  });
});

test("a dismissed song stays away when another release is played more", async () => {
  const { album } = await playTwoReleases();
  const { suggestions } = await getSuggestions(userId, "like-played-songs");
  expect(suggestions).toMatchObject([
    { key: "artist|album song 0", entry: { id: "single" } },
  ]);
  await dismissRuleSuggestions(userId, "like-played-songs", [
    suggestions[0]!.key,
  ]);
  await play(
    userId,
    album.id,
    Array.from({ length: 9 }, (_, i) => daysAgo(10 + i)),
  );
  expect(await namesOf("like-played-songs")).toEqual([]);
  await restoreRuleSuggestions(userId, "like-played-songs");
  expect(await namesOf("like-played-songs")).toHaveLength(1);
  // Older versions stored the ID of one release.
  await dismissRuleSuggestions(userId, "like-played-songs", [album.id]);
  expect(await namesOf("like-played-songs")).toEqual([]);
  await restoreRuleSuggestions(userId, "like-played-songs");
  expect(await namesOf("like-played-songs")).toHaveLength(1);
});

test("does not save another edition of a removed album", async () => {
  const artist = spotify.artist("Artist");
  const { album } = addAlbum("Loved", artist);
  addAlbum("Loved (Deluxe)", artist, { liked: 5 });
  spotify.saveAlbum(album);
  await sync();
  spotify.savedAlbums = [];
  await sync();
  expect(await getSuggestions(userId, "save-liked-albums")).toMatchObject({
    suggestions: [],
    hidden: 1,
  });
  await restoreRuleSuggestions(userId, "save-liked-albums");
  expect(await namesOf("save-liked-albums")).toHaveLength(1);
});

test("removes no duplicate without a valid choice", async () => {
  const artist = spotify.artist("Artist");
  const { tracks } = addAlbum("Album", artist, { liked: 1 });
  const single = spotify.track(
    "Album song 0",
    spotify.album("Single", [artist], { album_type: "single" }),
    { id: "single" },
  );
  spotify.like(single);
  await sync();
  const [group] = (await getSuggestions(userId, "remove-duplicates"))
    .suggestions;
  const { key } = group!;
  for (const keep of [{}, { [key]: tracks[1].id }]) {
    await expect(
      acceptSuggestions(userId, "remove-duplicates", [key], { keep }),
    ).rejects.toThrow("Choose the version");
  }
  expect(spotify.writes).toEqual([]);
});

test("the automatic mode leaves restored suggestions to the user", async () => {
  const [artist] = saveAlbumsOf(1);
  await sync();
  await dismissRuleSuggestions(userId, "follow-album-artists", [artist.id]);
  await updateRule(userId, "follow-album-artists", { mode: "auto" });
  await restoreRuleSuggestions(userId, "follow-album-artists");
  expect(await runAutomaticRules(userId)).toBe(0);
  expect(await namesOf("follow-album-artists")).toHaveLength(1);
  expect(await LibraryDismissalModel.countDocuments()).toBe(0);
});

test("an album that is suggested again is not saved by a rule", async () => {
  const { album } = addAlbum("Loved", spotify.artist("Artist"), {
    songs: 10,
    liked: 7,
  });
  spotify.saveAlbum(album);
  await sync();
  spotify.savedAlbums = [];
  await sync();
  await updateRule(userId, "save-liked-albums", { mode: "auto" });
  expect((await getAlbumsPage(userId)).forYou).toEqual([]);
  await restoreAlbums(userId, [album.id]);
  expect((await getAlbumsPage(userId)).forYou).toHaveLength(1);
  expect(await runAutomaticRules(userId)).toBe(0);
  expect(spotify.savedAlbums).toEqual([]);
});

test("a change can be undone after the server stopped in the middle", async () => {
  const artists = saveAlbumsOf(45);
  await sync();
  const follow = SpotifyAPI.prototype.addToLibrary;
  let requests = 0;
  let restart: () => Promise<void>;
  vi.spyOn(SpotifyAPI.prototype, "addToLibrary").mockImplementation(
    async function (this: SpotifyAPI, ...args) {
      requests += 1;
      await follow.apply(this, args);
      if (requests === 2) {
        // What the database has when the server stops before the answer.
        const activities = await ActivityModel.find().lean();
        const items = await LibraryItemModel.find().lean();
        restart = async () => {
          await ActivityModel.deleteMany();
          await ActivityModel.insertMany(activities);
          await LibraryItemModel.deleteMany();
          await LibraryItemModel.insertMany(items);
        };
      }
    },
  );
  await acceptSuggestions(
    userId,
    "follow-album-artists",
    artists.map(({ id }) => id),
  );
  await restart!();
  expect(spotify.followed).toHaveLength(45);
  await sync();
  await undoLast();
  expect(spotify.followed).toEqual([]);
});

test("the automatic mode has a limit for 24 hours", async () => {
  await sync();
  await updateRule(userId, "follow-album-artists", { mode: "auto" });
  saveAlbumsOf(20, "First");
  await sync();
  expect(await runAutomaticRules(userId)).toBe(20);
  saveAlbumsOf(8, "Second");
  await sync();
  expect(await runAutomaticRules(userId)).toBe(5);
  expect(spotify.followed).toHaveLength(25);
  expect(await namesOf("follow-album-artists")).toHaveLength(3);

  // The rest stays with the user, also when the limit is free again.
  await ActivityModel.collection.updateMany(
    {},
    { $set: { createdAt: daysAgo(2) } },
  );
  expect(await runAutomaticRules(userId)).toBe(0);
  saveAlbumsOf(1, "Third");
  await sync();
  expect(await runAutomaticRules(userId)).toBe(1);
});

test("a long rate limit stops a change at once", async () => {
  const [artist] = saveAlbumsOf(1);
  await sync();
  spotify.failNext("PUT", /library/, 429, { headers: { "Retry-After": "60" } });
  const started = Date.now();
  const accept = () =>
    acceptSuggestions(userId, "follow-album-artists", [artist.id]);
  expect(await accept()).toMatchObject({ error: "rate-limit", changed: [] });
  expect(Date.now() - started).toBeLessThan(5000);
  expect(await ActivityModel.countDocuments()).toBe(0);
  // A short wait is no problem.
  spotify.failNext("PUT", /library/, 429, { headers: { "Retry-After": "1" } });
  expect((await accept()).changed).toHaveLength(1);
});
