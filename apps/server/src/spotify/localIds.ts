import { createHash } from "crypto";

import { compact } from "../tools/utils";

// The extended streaming history has real track IDs, but only names for
// artists and albums. Until Spotify gives their real IDs, they get an ID made
// from the name. The same name always gets the same ID, so an import that runs
// again finds its own data, and the names of a real artist or album lead to
// the local entry that it replaces.
const LOCAL_ID_PREFIX = "local-";
const HASH_LENGTH = 22;

export const isLocalId = (id: string) => id.startsWith(LOCAL_ID_PREFIX);

/** Filter for real Spotify IDs, for example before a Spotify request. */
export const NOT_LOCAL_ID = { $not: new RegExp(`^${LOCAL_ID_PREFIX}`) };

const normalizeName = (name: string) =>
  name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

const localId = (...names: string[]) =>
  LOCAL_ID_PREFIX +
  createHash("sha256")
    .update(names.map(normalizeName).join("\n"))
    .digest("hex")
    .slice(0, HASH_LENGTH);

export const localArtistId = (name: string) => localId("artist", name);

export const localAlbumId = (artistName: string, albumName: string) =>
  localId("album", artistName, albumName);

const searchUrl = (words: string[], type: "artists" | "albums") =>
  `https://open.spotify.com/search/${encodeURIComponent(compact(words).join(" "))}/${type}`;

/** Without a real ID, the search page is the best link to Spotify. */
export const artistSearchUrl = (name: string) => searchUrl([name], "artists");

export const albumSearchUrl = (artistName: string, albumName: string) =>
  searchUrl([artistName, albumName], "albums");
