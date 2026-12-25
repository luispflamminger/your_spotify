import {
  findListenBrainzRecordings,
  LISTENBRAINZ_BATCH,
  ListenBrainzRecording,
} from "../../tools/apis/listenBrainzApi";
import { chunk, uniq } from "../../tools/misc";
import { isSameName, isSameTitle, mainTitle } from "./matching";

/** An artist and songs by it, the most played first. */
export interface ArtistSongs {
  name: string;
  titles: string[];
}

export interface IdentifiedArtist {
  mbid: string;
  /** Several songs lead to this artist, so it is no namesake. */
  sure: boolean;
}

// Many artists have a song with such a title.
const COMMON_TITLES = /^(intro|outro|interlude|skit|prelude|untitled|home)$/i;
const MIN_TITLE_LENGTH = 4;

const GUESTS =
  /\s+(?:feat\.?|ft\.?|featuring|with|x|vs\.?|and)\s+|\s*[,;&/×]\s*/i;

/** The MusicBrainz ID of the artist in the credit of a song. */
function readCredit(recording: ListenBrainzRecording, name: string) {
  const { artist_credit_name: credit, artist_mbids: mbids } = recording;
  if (mbids.length === 1) {
    return isSameName(credit, name) ? mbids[0] : undefined;
  }
  // The IDs have the order of the names. A duo such as "A & B" that has no
  // entry of its own is not the same as its first member.
  return isSameName(credit.split(GUESTS)[0]!, name) && !isSameName(credit, name)
    ? mbids[0]
    : undefined;
}

function decide(votes: Map<string, Set<string>>): IdentifiedArtist | undefined {
  const [first, second] = [...votes].sort((a, b) => b[1].size - a[1].size);
  if (!first || first[1].size === second?.[1].size) {
    // Nothing, or two artists with the same name.
    return undefined;
  }
  const [mbid, titles] = first;
  const [title = ""] = titles;
  const isClear =
    title.length >= MIN_TITLE_LENGTH && !COMMON_TITLES.test(title);
  return titles.size > 1
    ? { mbid, sure: true }
    : isClear
      ? { mbid, sure: false }
      : undefined;
}

/**
 * Finds artists in MusicBrainz by their songs, so that namesakes do not
 * match. The answers have the order of the artists.
 */
export async function identifyBySongs(
  artists: ArtistSongs[],
  find = findListenBrainzRecordings,
): Promise<(IdentifiedArtist | undefined)[]> {
  const questions = artists.flatMap(({ name, titles }, artist) =>
    // Spotify writes "Song - Remastered 2011", MusicBrainz often "Song".
    uniq(titles.flatMap((title) => [title, mainTitle(title)])).map((title) => ({
      artist,
      song: { artist: name, title },
    })),
  );
  const votes = artists.map(() => new Map<string, Set<string>>());
  for (const part of chunk(questions, LISTENBRAINZ_BATCH)) {
    for (const recording of await find(part.map(({ song }) => song))) {
      const { artist, song } = part[recording.index]!;
      const mbid = readCredit(recording, song.artist);
      if (mbid && isSameTitle(recording.recording_name, song.title)) {
        const titles = votes[artist]!.get(mbid) ?? new Set();
        votes[artist]!.set(mbid, titles.add(mainTitle(song.title)));
      }
    }
  }
  return votes.map(decide);
}
