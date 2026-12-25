import { genreLabel } from "../genres/vocabulary";
import { plural } from "../library/text";
import { MusicContext, Song } from "./context";
import { PlaylistProfile } from "./profile";
import { GenreVector, strongestGenres } from "./vectors";

const MAX_REASONS = 3;

/** The genre that two songs or lists share most. */
export function sharedGenre(a: GenreVector, b: GenreVector) {
  const [genre] = strongestGenres(
    a.map((value, index) => value * b[index]!),
    1,
  );
  return genre;
}

/** Short sentences that say why a song fits into a playlist. */
export function explainFit(
  context: Pick<MusicContext, "artists">,
  profile: PlaylistProfile,
  song: Song,
): string[] {
  const reasons: string[] = [];
  const nameOf = (id: string) => context.artists.get(id)?.name;

  const known = song.artistIds.find((id) => profile.artistCounts.get(id));
  if (known && nameOf(known)) {
    const songs = profile.artistCounts.get(known)!;
    reasons.push(`Has ${plural(songs, "song")} by ${nameOf(known)}`);
  }
  if (profile.albumCounts.get(song.albumId)) {
    reasons.push("Has songs from the same album");
  }
  const named = sharedGenre(song.genres, profile.nameGenres);
  const usual = sharedGenre(song.genres, profile.genreSum);
  if (named) {
    reasons.push(`${genreLabel(named)}, like the name says`);
  } else if (usual) {
    reasons.push(`Mostly ${genreLabel(usual)}, like this song`);
  }
  if (!known) {
    const neighbours = context.artists.get(song.artistIds[0]!)?.neighbours;
    const [closest] = [...(neighbours ?? [])]
      .filter(([id]) => profile.artistCounts.get(id))
      .sort((a, b) => b[1] - a[1]);
    if (closest && nameOf(closest[0])) {
      reasons.push(`Similar to ${nameOf(closest[0])}`);
    }
  }
  if (reasons.length < MAX_REASONS && song.year && profile.years > 0) {
    const near = [...profile.yearCounts]
      .filter(([year]) => Math.abs(year - song.year!) <= 1)
      .reduce((sum, [, songs]) => sum + songs, 0);
    if (near / profile.years >= 0.4) {
      reasons.push(`Many songs from around ${song.year}`);
    }
  }
  return reasons.slice(0, MAX_REASONS);
}
