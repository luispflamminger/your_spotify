/** Lists of artists as text. */
export const artistNames = (artists: { name: string }[]) =>
  artists.map((artist) => artist.name).join(", ");

/** Opens the page of Spotify, which can start the app of Spotify. */
export const spotifyUrl = (kind: "album" | "playlist", id: string) =>
  `https://open.spotify.com/${kind}/${id}`;
