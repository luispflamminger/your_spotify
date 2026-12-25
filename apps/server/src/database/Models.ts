import { model } from "mongoose";

import { ActivitySchema } from "./schemas/activity";
import { AlbumSchema } from "./schemas/album";
import { ArtistSchema } from "./schemas/artist";
import { FeatureSettingsSchema } from "./schemas/featureSettings";
import { ArtistGenresSchema, ArtistSimilaritySchema } from "./schemas/genres";
import { GlobalPreferencesSchema } from "./schemas/globalPreference";
import { ImporterStateSchema } from "./schemas/import";
import { InfosSchema } from "./schemas/info";
import { InsightReportSchema } from "./schemas/insights";
import { JobStateSchema } from "./schemas/jobState";
import {
  LibraryBacklogSchema,
  LibraryDismissalSchema,
  LibraryItemSchema,
  LibraryPlaylistSchema,
  LibraryStateSchema,
} from "./schemas/library";
import { MigrationSchema } from "./schemas/migration";
import { PrivateDataSchema } from "./schemas/privateData";
import {
  RadarArtistSchema,
  RadarEventSchema,
  RadarIdentitySchema,
  RadarMarkSchema,
  RadarProfileSchema,
  RadarReleaseSchema,
  RadarSourceStateSchema,
  RadarVenueSchema,
} from "./schemas/radar";
import { RecapSchema } from "./schemas/recap";
import { SkipSchema } from "./schemas/skip";
import {
  PopularTracksSchema,
  SmartPlaylistSchema,
  SortingPlaylistSchema,
  SortingSuggestionSchema,
} from "./schemas/smartPlaylists";
import { TrackSchema } from "./schemas/track";
import { UserSchema } from "./schemas/user";

export const UserModel = model("User", UserSchema);
export const InfosModel = model("Infos", InfosSchema);
export const ArtistModel = model("Artist", ArtistSchema);
export const AlbumModel = model("Album", AlbumSchema);
export const TrackModel = model("Track", TrackSchema);
export const MigrationModel = model("Migration", MigrationSchema);
export const GlobalPreferencesModel = model(
  "GlobalPreference",
  GlobalPreferencesSchema,
);
export const ImporterStateModel = model("ImporterState", ImporterStateSchema);
export const SkipModel = model("Skip", SkipSchema);
export const InsightReportModel = model("InsightReport", InsightReportSchema);
export const JobStateModel = model("JobState", JobStateSchema);
export const ActivityModel = model("Activity", ActivitySchema);
export const FeatureSettingsModel = model(
  "FeatureSettings",
  FeatureSettingsSchema,
);
export const LibraryItemModel = model("LibraryItem", LibraryItemSchema);
export const LibraryPlaylistModel = model(
  "LibraryPlaylist",
  LibraryPlaylistSchema,
);
export const LibraryStateModel = model("LibraryState", LibraryStateSchema);
export const LibraryDismissalModel = model(
  "LibraryDismissal",
  LibraryDismissalSchema,
);
export const LibraryBacklogModel = model(
  "LibraryBacklog",
  LibraryBacklogSchema,
);
export const RecapModel = model("Recap", RecapSchema);
export const PrivateDataModel = model("PrivateData", PrivateDataSchema);
export const ArtistGenresModel = model("ArtistGenres", ArtistGenresSchema);
export const ArtistSimilarityModel = model(
  "ArtistSimilarity",
  ArtistSimilaritySchema,
);
export const SortingPlaylistModel = model(
  "SortingPlaylist",
  SortingPlaylistSchema,
);
export const SortingSuggestionModel = model(
  "SortingSuggestion",
  SortingSuggestionSchema,
);
export const SmartPlaylistModel = model("SmartPlaylist", SmartPlaylistSchema);
export const PopularTracksModel = model("PopularTracks", PopularTracksSchema);
export const RadarEventModel = model("RadarEvent", RadarEventSchema);
export const RadarSourceStateModel = model(
  "RadarSourceState",
  RadarSourceStateSchema,
);
export const RadarVenueModel = model("RadarVenue", RadarVenueSchema);
export const RadarIdentityModel = model("RadarIdentity", RadarIdentitySchema);
export const RadarArtistModel = model("RadarArtist", RadarArtistSchema);
export const RadarReleaseModel = model("RadarRelease", RadarReleaseSchema);
export const RadarMarkModel = model("RadarMark", RadarMarkSchema);
export const RadarProfileModel = model("RadarProfile", RadarProfileSchema);
