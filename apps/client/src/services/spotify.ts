const SITE = "https://open.spotify.com";

/**
 * Address of an item on the site of Spotify. Imports can create items that
 * have no Spotify ID yet ("local-…"). For these, it is a search for the name.
 */
export function spotifyUrl(
  type: "artist" | "album" | "track",
  { id, name }: { id: string; name: string },
  artist?: string,
) {
  return id.startsWith("local-")
    ? `${SITE}/search/${encodeURIComponent([name, artist].filter(Boolean).join(" "))}`
    : `${SITE}/${type}/${id}`;
}
