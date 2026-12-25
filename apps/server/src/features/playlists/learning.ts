import { MusicContext, Song } from "./context";
import {
  buildProfile,
  countSorted,
  measure,
  PlaylistProfile,
  withoutSong,
} from "./profile";
import { Model, score, sigmoid, trainModel } from "./regression";

/** Playlists with fewer songs do not show what they are about. */
export const MIN_SONGS = 8;
const FOLDS = 5;
/** At most so many songs of one playlist are tests, spread over the list. */
const MAX_TESTS_PER_PLAYLIST = 60;
// Pretended results, so that a few lucky tests do not make a playlist sure.
const PRIOR_TESTS = 4;

export interface TestResult {
  /** How often the playlist was suggested for a hidden song. */
  suggested: number;
  /** How often that was right. */
  right: number;
  /** Songs of the playlist that were hidden. */
  hidden: number;
}

export interface Learned {
  model: Model;
  profiles: Map<string, PlaylistProfile>;
  /** Makes the scores of each playlist honest, see `calibrate`. */
  offsets: Map<string, number>;
  /** The tests of each playlist: the confidence, and if it was right. */
  tests: Map<string, { confidence: number; matches: boolean }[]>;
}

interface Row {
  playlistId: string;
  signals: number[];
  matches: boolean;
  fold: number;
  score: number;
}

type LearnablePlaylist = MusicContext["playlists"][number];

/** Songs whose playlists are known: sorted liked songs and some members. */
function testSongs(songs: Map<string, Song>, profiles: PlaylistProfile[]) {
  const tests = new Set<Song>();
  for (const profile of profiles) {
    const members = [...profile.songs];
    const step = Math.max(1, members.length / MAX_TESTS_PER_PLAYLIST);
    for (let i = 0; i < members.length; i += step) {
      tests.add(members[Math.floor(i)]!);
    }
  }
  for (const song of songs.values()) {
    if (song.likedAt && profiles.some((profile) => profile.songs.has(song))) {
      tests.add(song);
    }
  }
  return [...tests].sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * The model does not know that one playlist gets many songs and another one
 * few. This finds the number to add to the scores of one playlist, so that
 * the sum of its confidences is the number of right answers.
 */
function calibrate(rows: Pick<Row, "score" | "matches">[]) {
  const average =
    rows.reduce((sum, row) => sum + sigmoid(row.score), 0) / rows.length;
  const matches =
    rows.filter((row) => row.matches).length + PRIOR_TESTS * average;
  const expected = matches / (rows.length + PRIOR_TESTS);
  let [low, high] = [-10, 10];
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    const sum = rows.reduce((acc, row) => acc + sigmoid(row.score + middle), 0);
    if (sum / rows.length < expected) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

/** Lets other requests run between long calculations. */
const pause = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Learns how the user sorts songs into playlists, and tests itself: each test
 * song is hidden from all playlists, and a model that never saw it says where
 * it belongs.
 */
export async function learn(
  context: MusicContext,
  playlists: LearnablePlaylist[],
): Promise<Learned> {
  const profiles = playlists
    .map((playlist) => buildProfile(playlist, context.songs))
    .filter((profile) => profile.songs.size >= MIN_SONGS);
  const rows: Row[] = [];
  for (const [index, song] of testSongs(context.songs, profiles).entries()) {
    const sorted = countSorted(profiles, song);
    for (const profile of profiles) {
      rows.push({
        playlistId: profile.id,
        matches: profile.songs.has(song),
        fold: index % FOLDS,
        score: 0,
        signals: withoutSong(profile, song, () =>
          measure(context, profile, song, sorted),
        ),
      });
    }
    if (index % 50 === 0) {
      await pause();
    }
  }

  for (let fold = 0; fold < FOLDS; fold += 1) {
    const model = trainModel(rows.filter((row) => row.fold !== fold));
    for (const row of rows) {
      if (row.fold === fold) {
        row.score = score(model, row.signals);
      }
    }
    await pause();
  }

  const offsets = new Map<string, number>();
  const tests: Learned["tests"] = new Map();
  for (const { id } of profiles) {
    const own = rows.filter((row) => row.playlistId === id);
    offsets.set(id, calibrate(own));
    // Here also the offset comes from the other songs only.
    tests.set(
      id,
      Array.from({ length: FOLDS }, (_, fold) => {
        const offset = calibrate(own.filter((row) => row.fold !== fold));
        return own
          .filter((row) => row.fold === fold)
          .map((row) => ({
            confidence: sigmoid(row.score + offset),
            matches: row.matches,
          }));
      }).flat(),
    );
  }
  return {
    model: trainModel(rows),
    profiles: new Map(profiles.map((profile) => [profile.id, profile])),
    offsets,
    tests,
  };
}

/** How the tests of a playlist went for a confidence threshold. */
export function testResult(
  tests: { confidence: number; matches: boolean }[],
  threshold: number,
): TestResult {
  const suggested = tests.filter((test) => test.confidence >= threshold);
  return {
    suggested: suggested.length,
    right: suggested.filter((test) => test.matches).length,
    hidden: tests.filter((test) => test.matches).length,
  };
}

export interface Fit {
  playlistId: string;
  /** From 0 to 1, how likely the user would add the song. */
  confidence: number;
  signals: number[];
}

/** How well a song fits into each playlist that does not have it, best first. */
export function findPlaylists(
  context: Pick<MusicContext, "artists">,
  learned: Learned,
  song: Song,
): Fit[] {
  const profiles = [...learned.profiles.values()];
  const sorted = countSorted(profiles, song);
  return profiles
    .filter((profile) => !profile.songs.has(song))
    .map((profile) => {
      const signals = measure(context, profile, song, sorted);
      return {
        playlistId: profile.id,
        signals,
        confidence: sigmoid(
          score(learned.model, signals) + learned.offsets.get(profile.id)!,
        ),
      };
    })
    .sort((a, b) => b.confidence - a.confidence);
}
