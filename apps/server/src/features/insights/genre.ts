import { ArtistGenresModel, InfosModel } from "../../database/Models";
import { ItemType } from "../../database/queries/stats";
import { basicMatch } from "../../database/queries/statsTools";
import { User } from "../../database/schemas/user";
import { GenreRange } from "../genres";
import { Entities, getEntities } from "./entities";
import { zoneOf } from "./history";
import { Tally } from "./tally";

const ARTISTS = 8;
const SONGS_SHOWN = 8;
const SONGS = 50;

export interface GenreStory extends Entities {
  topArtists: { artistId: string; ms: number }[];
  /** Most played songs of artists whose main genre this is. */
  songIds: string[];
  /** Listening time per quarter, "2024-04" is the second one of 2024. */
  quarters: { quarter: string; ms: number }[];
}

/** What a genre means for the user: artists, songs and how it went. */
export async function getGenreStory(
  user: User,
  genre: string,
  { start, end }: GenreRange,
): Promise<GenreStory> {
  const found = await ArtistGenresModel.find(
    { "genres.genre": genre },
    { _id: 0, artistId: 1, genres: 1 },
  ).lean();
  const weights = new Map(
    found.map(({ artistId, genres }) => [
      artistId,
      genres.find((entry) => entry.genre === genre)!.weight,
    ]),
  );
  // For the songs, a genre that an artist only touches says too little.
  const mainArtists = new Set(
    found
      .filter(({ genres }) => genres[0]!.genre === genre)
      .map(({ artistId }) => artistId),
  );
  const match = [
    { $match: { primaryArtistId: { $in: [...weights.keys()] } } },
    ...basicMatch(user._id, start, end),
  ];
  const [songs, quarters] = await Promise.all([
    InfosModel.aggregate<{
      _id: string;
      artistId: string;
      plays: number;
      ms: number;
    }>([
      ...match,
      {
        $group: {
          _id: ItemType.track.key,
          artistId: { $first: "$primaryArtistId" },
          plays: { $sum: 1 },
          ms: { $sum: "$durationMs" },
        },
      },
      { $sort: { plays: -1, ms: -1, _id: 1 } },
    ]),
    InfosModel.aggregate<{
      _id: { quarter: string; artistId: string };
      ms: number;
    }>([
      ...match,
      {
        $group: {
          _id: {
            quarter: {
              $dateTrunc: {
                date: "$played_at",
                unit: "quarter",
                timezone: zoneOf(user).name,
              },
            },
            artistId: "$primaryArtistId",
          },
          ms: { $sum: "$durationMs" },
        },
      },
      {
        $set: {
          "_id.quarter": {
            $dateToString: {
              date: "$_id.quarter",
              format: "%Y-%m",
              timezone: zoneOf(user).name,
            },
          },
        },
      },
    ]),
  ]);

  const artists = new Tally<string>();
  for (const { artistId, ms } of songs) {
    artists.add(artistId, ms * weights.get(artistId)!);
  }
  const perQuarter = new Tally<string>();
  for (const { _id, ms } of quarters) {
    perQuarter.add(_id.quarter, ms * weights.get(_id.artistId)!);
  }
  const topArtists = artists
    .ranked()
    .slice(0, ARTISTS)
    .map(([artistId, ms]) => ({ artistId, ms: Math.round(ms) }));
  const ofGenre = songs.filter(({ artistId }) => mainArtists.has(artistId));
  const songIds = (ofGenre.length > 0 ? ofGenre : songs)
    .slice(0, SONGS)
    .map((song) => song._id);
  return {
    topArtists,
    songIds,
    quarters: [...perQuarter]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([quarter, ms]) => ({ quarter, ms: Math.round(ms) })),
    ...(await getEntities({
      artistIds: topArtists.map((artist) => artist.artistId),
      songIds: songIds.slice(0, SONGS_SHOWN),
    })),
  };
}
