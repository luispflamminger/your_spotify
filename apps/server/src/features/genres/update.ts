import {
  ArtistGenresModel,
  ArtistSimilarityModel,
  TrackModel,
} from "../../database/Models";
import { StoredGenre } from "../../database/schemas/genres";
import { chunk } from "../../tools/misc";
import { Associations, getArtistAssociations } from "./association";
import {
  ArtistFacts,
  directGenres,
  guessGenres,
  isSpecific,
  Neighbour,
} from "./derive";
import { germanTitleShare } from "./matching";

const WRITE_BATCH = 1000;
// Playing two artists together is a weaker hint than their similarity.
const LISTENING_WEIGHT = 1.5;
// The second round reaches artists whose neighbours were guesses, too.
const GUESS_ROUNDS = 2;

interface Entry {
  artistId: string;
  facts: ArtistFacts;
  direct: StoredGenre[];
  neighbours: Neighbour[];
}

async function getTitlesByArtist() {
  const rows = await TrackModel.aggregate<{ _id: string; titles: string[] }>([
    { $project: { name: 1, artist: { $first: "$artists" } } },
    { $group: { _id: "$artist", titles: { $addToSet: "$name" } } },
  ]);
  return new Map(rows.map((row) => [row._id, row.titles]));
}

async function loadEntries(associations: Associations) {
  const [artists, similarities, titlesByArtist] = await Promise.all([
    ArtistGenresModel.find().sort({ artistId: 1 }).lean(),
    ArtistSimilarityModel.find().lean(),
    getTitlesByArtist(),
  ]);
  const idByMbid = new Map(artists.map((a) => [a.mbid, a.artistId]));
  const idByDeezerId = new Map(artists.map((a) => [a.deezerId, a.artistId]));
  const entries = new Map(
    artists.map((artist): [string, Entry] => {
      const titles = titlesByArtist.get(artist.artistId) ?? [];
      const facts: ArtistFacts = {
        tags: artist.tags ?? {},
        country: artist.country,
        germanTitles: germanTitleShare(titles),
        titles: titles.length,
      };
      return [
        artist.artistId,
        {
          artistId: artist.artistId,
          facts,
          direct: directGenres(facts),
          neighbours: [],
        },
      ];
    }),
  );
  for (const { artistId, edges } of similarities) {
    for (const { mbid, deezerId, score } of edges) {
      const other =
        (mbid && idByMbid.get(mbid)) ||
        (deezerId && idByDeezerId.get(deezerId));
      if (other && other !== artistId) {
        const edge = { weight: score, source: "similar" as const };
        entries.get(artistId)?.neighbours.push({ artistId: other, ...edge });
        entries.get(other)?.neighbours.push({ artistId, ...edge });
      }
    }
  }
  for (const [artistId, partners] of associations) {
    for (const [other, score] of partners) {
      entries
        .get(artistId)
        ?.neighbours.push({
          artistId: other,
          weight: score * LISTENING_WEIGHT,
          source: "listening",
        });
    }
  }
  return entries;
}

/** Computes the genres of all entries from the stored tags and neighbours. */
export function computeGenres(entries: Map<string, Entry>) {
  const genres = new Map<string, StoredGenre[]>();
  const vague: Entry[] = [];
  for (const entry of entries.values()) {
    if (entry.direct.length > 0) {
      genres.set(entry.artistId, entry.direct);
    }
    if (!isSpecific(entry.direct)) {
      vague.push(entry);
    }
  }
  for (let round = 0; round < GUESS_ROUNDS; round += 1) {
    const guesses = vague.map((entry) => ({
      artistId: entry.artistId,
      guess: guessGenres(entry.facts, entry.direct, entry.neighbours, (id) =>
        genres.get(id),
      ),
    }));
    // Not inside the loop above: the order of the artists must not matter.
    for (const { artistId, guess } of guesses) {
      if (guess.length > 0) {
        genres.set(artistId, guess);
      }
    }
  }
  return genres;
}

/**
 * Updates the genres of all artists from the stored answers of the sources.
 * This needs no request, so it can run again after each change of the rules.
 */
export async function updateGenres() {
  const entries = await loadEntries(await getArtistAssociations());
  const genres = computeGenres(entries);
  for (const batch of chunk([...entries.keys()], WRITE_BATCH)) {
    await ArtistGenresModel.bulkWrite(
      batch.map((artistId) => ({
        updateOne: {
          filter: { artistId },
          update: { $set: { genres: genres.get(artistId) ?? [] } },
        },
      })),
      { ordered: false },
    );
  }
  return { artists: entries.size, withGenres: genres.size };
}
