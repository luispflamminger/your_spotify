import { api, PlaySums, TopParams } from "../../services/apis/api";
import { SpotifyImage } from "../../services/types";

export type ChartKind = "songs" | "artists" | "albums";

/** The same shape for songs, artists and albums. */
export interface ChartItem extends PlaySums {
  id: string;
  name: string;
  images: SpotifyImage[];
  artist?: { id: string; name: string };
  album?: { id: string; name: string };
  genres: string[];
  /** Number of different songs. */
  differents: number;
  /** Sums of all songs, artists or albums, for the share. */
  all: PlaySums;
}

/** Names that the server uses for the three kinds. */
export const RANK_TYPES = {
  songs: "track",
  artists: "artist",
  albums: "album",
} as const;

export const PAGES = {
  songs: "song",
  artists: "artist",
  albums: "album",
} as const;

export async function loadChart(
  kind: ChartKind,
  params: TopParams,
): Promise<ChartItem[]> {
  const sums = (item: {
    count: number;
    duration_ms: number;
    total_count: number;
    total_duration_ms: number;
    differents: number;
  }) => ({
    count: item.count,
    duration_ms: item.duration_ms,
    differents: item.differents,
    all: { count: item.total_count, duration_ms: item.total_duration_ms },
  });
  if (kind === "songs") {
    const { data } = await api.getBestSongs(params);
    return data.map((item) => ({
      ...sums(item),
      id: item.track.id,
      name: item.track.name,
      images: item.album.images,
      artist: item.artist,
      album: item.album,
      genres: [],
    }));
  }
  if (kind === "artists") {
    const { data } = await api.getBestArtists(params);
    return data.map((item) => ({
      ...sums(item),
      id: item.artist.id,
      name: item.artist.name,
      images: item.artist.images,
      genres: item.artist.genres,
    }));
  }
  const { data } = await api.getBestAlbums(params);
  return data.map((item) => ({
    ...sums(item),
    id: item.album.id,
    name: item.album.name,
    images: item.album.images,
    artist: item.artist,
    genres: [],
  }));
}
