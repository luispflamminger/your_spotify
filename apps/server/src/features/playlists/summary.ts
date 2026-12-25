import { MusicContext, Song } from "./context";

const MAX_GENRES = 8;
const MAX_ARTISTS = 8;

/** What a list of songs is made of, biggest shares first. */
export function summarise(
  context: Pick<MusicContext, "artists">,
  songs: Song[],
) {
  const genres = new Map<string, number>();
  const artists = new Map<string, number>();
  const years = new Map<number, number>();
  let withGenre = 0;
  for (const song of songs) {
    const artistId = song.artistIds[0]!;
    artists.set(artistId, (artists.get(artistId) ?? 0) + 1);
    if (song.year) {
      years.set(song.year, (years.get(song.year) ?? 0) + 1);
    }
    const own = context.artists.get(artistId)?.genres ?? [];
    withGenre += own.length > 0 ? 1 : 0;
    for (const { genre, weight } of own) {
      genres.set(genre, (genres.get(genre) ?? 0) + weight);
    }
  }
  return {
    genres: [...genres]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, MAX_GENRES)
      .map(([genre, weight]) => ({
        genre,
        share: Math.round((1000 * weight) / withGenre) / 1000,
      })),
    artists: [...artists]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, MAX_ARTISTS)
      .map(([artistId, count]) => ({ artistId, songs: count })),
    years: [...years]
      .sort((a, b) => a[0] - b[0])
      .map(([year, count]) => ({ year, songs: count })),
  };
}
