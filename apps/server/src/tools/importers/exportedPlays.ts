import { readFile } from "fs/promises";

import { z } from "zod";

import { Infos, PlayPlatform } from "../../database/schemas/info";
import { UNKNOWN_ALBUM } from "../../spotify/unknownNames";

// One entry of the extended streaming history. The files of the years before
// 2023 ("endsong") and the present ones ("Streaming_History_Audio") share
// these fields. Podcasts, audiobooks and some videos have no track. The files
// also have IP addresses, which must never be stored: only the fields below
// are read.
const exportFileSchema = z.array(
  z.object({
    ts: z.string(),
    ms_played: z.number(),
    spotify_track_uri: z.string().nullish(),
    master_metadata_track_name: z.string().nullish(),
    master_metadata_album_artist_name: z.string().nullish(),
    master_metadata_album_album_name: z.string().nullish(),
    platform: z.string().nullish(),
    conn_country: z.string().nullish(),
    reason_start: z.string().nullish(),
    reason_end: z.string().nullish(),
    shuffle: z.boolean().nullish(),
    skipped: z.boolean().nullish(),
    offline: z.boolean().nullish(),
  }),
);

type ExportEntry = z.infer<typeof exportFileSchema>[number];

/** The fields of a play that only the streaming history has. */
export type PlayDetails = Pick<
  Infos,
  | "msPlayed"
  | "skipped"
  | "shuffle"
  | "offline"
  | "platform"
  | "country"
  | "reasonStart"
  | "reasonEnd"
>;

export interface ExportedPlay {
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  /** When the play ended, like the time of recorded plays. */
  playedAt: Date;
  msPlayed: number;
  details: PlayDetails;
}

const TRACK_URI = /^spotify:track:([A-Za-z0-9]{22})$/;
const COUNTRY = /^[A-Z]{2}$/;
const UNKNOWN_COUNTRY = "ZZ";

// The first match wins: "Partner google cast_tv" is a TV, and "web_player
// windows 10" is a browser.
const PLATFORM_PATTERNS: [RegExp, PlayPlatform][] = [
  [/web_?player|^web\b/, "web"],
  [/playstation|\bps[345]\b|scei|xbox|nintendo/, "console"],
  [/android auto|carplay|\bcar\b|automotive|tesla|car[ _-]?thing/, "car"],
  [
    /cast_voice|sonos|speaker|google_home|nest_(mini|audio|hub)|homepod|echo|alexa|bose|avr|receiver|hifi|soundbar/,
    "speaker",
  ],
  [
    /cast|\btv\b|_tv|tv_|android ?tv|tvos|tizen|webos|bravia|roku|fire_?tv|chromecast/,
    "tv",
  ],
  [/\bios\b|iphone|ipad|ipod|watchos/, "ios"],
  [/android/, "android"],
  [/windows/, "windows"],
  [/\bos ?x\b|mac ?os|macintosh/, "mac"],
  [/linux|ubuntu|debian/, "linux"],
];

export function toPlatform(text: string): PlayPlatform {
  const lower = text.toLowerCase();
  return (
    PLATFORM_PATTERNS.find(([pattern]) => pattern.test(lower))?.[1] ?? "other"
  );
}

const NO_PLATFORM = "not_applicable";

function toPlay(entry: ExportEntry): ExportedPlay | undefined {
  const trackId = TRACK_URI.exec(entry.spotify_track_uri ?? "")?.[1];
  const trackName = entry.master_metadata_track_name;
  const artistName = entry.master_metadata_album_artist_name;
  const playedAt = new Date(entry.ts);
  if (
    !trackId ||
    !trackName ||
    !artistName ||
    Number.isNaN(playedAt.getTime())
  ) {
    return undefined;
  }
  const country = entry.conn_country ?? "";
  const details: PlayDetails = {
    msPlayed: entry.ms_played,
    skipped: entry.skipped ?? undefined,
    shuffle: entry.shuffle ?? undefined,
    offline: entry.offline ?? undefined,
    platform:
      entry.platform && entry.platform !== NO_PLATFORM
        ? toPlatform(entry.platform)
        : undefined,
    country:
      COUNTRY.test(country) && country !== UNKNOWN_COUNTRY
        ? country
        : undefined,
    reasonStart: entry.reason_start || undefined,
    reasonEnd: entry.reason_end || undefined,
  };
  return {
    trackId,
    trackName,
    artistName,
    albumName: entry.master_metadata_album_album_name || UNKNOWN_ALBUM,
    playedAt,
    msPlayed: entry.ms_played,
    details,
  };
}

/**
 * Reads one file of the extended streaming history. The result has one entry
 * per entry of the file, so that a position in it stays valid. Entries that
 * are not music are undefined.
 */
export async function readExportFile(path: string) {
  const entries = exportFileSchema.parse(
    JSON.parse(await readFile(path, "utf8")),
  );
  return entries.map(toPlay);
}
