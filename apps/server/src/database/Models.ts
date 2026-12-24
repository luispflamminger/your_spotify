import { model } from "mongoose";

import { ActivitySchema } from "./schemas/activity";
import { AlbumSchema } from "./schemas/album";
import { ArtistSchema } from "./schemas/artist";
import { FeatureSettingsSchema } from "./schemas/featureSettings";
import { GlobalPreferencesSchema } from "./schemas/globalPreference";
import { ImporterStateSchema } from "./schemas/import";
import { InfosSchema } from "./schemas/info";
import { JobStateSchema } from "./schemas/jobState";
import { MigrationSchema } from "./schemas/migration";
import { PrivateDataSchema } from "./schemas/privateData";
import { SkipSchema } from "./schemas/skip";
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
export const JobStateModel = model("JobState", JobStateSchema);
export const ActivityModel = model("Activity", ActivitySchema);
export const FeatureSettingsModel = model(
  "FeatureSettings",
  FeatureSettingsSchema,
);
export const PrivateDataModel = model("PrivateData", PrivateDataSchema);
