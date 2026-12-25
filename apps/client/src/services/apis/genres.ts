import { get } from "./api";
import { Progress } from "./progress";

export interface ArtistGenre {
  /** Name in the data, for example "uk drill". */
  genre: string;
  label: string;
  family: string;
  /** All weights of one artist sum up to 1. */
  weight: number;
}

export interface SimilarArtist {
  /** Only if the artist is part of the listening history. */
  artistId?: string;
  name: string;
  score: number;
}

/** The artists of the user whose genres were looked up. */
export interface GenresProgress extends Progress {
  /** Artists with at least one genre. */
  withGenres: number;
}

export const genresApi = {
  progress: () => get<GenresProgress>("/genres/progress"),
  ofArtist: (id: string) =>
    get<{ genres: ArtistGenre[]; similar: SimilarArtist[] }>(
      `/genres/artist/${id}`,
    ),
};
