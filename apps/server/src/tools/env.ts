import { z } from "zod";

import { toBoolean, toNumber } from "./zod";

const validators = {
  CLIENT_ENDPOINT: z.string(),
  MAX_IMPORT_CACHE_SIZE: z.preprocess(toNumber, z.number().optional()),
  IMPORT_DIRECTORY: z.string().optional(),
  CORS: z.string().optional(),
  MONGO_ENDPOINT: z.string().optional(),
  SPOTIFY_PUBLIC: z.string(),
  SPOTIFY_SECRET: z.string(),
  API_ENDPOINT: z.string(),
  PORT: z.preprocess(toNumber, z.number().optional()),
  TIMEZONE: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).optional(),
  NODE_ENV: z.enum(["production", "development"]).optional(),
  OFFLINE_DEV_ID: z.string().optional(),
  COOKIE_VALIDITY_MS: z.string().optional(),
  MONGO_NO_ADMIN_RIGHTS: z.preprocess(toBoolean, z.boolean().optional()),
  // Replaced by tests and by the offline development setup.
  SPOTIFY_API_URL: z.string().optional(),
  SPOTIFY_ACCOUNTS_URL: z.string().optional(),
  // Rejects all requests that would change something in Spotify.
  SPOTIFY_READ_ONLY: z.preprocess(toBoolean, z.boolean().optional()),
  // Turns off all scheduled background work, for example for tests.
  DISABLE_JOBS: z.preprocess(toBoolean, z.boolean().optional()),
  // Source of concerts. Without it, there are none.
  JAMBASE_API_KEY: z.string().optional(),
  // Goes into a header of the requests to open databases.
  API_CONTACT: z
    .string()
    .trim()
    .regex(/^[ -~]*$/, "Use a URL or an email address, in one line of ASCII")
    .optional(),
  PROMETHEUS_USERNAME: z.string().optional(),
  PROMETHEUS_PASSWORD: z.string().optional(),
} as const;

const validatedEnv: Record<string, any> = {};

type EnvVariable = keyof typeof validators;

export function getWithDefault<E extends EnvVariable>(
  variable: E,
  defaultValue: NonNullable<z.infer<(typeof validators)[E]>>,
): NonNullable<z.infer<(typeof validators)[E]>> {
  return validatedEnv[variable] ?? defaultValue;
}

export function get<E extends EnvVariable>(
  variable: E,
): z.infer<(typeof validators)[E]> {
  return validatedEnv[variable];
}

Object.entries(validators).forEach(([key, value]) => {
  const v = process.env[key];
  try {
    const output = value.parse(v);
    validatedEnv[key] = output;
  } catch (e) {
    console.error(`[error] ${key} env variable is missing or not valid`);
    if (e instanceof z.ZodError) {
      e.issues.forEach((issue) => {
        console.error(`[error] -> ${issue.message}`);
      });
    }
  }
});

export const logLevel = getWithDefault("LOG_LEVEL", "info");
