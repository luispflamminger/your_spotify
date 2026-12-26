import mongoose, { Types } from "mongoose";
import { beforeEach, expect, test, vi } from "vitest";

import { createLibraryUser, daysAgo, play } from "../../../test/library";
import { spotify } from "../../../test/setup";
import {
  ArtistGenresModel,
  ArtistSimilarityModel,
  ImporterStateModel,
  RecapModel,
  SmartPlaylistModel,
  SortingPlaylistModel,
  SortingSuggestionModel,
} from "../../database/Models";
import { mergeArtists } from "../../spotify/catalogMerge";
import { deleteUser } from "../../tools/user";
import { getActivities, undoActivity } from "../activity";
import { syncLibrary } from "../library/sync";
import {
  acceptSuggestions,
  dismissSuggestions,
  getInbox,
  getSortingOverview,
  setSortingMode,
  sortNewLikes,
  updateSorting,
} from "./autosort";
import { forgetContext, getContext } from "./context";
import {
  mixSchema,
  rulesSchema,
  SmartPlaylistInput,
  smartPlaylistSchema,
} from "./definitions";
import { discoverySource } from "./discoveries";
import { createFromProposal, getProposals } from "./proposals";
import { searchSeeds } from "./seeds";
import { playlistsSettings } from "./settings";
import {
  createSmartPlaylist,
  previewSmartPlaylist,
  refreshDuePlaylists,
  refreshSmartPlaylist,
} from "./smartPlaylists";
import "./undo";

const ARTISTS_PER_GENRE = 6;
const SONGS_PER_ARTIST = 5;
const GENRES = ["techno", "conscious hip hop", "dream pop"];

let userId: string;
/** The songs of each genre, one of each artist in turn. */
let songs: Record<string, any[]>;

const ids = (tracks: any[]) => tracks.map((track) => track.id as string);

/** Three genres; two of them have a playlist, the third one has none. */
beforeEach(async () => {
  ({ userId } = await createLibraryUser());
  songs = {};
  for (const [index, genre] of GENRES.entries()) {
    songs[genre] = [];
    const albums = [];
    for (let a = 0; a < ARTISTS_PER_GENRE; a += 1) {
      const artist = spotify.artist(`Artist ${index}x${a}`);
      albums.push(
        spotify.album(`Album ${index}x${a}`, [artist], {
          release_date: `${1995 + index * 10}-05-01`,
        }),
      );
      await ArtistGenresModel.create({
        artistId: artist.id,
        name: artist.name,
        genres: [{ genre, weight: 1, source: "musicbrainz", confidence: 0.9 }],
        checkedAt: new Date(),
        nextCheckAt: new Date(),
      });
    }
    for (let s = 0; s < SONGS_PER_ARTIST; s += 1) {
      for (const [a, album] of albums.entries()) {
        songs[genre].push(
          spotify.track(`Song ${index}x${a}x${s}`, album, {
            duration_ms: 180_000 + (index * 100 + a * 10 + s) * 1000,
          }),
        );
      }
    }
  }
  spotify.playlist("Bright", songs.techno!.slice(0, 20));
  spotify.playlist("Dark", songs["conscious hip hop"]!.slice(0, 20));
  spotify.playlist("Of a friend", songs["dream pop"]!.slice(0, 10), {
    owner: { id: "friend", display_name: "Friend" },
  });
  for (const genre of GENRES) {
    songs[genre]!.slice(0, 28).forEach((track, i) =>
      spotify.like(track, daysAgo(400 - i).toISOString()),
    );
  }
  await syncLibrary(userId);
});

const playlistId = async (name: string) => {
  const { playlists } = await getSortingOverview(userId);
  return playlists.find((playlist) => playlist.name === name)!.id;
};
const itemsOf = (id: string) =>
  spotify.playlists.get(id)!.items.map((item) => item.id);

/** The user adds a song in Spotify. */
function addInSpotify(playlist: string, id: string) {
  const { items, meta } = spotify.playlists.get(playlist)!;
  items.push({ added_at: new Date().toISOString(), id });
  meta.snapshot_id = "changed";
}

/** Likes a song in Spotify and reads it, like the job does. */
async function likeNow(track: any) {
  spotify.like(track);
  await syncLibrary(userId);
  await sortNewLikes(userId, [track.id]);
}

// ---- Autosort ----

test("learns the playlists and tells how well", async () => {
  expect(await getSortingOverview(userId)).toMatchObject({
    updating: false,
    learnable: 2,
    playlists: [],
  });
  const update = updateSorting(userId);
  // The daily job uses the same function, so the pages see it, too.
  expect(await getSortingOverview(userId)).toMatchObject({ updating: true });
  await update;
  const { playlists } = await getSortingOverview(userId);
  // The playlist of somebody else is not there.
  expect(playlists.map((playlist) => playlist.name).toSorted()).toEqual([
    "Bright",
    "Dark",
  ]);
  for (const { status, mode, accuracy } of playlists) {
    expect(status).toBe("ready");
    expect(mode).toBe("suggest");
    const { suggested, right, hidden } = accuracy.find(
      ({ threshold }) => threshold === 0.5,
    )!;
    expect(right / suggested).toBeGreaterThan(0.9);
    expect(right / hidden).toBeGreaterThan(0.7);
  }
});

test("a playlist with few songs says so and stays off", async () => {
  spotify.playlist("Tiny", songs.techno!.slice(0, 3));
  await syncLibrary(userId, { complete: true });
  await updateSorting(userId);
  const { playlists } = await getSortingOverview(userId);
  const tiny = playlists.find((playlist) => playlist.name === "Tiny")!;
  expect(tiny).toMatchObject({ status: "few-songs", mode: "off" });
  await expect(setSortingMode(userId, tiny.id, "auto")).rejects.toThrow(
    "cannot tell",
  );
});

test("the backlog waits in the inbox with the right playlist", async () => {
  await updateSorting(userId);
  const inbox = await getInbox(userId, { matched: true, offset: 0, limit: 50 });
  const bright = await playlistId("Bright");
  const targets = new Map(
    inbox.items.map(({ track, targets: found }) => [
      track.id,
      found[0]!.playlistId,
    ]),
  );
  for (const track of songs.techno!.slice(20, 28)) {
    expect(targets.get(track.id)).toBe(bright);
  }
  // Songs of the third genre fit into no playlist.
  expect(ids(songs["dream pop"]!).some((id) => targets.has(id))).toBe(false);
  expect(spotify.writes).toEqual([]);
});

test("adds a new like by itself only in automatic playlists", async () => {
  await updateSorting(userId);
  const [bright, dark] = [await playlistId("Bright"), await playlistId("Dark")];
  await setSortingMode(userId, bright, "auto");

  const [techno, rap] = [songs.techno![28], songs["conscious hip hop"]![28]];
  await likeNow(techno);
  await likeNow(rap);
  expect(itemsOf(bright)).toContain(techno.id);
  expect(itemsOf(dark)).not.toContain(rap.id);

  const inbox = await getInbox(userId, { matched: true, offset: 0, limit: 50 });
  expect(inbox.items[0]!.track.id).toBe(rap.id);
  expect(inbox.items.map((item) => item.track.id)).not.toContain(techno.id);

  // The library can announce the same song again.
  await sortNewLikes(userId, [techno.id]);
  expect(itemsOf(bright).filter((id) => id === techno.id)).toHaveLength(1);

  const { items } = await getActivities(userId, { limit: 10 });
  const entry = items.find((item) => item.kind === "playlists.sorted")!;
  await undoActivity(userId, String(entry._id));
  expect(itemsOf(bright)).toEqual(ids(songs.techno!.slice(0, 20)));
  const [reopened] = await SortingSuggestionModel.find({ trackId: techno.id });
  expect(reopened!.status).toBe("open");
});

test("reports which songs did not work and keeps them in the inbox", async () => {
  await updateSorting(userId);
  const [bright, dark] = [await playlistId("Bright"), await playlistId("Dark")];
  const [good, bad] = [songs.techno![20], songs["conscious hip hop"]![20]];
  spotify.failNext("POST", new RegExp(`/playlists/${dark}/`), 403);
  const results = await acceptSuggestions(userId, [
    { trackId: good.id, playlistIds: [bright] },
    { trackId: bad.id, playlistIds: [dark] },
  ]);
  expect(results).toMatchObject([
    { playlistId: bright, added: [good.id], failed: [] },
    { playlistId: dark, added: [], failed: [bad.id] },
  ]);
  const open = await SortingSuggestionModel.distinct("trackId", {
    status: "open",
  });
  expect(open).toContain(bad.id);
  expect(open).not.toContain(good.id);
});

test("does not add a song that somebody added in the meantime", async () => {
  await updateSorting(userId);
  const bright = await playlistId("Bright");
  const track = songs.techno![20];
  const playlist = spotify.playlists.get(bright)!;
  playlist.items.push({ added_at: new Date().toISOString(), id: track.id });
  playlist.meta.snapshot_id = "changed";
  const [result] = await acceptSuggestions(userId, [
    { trackId: track.id, playlistIds: [bright] },
  ]);
  expect(result).toMatchObject({ added: [], unchanged: [track.id] });
  expect(itemsOf(bright).filter((id) => id === track.id)).toHaveLength(1);
});

test("dismissed songs do not come back", async () => {
  await updateSorting(userId);
  const { id } = songs.techno![20];
  await dismissSuggestions(userId, [id]);
  await updateSorting(userId);
  const inbox = await getInbox(userId, { matched: true, offset: 0, limit: 50 });
  expect(inbox.items.map((item) => item.track.id)).not.toContain(id);
});

test("never changes the playlist of somebody else", async () => {
  await updateSorting(userId);
  const friend = [...spotify.playlists.values()].find(
    ({ meta }) => meta.name === "Of a friend",
  )!;
  await expect(
    acceptSuggestions(userId, [
      { trackId: songs.techno![20].id, playlistIds: [friend.meta.id] },
    ]),
  ).rejects.toThrow("Unknown playlist");
  expect(spotify.writes).toEqual([]);
});

test("proposes a new playlist for songs without one", async () => {
  await updateSorting(userId);
  const [proposal, ...others] = await getProposals(userId);
  expect(others).toEqual([]);
  expect(proposal!.name.toLowerCase()).toContain("dream pop");
  const trackIds = proposal!.tracks.map((track) => track.id);
  expect(trackIds.toSorted()).toEqual(
    ids(songs["dream pop"]!.slice(0, 28)).toSorted(),
  );

  const { spotifyId } = await createFromProposal(userId, {
    name: "Clouds",
    trackIds,
  });
  expect(itemsOf(spotifyId)).toHaveLength(28);
  expect(await getProposals(userId)).toEqual([]);

  const { items } = await getActivities(userId, { limit: 10 });
  await undoActivity(userId, String(items[0]!._id));
  expect(await getProposals(userId)).toHaveLength(1);
});

// ---- Mixes ----

const mix = (definition: object): SmartPlaylistInput => ({
  kind: "mix",
  name: "My mix",
  definition: mixSchema.parse(definition),
});

async function heardEverything() {
  for (const genre of GENRES) {
    for (const [i, track] of songs[genre]!.slice(0, 28).entries()) {
      await play(
        userId,
        track.id,
        [30, 40, 50].map((day) => daysAgo(day + i)),
      );
    }
  }
  forgetContext(userId);
}

test("a mix stays near its seed and keeps its rules", async () => {
  await heardEverything();
  const input = mix({
    seeds: [{ type: "track", id: songs.techno![0].id }],
    length: 12,
    maxPerArtist: 3,
  });
  const { songs: result } = await previewSmartPlaylist(userId, input, {});
  expect(result).toHaveLength(12);
  const techno = new Set(ids(songs.techno!));
  expect(
    result.filter(({ track }) => techno.has(track.id)).length,
  ).toBeGreaterThanOrEqual(10);

  const artists = result.map(({ track }) => track.artists[0]!.id);
  artists.forEach((artist, i) => expect(artist).not.toBe(artists[i + 1]));
  for (const artist of new Set(artists)) {
    expect(artists.filter((id) => id === artist).length).toBeLessThanOrEqual(3);
  }
  expect(result.every(({ reason }) => reason.length > 0)).toBe(true);

  // The same question has the same answer, also without the cache.
  forgetContext(userId);
  const again = await previewSmartPlaylist(userId, input, {});
  expect(again).toEqual({ total: 12, songs: result });
});

test("a mix leaves out what was played lately", async () => {
  await heardEverything();
  const recent = songs.techno![7];
  await play(userId, recent.id, [daysAgo(1)]);
  forgetContext(userId);
  const { songs: result } = await previewSmartPlaylist(
    userId,
    mix({
      seeds: [{ type: "track", id: songs.techno![0].id }],
      length: 30,
      maxPerArtist: 5,
      avoidDays: 7,
    }),
    {},
  );
  expect(result.length).toBeGreaterThan(10);
  expect(result.map(({ track }) => track.id)).not.toContain(recent.id);
});

test("finds new songs of near artists at Deezer, matched by ISRC", async () => {
  await heardEverything();
  const newAlbum = spotify.album("New album", [spotify.artist("Stranger")]);
  const unknown = spotify.track("New song", newAlbum, {
    external_ids: { isrc: "DENEW0000001" },
  });
  await ArtistSimilarityModel.create({
    artistId: songs.techno![0].artists[0].id,
    edges: [{ name: "Stranger", deezerId: "9", score: 0.9, source: "deezer" }],
  });
  const popular = vi
    .spyOn(discoverySource, "getDeezerPopularTracks")
    .mockResolvedValue([{ title: "New song", isrc: "DENEW0000001" } as any]);
  const { songs: result } = await previewSmartPlaylist(
    userId,
    mix({
      seeds: [{ type: "track", id: songs.techno![0].id }],
      novelty: 1,
      length: 12,
    }),
    { discover: true },
  );
  expect(result.find(({ track }) => track.id === unknown.id)).toMatchObject({
    isNew: true,
  });

  // A mix without new artists must not get them with a refresh.
  popular.mockClear();
  const input = mix({ seeds: [{ type: "track", id: songs.techno![0].id }] });
  const { id } = await createSmartPlaylist(userId, input, { autoUpdate: true });
  await refreshSmartPlaylist(userId, id);
  expect(popular).not.toHaveBeenCalled();
  popular.mockRestore();
});

test("the seed search finds songs and artists", async () => {
  await heardEverything();
  const found = await searchSeeds(userId, "artist 0x2");
  expect(found.artists[0]!.name).toBe("Artist 0x2");
  expect(found.songs[0]!.artists[0]!.name).toBe("Artist 0x2");
  const start = await searchSeeds(userId, "");
  expect(start.songs.length).toBeGreaterThan(0);
});

// ---- Rules ----

const rules = (definition: object): SmartPlaylistInput => ({
  kind: "rules",
  name: "My rules",
  definition: rulesSchema.parse(definition),
});
const preview = async (definition: object) => {
  const result = await previewSmartPlaylist(userId, rules(definition), {});
  return result.songs.map(({ track }) => track.id);
};

test("rules filter by genre, decade and plays", async () => {
  const [first, second] = songs.techno!;
  await play(userId, first.id, [daysAgo(400), daysAgo(401)]);
  await play(userId, second.id, [daysAgo(2), daysAgo(3), daysAgo(4)]);
  forgetContext(userId);

  // A wide genre contains the narrow ones.
  expect((await preview({ genres: ["electronic"] })).length).toBe(28);
  expect(
    (await preview({ releasedFrom: 1990, releasedTo: 1999 })).toSorted(),
  ).toEqual(ids(songs.techno!.slice(0, 28)).toSorted());
  expect(await preview({ minPlays: 3 })).toEqual([second.id]);
  expect(await preview({ minPlays: 1, notPlayedForDays: 365 })).toEqual([
    first.id,
  ]);
  expect(await preview({ sort: "most-played", limit: 5 })).toEqual(
    expect.arrayContaining([second.id, first.id]),
  );
});

test("rules know the season and the local time of the plays", async () => {
  const [summer, night] = songs.techno!;
  const at = (date: string) => [
    new Date(date),
    new Date(`${date.slice(0, 8)}16${date.slice(10)}`),
  ];
  await play(userId, summer.id, at("2023-07-15T12:00:00Z"));
  // 23:30 UTC is after midnight in Berlin.
  await play(userId, night.id, at("2023-01-15T23:30:00Z"));
  forgetContext(userId);
  expect(await preview({ listened: { seasons: ["summer"] } })).toEqual([
    summer.id,
  ]);
  expect(await preview({ listened: { hours: { from: 22, to: 4 } } })).toEqual([
    night.id,
  ]);
  expect(
    await preview({ listened: { seasons: ["summer"], years: [2022] } }),
  ).toEqual([]);
});

// ---- Sync with Spotify ----

test("a refresh changes only the difference and respects the user", async () => {
  const { id, spotifyId } = await createSmartPlaylist(
    userId,
    rules({ genres: ["techno"], limit: 500 }),
    { autoUpdate: true },
  );
  expect(itemsOf(spotifyId)).toHaveLength(28);

  // Nothing changed, so nothing is written.
  const writes = spotify.writes.length;
  expect(await refreshSmartPlaylist(userId, id)).toMatchObject({
    added: 0,
    removed: 0,
  });
  expect(spotify.writes).toHaveLength(writes);

  // The user removes one song in Spotify, adds another one, and unlikes one.
  const playlist = spotify.playlists.get(spotifyId)!;
  const [removed, unliked] = songs.techno!;
  const own = songs["dream pop"]![0];
  playlist.items = playlist.items.filter((item) => item.id !== removed.id);
  playlist.items.push({ added_at: new Date().toISOString(), id: own.id });
  playlist.meta.snapshot_id = "changed";
  spotify.savedTracks = spotify.savedTracks.filter(
    (item) => item.id !== unliked.id,
  );
  await syncLibrary(userId, { complete: true });
  forgetContext(userId);

  expect(await refreshSmartPlaylist(userId, id)).toMatchObject({
    added: 0,
    removed: 1,
  });
  const items = itemsOf(spotifyId);
  expect(items).toContain(own.id);
  expect(items).not.toContain(removed.id);
  expect(items).not.toContain(unliked.id);

  // Undo brings the song back and stops the updates.
  const { items: entries } = await getActivities(userId, { limit: 1 });
  await undoActivity(userId, String(entries[0]!._id));
  expect(itemsOf(spotifyId)).toContain(unliked.id);
  const stored = await SmartPlaylistModel.findOne().lean();
  expect(stored!.autoUpdate).toBe(false);
  expect(await refreshDuePlaylists(userId)).toEqual({
    refreshed: 0,
    failed: 0,
  });
});

test("the app does not sort songs into its own playlists", async () => {
  const { spotifyId } = await createSmartPlaylist(
    userId,
    rules({ genres: ["dream pop"] }),
    { autoUpdate: true },
  );
  await syncLibrary(userId, { complete: true });
  await updateSorting(userId);
  expect(
    await SortingPlaylistModel.countDocuments({ playlistId: spotifyId }),
  ).toBe(0);
});

test("undo of a new playlist removes it from the library", async () => {
  await createSmartPlaylist(userId, rules({ genres: ["techno"] }), {
    autoUpdate: false,
  });
  const { items } = await getActivities(userId, { limit: 1 });
  await undoActivity(userId, String(items[0]!._id));
  expect(await SmartPlaylistModel.countDocuments()).toBe(0);
  expect(spotify.writes.at(-1)).toMatchObject({
    method: "DELETE",
    path: "/me/library",
  });
});

/** Undoes the newest entry of the activity feed. */
async function undoLast() {
  const { items } = await getActivities(userId, { limit: 1 });
  await undoActivity(userId, String(items[0]!._id));
}

test("undo of a new playlist keeps the songs that the user added", async () => {
  const { spotifyId } = await createSmartPlaylist(
    userId,
    rules({ genres: ["techno"] }),
    { autoUpdate: true },
  );
  const own = songs["dream pop"]![0].id;
  addInSpotify(spotifyId, own);
  await undoLast();
  expect(itemsOf(spotifyId)).toEqual([own]);
  expect(spotify.writes.map((call) => call.path)).not.toContain("/me/library");
  expect(await SmartPlaylistModel.countDocuments()).toBe(0);
});

test("a mix survives without its seeds", async () => {
  await heardEverything();
  const seed = songs.techno![0];
  const { id, spotifyId } = await createSmartPlaylist(
    userId,
    mix({ seeds: [{ type: "track", id: seed.id }], length: 12 }),
    { autoUpdate: true },
  );
  const playlist = spotify.playlists.get(spotifyId)!;
  playlist.items = playlist.items.filter((item) => item.id !== seed.id);
  playlist.meta.snapshot_id = "changed";
  await refreshSmartPlaylist(userId, id);
  // The seed stays out, but the mix still grows from it.
  expect(itemsOf(spotifyId)).not.toContain(seed.id);
  expect(itemsOf(spotifyId)).toHaveLength(12);

  // An artist that is not in the music any more gives no mix at all.
  await SmartPlaylistModel.updateOne(
    {},
    { $set: { "definition.seeds": [{ type: "artist", id: "local-gone" }] } },
  );
  const before = itemsOf(spotifyId);
  expect(await refreshSmartPlaylist(userId, id)).toMatchObject({
    added: 0,
    removed: 0,
    kept: true,
  });
  expect(itemsOf(spotifyId)).toEqual(before);
  const stored = await SmartPlaylistModel.findOne().lean();
  expect(stored!.lastError).toBe("No song matches any more");
  expect(stored!.songs).toHaveLength(12);
});

test("a mix follows its artist when the real one is found", async () => {
  await heardEverything();
  const [artist] = songs.techno![0].artists;
  await createSmartPlaylist(
    userId,
    mix({ seeds: [{ type: "artist", id: artist.id }] }),
    { autoUpdate: true },
  );
  const track = { type: "track", id: "same" };
  await SmartPlaylistModel.updateOne(
    {},
    {
      $set: { "definition.seeds": [track, { type: "artist", id: "local-a" }] },
    },
  );
  await mergeArtists(new Map([["local-a", artist.id]]));
  const stored = await SmartPlaylistModel.findOne().lean();
  expect(stored!.definition.seeds).toEqual([
    track,
    { type: "artist", id: artist.id },
  ]);
});

/** A playlist where the next refresh adds one song and removes another one. */
async function createOutdated() {
  const { id, spotifyId } = await createSmartPlaylist(
    userId,
    rules({ genres: ["techno"], limit: 500 }),
    { autoUpdate: true },
  );
  const [old, fresh] = [songs.techno![0].id, songs.techno![29].id];
  spotify.savedTracks = spotify.savedTracks.filter((item) => item.id !== old);
  spotify.like(songs.techno![29]);
  await syncLibrary(userId, { complete: true });
  forgetContext(userId);
  return { id, spotifyId, old, fresh };
}
const managedNow = async () => {
  const stored = await SmartPlaylistModel.findOne().lean();
  return { managed: stored!.managed, excluded: stored!.excluded };
};

test("a refresh that stops halfway keeps its songs apart from the user's", async () => {
  const { id, spotifyId, old, fresh } = await createOutdated();
  // Refresh, adding and removing each read the playlist first.
  const path = new RegExp(`/playlists/${spotifyId}$`);
  spotify.failNext("GET", path, 403, { after: 2 });
  const result = await refreshSmartPlaylist(userId, id);
  expect(result).toMatchObject({ added: 1, removed: 0 });
  expect(result.error).toBeDefined();
  expect((await managedNow()).managed).toEqual(
    expect.arrayContaining([old, fresh]),
  );
  expect(await refreshSmartPlaylist(userId, id)).toMatchObject({ removed: 1 });
  expect(await managedNow()).toMatchObject({ excluded: [] });
  expect(itemsOf(spotifyId)).toContain(fresh);
});

test.each([
  ["adding", 1],
  ["removing", 2],
])("a crash after %s does not look like the user", async (_step, writes) => {
  const { id, spotifyId, old, fresh } = await createOutdated();
  // From now on, nothing is stored any more after so many writes.
  let left = writes;
  const update = SmartPlaylistModel.updateOne.bind(SmartPlaylistModel);
  const crash = vi.spyOn(SmartPlaylistModel, "updateOne").mockImplementation(((
    ...args: Parameters<typeof update>
  ) => {
    left -= 1;
    if (left < 0) {
      throw new Error("crash");
    }
    return update(...args);
  }) as any);
  await expect(refreshSmartPlaylist(userId, id)).rejects.toThrow("crash");
  crash.mockRestore();
  expect(itemsOf(spotifyId)).toContain(fresh);

  await refreshSmartPlaylist(userId, id);
  const { managed, excluded } = await managedNow();
  expect(managed).toContain(fresh);
  expect(managed).not.toContain(old);
  expect(excluded).toEqual([]);
  expect(itemsOf(spotifyId)).not.toContain(old);
});

test("two refreshes at the same time are one", async () => {
  const { id, spotifyId, fresh } = await createOutdated();
  const before = spotify.writes.length;
  const [first, second] = await Promise.all([
    refreshSmartPlaylist(userId, id),
    refreshSmartPlaylist(userId, id),
  ]);
  expect(first).toMatchObject({ added: 1, removed: 1 });
  expect(second).toBe(first);
  expect(spotify.writes).toHaveLength(before + 2);
  expect(await managedNow()).toEqual({
    managed: expect.arrayContaining([fresh]),
    excluded: [],
  });
  expect(itemsOf(spotifyId)).toHaveLength(28);
});

test("a playlist without its songs is still in the activity feed", async () => {
  await updateSorting(userId);
  const trackIds = ids(songs["dream pop"]!.slice(0, 10));
  spotify.failNext("POST", /\/playlists\/[^/]+\/items/, 403);
  const proposal = await createFromProposal(userId, { name: "A", trackIds });
  expect(proposal).toMatchObject({ added: 0, failed: 10 });
  expect(proposal.error).toBeDefined();
  await undoLast();
  expect(spotify.writes.at(-1)).toMatchObject({ path: "/me/library" });

  // The same when Spotify cannot even read the new playlist.
  spotify.failNext("GET", /\/playlists\/[^/]+$/, 403);
  const created = await createSmartPlaylist(
    userId,
    rules({ genres: ["techno"] }),
    { autoUpdate: true },
  );
  expect(created).toMatchObject({ added: 0, failed: 28 });
  expect(created.error).toBeDefined();
  expect(await refreshDuePlaylists(userId)).toEqual({
    refreshed: 1,
    failed: 0,
  });
  expect(itemsOf(created.spotifyId)).toHaveLength(28);
});

test("deleting a user leaves nothing behind", async () => {
  await updateSorting(userId);
  await createSmartPlaylist(userId, rules({ genres: ["techno"] }), {
    autoUpdate: true,
  });
  const owner = new Types.ObjectId(userId);
  await playlistsSettings.update(userId, { suggestFrom: 0.6 });
  await RecapModel.collection.insertOne({ owner, period: "2024" });
  await ImporterStateModel.collection.insertOne({ user: owner });
  const loaded = await getContext(userId);
  await deleteUser(userId);

  for (const collection of await mongoose.connection.db!.collections()) {
    const left = await collection.countDocuments({
      $or: [{ owner }, { user: owner }],
    });
    expect([collection.collectionName, left]).toEqual([
      collection.collectionName,
      0,
    ]);
  }
  expect(await getContext(userId)).not.toBe(loaded);
});

test("a playlist without songs is not created", async () => {
  await expect(
    createSmartPlaylist(userId, rules({ minPlays: 1000 }), {
      autoUpdate: true,
    }),
  ).rejects.toThrow("No song matches");
  expect(spotify.writes).toEqual([]);
});

test("definitions accept only known genres", () => {
  const parse = (genre: string) =>
    smartPlaylistSchema.safeParse({
      kind: "genre",
      name: "x",
      definition: { genres: [genre] },
    }).success;
  expect(parse("techno")).toBe(true);
  expect(parse("no such genre")).toBe(false);
});

test("music that is loaded stays the same for some minutes", async () => {
  expect(await getContext(userId)).toBe(await getContext(userId));
});
