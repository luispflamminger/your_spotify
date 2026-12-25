import { expect, test } from "vitest";

import { StoredGenre } from "../../database/schemas/genres";
import { allGenres } from "../genres/vocabulary";
import { clusterByGenre } from "./clusters";
import { Artist, genreVector, Song } from "./context";
import { rulesSchema } from "./definitions";
import { buildProfile, countSorted, measure, SIGNALS } from "./profile";
import { UNKNOWN } from "./vectors";

/** Makes the music of one listener: artists with genres and some songs each. */
function createMusic() {
  const artists = new Map<string, Artist>();
  const songs = new Map<string, Song>();
  const add = (
    genres: Record<string, number>,
    { count = 4, region }: { count?: number; region?: string } = {},
  ) => {
    const id = `artist-${artists.size}`;
    const own = Object.entries(genres).map(
      ([genre, weight]): StoredGenre => ({
        genre,
        weight,
        source: "musicbrainz",
        confidence: 0.8,
      }),
    );
    const vector = own.length > 0 ? genreVector(own, () => 1) : UNKNOWN;
    artists.set(id, {
      id,
      name: id,
      genres: own,
      region,
      vector,
      neighbours: new Map(),
    });
    return Array.from({ length: count }, (_, index) => {
      const song: Song = {
        id: `${id}-${index}`,
        key: `${id}-${index}`,
        name: `Song ${index}`,
        durationMs: 1,
        artistIds: [id],
        albumId: id,
        plays: 1,
        genres: vector,
        region,
      };
      songs.set(song.id, song);
      return song;
    });
  };
  return { artists, songs, add };
}

const cluster = ({ artists, songs }: ReturnType<typeof createMusic>) =>
  clusterByGenre({ artists }, [...songs.values()], {
    minSongs: 20,
    maxClusters: 12,
  });

test("a listener of one kind of music gets its finer genres", () => {
  const fans = {
    country: ["bluegrass", "outlaw country", "country pop", "americana"],
    "hip hop": ["french trap", "french drill", "french street rap", "g-funk"],
    classical: ["opera", "baroque", "string quartet", "solo piano"],
    metal: ["black metal", "thrash metal", "progressive metal", "doom metal"],
  };
  for (const [wide, narrow] of Object.entries(fans)) {
    const music = createMusic();
    for (const genre of narrow) {
      const name = genre === "string quartet" ? "chamber music" : genre;
      for (let artist = 0; artist < 8; artist += 1) {
        // Sources name the wide genre first and most often.
        music.add({ [wide]: 0.45, [name]: 0.55 });
      }
    }
    music.add({ techno: 1 });
    const names = cluster(music).map(({ genres }) => genres[0]);
    expect(names).toHaveLength(narrow.length);
    expect(names).not.toContain(wide);
  }
});

test("a listener of everything gets groups that a rule can hold", () => {
  const music = createMusic();
  for (const { name } of allGenres()) {
    music.add({ [name]: 1 }, { count: 2 });
  }
  const clusters = cluster(music);
  expect(clusters.length).toBeGreaterThan(8);
  expect(clusters.length).toBeLessThanOrEqual(12);
  for (const { genres } of clusters) {
    expect(rulesSchema.safeParse({ genres }).success).toBe(true);
  }
});

test("the region of a song counts, whichever it is", () => {
  const regionOf = (home: string, song: string | undefined) => {
    const music = createMusic();
    const items = Array.from({ length: 10 }, () =>
      music.add({ pop: 1 }, { count: 1, region: home }),
    ).flat();
    const [candidate] = music.add({ pop: 1 }, { count: 1, region: song });
    const profile = buildProfile(
      { id: "list", name: "List", items },
      music.songs,
    );
    const signals = measure(
      music,
      profile,
      candidate!,
      countSorted([profile], candidate!),
    );
    return signals[SIGNALS.indexOf("region")]!;
  };
  for (const [home, other] of [
    ["german", "english"],
    ["english", "german"],
    ["korean", "japanese"],
    ["latin", "nordic"],
  ] as const) {
    expect(regionOf(home, home)).toBeGreaterThan(regionOf(home, undefined));
    expect(regionOf(home, other)).toBeLessThan(regionOf(home, undefined));
    expect(regionOf(home, home)).toBeCloseTo(regionOf(other, other));
  }
});
