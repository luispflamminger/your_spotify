import { z } from "zod";

import { ArtistModel } from "../../../database/Models";
import { ArtistName, mediumImage } from "../queries";
import { simplify } from "../recordings";
import { joinNames } from "../text";
import { LibraryView } from "../view";
import { defineRule, Suggestion } from "./types";

const VARIOUS_ARTISTS_ID = "0LyfQWJT6nXafLPZqxe9Of";
// Names that Spotify uses in several languages for compilations.
const VARIOUS_ARTISTS = new Set([
  "various artists",
  "various",
  "verschiedene interpreten",
  "verschiedene kunstler",
  "varios artistas",
  "artistes divers",
  "multi interpretes",
]);
const MAX_ALBUMS_IN_REASON = 2;

const isVariousArtists = ({ id, name }: ArtistName) =>
  id === VARIOUS_ARTISTS_ID || VARIOUS_ARTISTS.has(simplify(name));

/** Collects why to follow each artist who is not followed yet. */
async function collectArtists<T>(
  view: LibraryView,
  items: T[],
  artistsOf: (item: T) => ArtistName[],
) {
  const [followed, hidden] = await Promise.all([
    view.followed(),
    view.hiddenArtists(),
  ]);
  const followedIds = new Set(followed.map((artist) => artist.id));
  const found = new Map<string, { artist: ArtistName; items: T[] }>();
  for (const item of items) {
    for (const artist of artistsOf(item)) {
      if (
        followedIds.has(artist.id) ||
        hidden.has(artist.id) ||
        isVariousArtists(artist) ||
        // Spotify has artists without a name.
        !artist.name
      ) {
        continue;
      }
      const entry = found.get(artist.id) ?? { artist, items: [] };
      entry.items.push(item);
      found.set(artist.id, entry);
    }
  }
  return [...found.values()].sort((a, b) => b.items.length - a.items.length);
}

async function toSuggestions(
  found: { artist: ArtistName; reason: string }[],
): Promise<Suggestion[]> {
  const stored = await ArtistModel.find(
    { id: { $in: found.map(({ artist }) => artist.id) } },
    { _id: 0, id: 1, images: 1 },
  ).lean();
  const images = new Map(
    stored.map(({ id, images: list }) => [id, mediumImage(list)]),
  );
  return found.map(({ artist: { id, name }, reason }) => ({
    key: id,
    entry: { kind: "artist", id, name, image: images.get(id) },
    reason,
  }));
}

export const followAlbumArtists = defineRule({
  action: "add",
  settings: z.object({
    /** Spotify calls an EP a single too. */
    includeSingles: z.boolean().default(true),
  }),
  find: async (view, { includeSingles }) => {
    const albums = (await view.saved()).filter(
      (album) => includeSingles || album.type !== "single",
    );
    const found = await collectArtists(view, albums, (album) => album.artists);
    return toSuggestions(
      found.map(({ artist, items }) => ({
        artist,
        reason: `You saved ${joinNames(
          items.map((album) => album.name),
          MAX_ALBUMS_IN_REASON,
        )}`,
      })),
    );
  },
});

/** So many songs as a guest say as much as one own song. */
const GUEST_SONGS_PER_OWN_SONG = 3;

export const followLikedArtists = defineRule({
  action: "add",
  settings: z.object({
    minLikedSongs: z.number().int().min(1).max(100).default(5),
  }),
  find: async (view, { minLikedSongs }) => {
    const found = await collectArtists(
      view,
      await view.liked(),
      (track) => track.artists,
    );
    const artists = found
      .map(({ artist, items }) => {
        const own = items.filter(
          ({ artists: [main], album }) =>
            main?.id === artist.id ||
            album.artists.some(({ id }) => id === artist.id),
        ).length;
        const guest = items.length - own;
        const weight = own + Math.floor(guest / GUEST_SONGS_PER_OWN_SONG);
        return { artist, own, guest, weight };
      })
      .filter(({ weight }) => weight >= minLikedSongs)
      .sort((a, b) => b.weight - a.weight);
    return toSuggestions(
      artists.map(({ artist, own, guest }) => ({
        artist,
        reason: explainLikes(own, guest),
      })),
    );
  },
});

function explainLikes(own: number, guest: number) {
  if (guest === 0) {
    return `You like ${own} of their songs`;
  }
  return own === 0
    ? `You like ${guest} songs with them`
    : `You like ${own} of their songs, and ${guest} more with them`;
}
