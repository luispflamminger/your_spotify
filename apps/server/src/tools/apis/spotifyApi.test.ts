import { expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { spotify } from "../../../test/setup";
import { quotaBucketOf } from "./queueHttpClient";
import { SpotifyAPI } from "./spotifyApi";

async function collect<T>(pages: AsyncIterable<{ items: T[] }>) {
  const items: T[] = [];
  for await (const page of pages) {
    items.push(...page.items);
  }
  return items;
}

test("reads all pages of the library", async () => {
  const { userId } = await createTestUser();
  const artist = spotify.artist("Artist");
  const album = spotify.album("Album", [artist]);
  for (let i = 0; i < 120; i += 1) {
    spotify.like(spotify.track(`Song ${i}`, album));
  }
  spotify.saveAlbum(album);
  for (let i = 0; i < 60; i += 1) {
    spotify.follow(spotify.artist(`Followed ${i}`));
  }
  const api = new SpotifyAPI(userId);

  const tracks = await collect(api.savedTracksPages());
  expect(tracks).toHaveLength(120);
  expect(tracks[0]!.track.name).toBe("Song 119");
  expect(await collect(api.savedAlbumsPages())).toHaveLength(1);
  expect(await api.followedArtists()).toHaveLength(60);
});

test("changes the library in requests of at most 40 URIs", async () => {
  const { userId } = await createTestUser();
  const uris = Array.from(
    { length: 85 },
    (_, i) => spotify.artist(`Artist ${i}`).uri as string,
  );
  const api = new SpotifyAPI(userId);

  await api.addToLibrary(uris);
  expect(spotify.followed).toHaveLength(85);
  expect(spotify.writes).toHaveLength(3);

  await api.removeFromLibrary(uris.slice(0, 5));
  expect(spotify.followed).toHaveLength(80);
});

test("creates, changes and replaces playlists", async () => {
  const { userId } = await createTestUser();
  const album = spotify.album("Album", [spotify.artist("Artist")]);
  const ids = Array.from(
    { length: 130 },
    (_, i) => spotify.track(`Song ${i}`, album).id as string,
  );
  const api = new SpotifyAPI(userId);

  const { id } = await api.createPlaylist("Mix", ids, { public: false });
  expect(spotify.playlists.get(id)!.items).toHaveLength(130);
  await api.removeFromPlaylist(id, ids.slice(0, 2));
  expect(await api.playlistItems(id)).toHaveLength(128);
  await api.replacePlaylistItems(id, ids.slice(0, 110));
  expect((await api.playlistItems(id)).map((entry) => entry.item!.id)).toEqual(
    ids.slice(0, 110),
  );
});

test("keeps the quota of the library apart from recording plays", () => {
  const bucket = (path: string) =>
    quotaBucketOf(`https://api.spotify.com/v1${path}`);
  expect(bucket("/me/tracks")).not.toBe(bucket("/me/player/recently-played"));
  expect(bucket("/tracks?ids=1")).toBe(bucket("/artists/1"));
  expect(bucket("/me")).toBe("me");
});
