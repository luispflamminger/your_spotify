import { InfosModel, RecapModel } from "../../database/Models";
import { User } from "../../database/schemas/user";
import { getWithDefault } from "../../tools/env";
import { YourSpotifyError } from "../../tools/errors/error";
import { logger } from "../../tools/logger";
import { buildPeriods, buildRecap } from "./build";
import { loadHistory } from "./history";
import { createPeriod } from "./period";
import { DAY_MS, Zone } from "./time";
import { Recap, RecapPeriods } from "./types";

export { PERIOD_ID } from "./period";
export type { Recap, RecapPeriods, RecapSlide } from "./types";

/** Raise this number when the content of a stored recap changes. */
const RECAP_VERSION = 1;
const OVERVIEW = "periods";
// Names and pictures of old plays arrive later, without a new play. So a
// recap is made again after a day, after the stored one was sent.
const REFRESH_AFTER_MS = DAY_MS;

class NoRecapError extends YourSpotifyError {
  type = "NOT_FOUND" as const;
  code = "NO_RECAP";
}

/**
 * Changes when a recap must be made again. Plays before the period count too:
 * they decide what is new in it.
 */
async function readVersion(user: User, end: Date) {
  const plays = await InfosModel.countDocuments({
    owner: user._id,
    played_at: { $lt: end },
  });
  const { timezone, metricUsed, blacklistedArtists } = user.settings;
  return [
    RECAP_VERSION,
    plays,
    timezone ?? "",
    metricUsed,
    [...blacklistedArtists].sort().join(","),
  ].join("|");
}

async function cached<T>(
  user: User,
  period: string,
  end: Date,
  build: () => Promise<T>,
): Promise<T> {
  const version = await readVersion(user, end);
  const refresh = async () => {
    const result = await build();
    await RecapModel.updateOne(
      { owner: user._id, period },
      { $set: { version, json: JSON.stringify(result), builtAt: new Date() } },
      { upsert: true },
    );
    return result;
  };
  const stored = await RecapModel.findOne({
    owner: user._id,
    period,
    version,
  }).lean();
  if (!stored) {
    return refresh();
  }
  if (Date.now() - stored.builtAt.getTime() > REFRESH_AFTER_MS) {
    refresh().catch(logger.error);
  }
  return JSON.parse(stored.json);
}

const readHistory = async (user: User) =>
  loadHistory(user, await readVersion(user, new Date()));

const zoneOf = (user: User) =>
  new Zone(
    user.settings.timezone ?? getWithDefault("TIMEZONE", "Europe/Paris"),
  );

/**
 * The recap of "2024", "2024-07" or "all".
 *
 * @throws a NOT_FOUND error if the period has too few plays
 */
export function getRecap(user: User, id: string): Promise<Recap> {
  const { end } = createPeriod(id, zoneOf(user), 0);
  return cached(user, id, end, async () => {
    const history = await readHistory(user);
    const recap = await buildRecap(user, history, id);
    if (!recap) {
      throw new NoRecapError("There are too few plays in this period");
    }
    return recap;
  });
}

export function getRecapPeriods(user: User): Promise<RecapPeriods> {
  return cached(user, OVERVIEW, new Date(), async () =>
    buildPeriods(await readHistory(user), user.settings.metricUsed),
  );
}
