const SITE = "https://open.spotify.com";

/**
 * True for music that is known only by its name from an import. It has no page
 * in Spotify, but one can search for it.
 */
export const isLocal = (id: string) => id.startsWith("local-");

/** What the link of `spotifyUrl` does. */
export const spotifyLinkLabel = (id: string) =>
  isLocal(id) ? "Search in Spotify" : "Open in Spotify";

/**
 * Address of an item on the site of Spotify. Imports can create items that
 * have no Spotify ID yet ("local-…"). For these, it is a search for the name.
 */
export function spotifyUrl(
  type: "artist" | "album" | "track",
  { id, name }: { id: string; name: string },
  artist?: string,
) {
  return isLocal(id)
    ? `${SITE}/search/${encodeURIComponent([name, artist].filter(Boolean).join(" "))}`
    : `${SITE}/${type}/${id}`;
}
