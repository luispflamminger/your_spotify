import { get } from "./api";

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

export const genresApi = {
  ofArtist: (id: string) =>
    get<{ genres: ArtistGenre[]; similar: SimilarArtist[] }>(
      `/genres/artist/${id}`,
    ),
};
