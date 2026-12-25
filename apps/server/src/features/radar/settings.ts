import { z } from "zod";

import { defineFeatureSettings } from "../settings";

export const placeSchema = z.object({
  city: z.string().trim().min(1).max(100),
  /** ISO 3166-1 alpha-2 code. */
  country: z.string().length(2).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timeZone: z.string().refine((timeZone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone"),
});
export type Place = z.infer<typeof placeSchema>;

export const BERLIN: Place = {
  city: "Berlin",
  country: "DE",
  latitude: 52.52,
  longitude: 13.405,
  timeZone: "Europe/Berlin",
};

export const radarSettings = defineFeatureSettings(
  "radar",
  z.object({
    place: placeSchema.default(BERLIN),
    radiusKm: z.number().int().min(5).max(300).default(50),
    /** People travel further for a festival. 0 turns this off. */
    festivalRadiusKm: z.number().int().min(0).max(2000).default(600),
    announceConcerts: z.boolean().default(true),
    remindTwoWeeksBefore: z.boolean().default(true),
    remindDayBefore: z.boolean().default(true),
    /** Reminders also for "interested", not only for "going". */
    remindInterested: z.boolean().default(true),
    /** All concerts of watched artists, not only the marked ones. */
    calendarHasAll: z.boolean().default(false),
    /** Empty: no messages. */
    webhookUrl: z.string().trim().max(500).default(""),
  }),
);
export type RadarSettings = Awaited<ReturnType<typeof radarSettings.get>>;

interface Position {
  latitude?: number;
  longitude?: number;
}

/** Up to this distance, two places are in the same city. */
export const SAME_CITY_KM = 25;

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Undefined when one of the positions is not known. */
export function distanceKm(a: Position, b: Position) {
  if (
    a.latitude === undefined ||
    a.longitude === undefined ||
    b.latitude === undefined ||
    b.longitude === undefined
  ) {
    return undefined;
  }
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}
