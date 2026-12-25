import { z } from "zod";

import { OpenDataClient } from "./openDataClient";

// Free for private use, with place names from GeoNames.
const client = new OpenDataClient("https://geocoding-api.open-meteo.com/v1", {
  intervalMs: 300,
  maxAttempts: 1,
});

const answerSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        timezone: z.string(),
        country_code: z.string().length(2).optional(),
        country: z.string().optional(),
        admin1: z.string().optional(),
      }),
    )
    .default([]),
});

/** Finds cities by name, the largest ones first. */
export async function searchCities(name: string) {
  const { results } = answerSchema.parse(
    (await client.get("/search", {
      params: { name, count: "6", language: "en", format: "json" },
    })) ?? {},
  );
  return results.map((result) => ({
    city: result.name,
    country: result.country_code,
    /** Tells apart cities with the same name. */
    region: [result.admin1, result.country].filter(Boolean).join(", "),
    latitude: result.latitude,
    longitude: result.longitude,
    timeZone: result.timezone,
  }));
}
