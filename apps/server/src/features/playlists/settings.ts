import { z } from "zod";

import { defineFeatureSettings } from "../settings";

const confidence = z.number().min(0.3).max(0.95);

export const playlistsSettings = defineFeatureSettings(
  "playlists",
  z.object({
    /** Suggest a playlist for a song from this confidence. */
    suggestFrom: confidence.default(0.5),
    /** Add songs without asking from this confidence. */
    addFrom: confidence.default(0.8),
  }),
);
