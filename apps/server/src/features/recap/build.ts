import { SkipModel } from "../../database/Models";
import { User } from "../../database/schemas/user";
import { compact } from "../../tools/utils";
import { GenreProfile, getGenreProfile } from "../genres";
import { playsIn, RecapContext } from "./context";
import { buildCover } from "./cover";
import { History, Play } from "./history";
import { createPeriod, PeriodKind } from "./period";
import { Metric, topKey, total } from "./ranking";
import * as slides from "./slides";
import { Recap, RecapPeriod, RecapPeriods, RecapSlide, SlideOf } from "./types";

/** With fewer plays there is no recap. */
export const MIN_PLAYS: Record<PeriodKind, number> = {
  month: 20,
  year: 30,
  all: 30,
};

const MIN_GENRE_COVERAGE = 0.5;
const GENRES = 5;
// A genre below this share is an accident and does not count.
const MIN_GENRE_SHARE = 0.005;

function genres(
  c: RecapContext,
  profile: GenreProfile,
): SlideOf<"genres"> | undefined {
  const relevant = profile.genres.filter(
    ({ share }) => share >= MIN_GENRE_SHARE,
  );
  if (profile.coverage < MIN_GENRE_COVERAGE || relevant.length < 3) {
    return undefined;
  }
  return {
    kind: "genres",
    genres: relevant
      .slice(0, GENRES)
      .map((entry) => ({
        genre: entry.genre,
        label: entry.label,
        family: entry.family,
        ms: entry.durationMs,
        share: entry.share,
        artists: compact(
          entry.artistIds
            .slice(0, 3)
            .map((id) => c.history.artists.get(id)?.name),
        ),
      })),
    count: relevant.length,
    coverage: profile.coverage,
  };
}

async function countSkips(user: User, { period }: RecapContext) {
  const skips = await SkipModel.aggregate<{ _id: string; count: number }>([
    {
      $match: {
        owner: user._id,
        played_at: { $gte: period.start, $lt: period.end },
        primaryArtistId: { $nin: user.settings.blacklistedArtists },
      },
    },
    { $group: { _id: "$primaryArtistId", count: { $sum: 1 } } },
  ]);
  return new Map(skips.map(({ _id, count }) => [_id, count]));
}

const MAX_EXTRAS = 3;

/** The most remarkable of the slides that not every story needs. */
function chooseExtras(c: RecapContext, skipsByArtist: Map<string, number>) {
  const standingDate = slides.standingDate(c);
  const streak = slides.streak(c);
  const lateNight = slides.lateNight(c);
  const travel = slides.travel(c);
  const skips = slides.skips(c, skipsByArtist);
  const days = c.period.to - c.period.from;
  const strength: [RecapSlide | undefined, number][] = [
    [travel, 1],
    [
      standingDate,
      ((standingDate?.dates.length ?? 0) / (standingDate?.totalWeeks ?? 1)) * 2,
    ],
    [streak, ((streak?.days ?? 0) / days) * 2],
    [lateNight, ((lateNight?.nights ?? 0) / days) * 4],
    [skips, 0.4],
  ];
  const chosen = new Set(
    strength
      .filter(([slide]) => slide)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_EXTRAS)
      .map(([slide]) => slide),
  );
  const keep = <T extends RecapSlide>(slide: T | undefined) =>
    chosen.has(slide) ? slide : undefined;
  return {
    standingDate: keep(standingDate),
    streak: keep(streak),
    lateNight: keep(lateNight),
    travel: keep(travel),
    skips: keep(skips),
  };
}

/**
 * The slides in the order of the story: a memory, large figures, habits and
 * discoveries, the question for the best song, the rankings, the way through
 * the year, and who the user is. Dense and quiet slides take turns.
 */
async function buildSlides(user: User, c: RecapContext) {
  const [profile, skipsByArtist] = await Promise.all([
    getGenreProfile(user._id.toString(), c.period),
    countSkips(user, c),
  ]);
  const genreSlide = genres(c, profile);
  // The release of a recording says nothing about the age of a symphony.
  const isClassical = profile.genres[0]?.family === "classical";
  const songs = slides.rankSongs(c);
  const artists = slides.rankArtists(c);
  const extras = chooseExtras(c, skipsByArtist);
  const lightning = slides.lightning(c);
  const role = slides.role(c);
  const years = slides.years(c);

  return compact<RecapSlide | undefined>([
    slides.opening(c),
    slides.minutes(c),
    slides.calendar(c),
    slides.bigDay(c),
    slides.clock(c),
    extras.streak,
    genreSlide,
    slides.discovery(c),
    lightning,
    slides.quiz(c, songs),
    slides.topSong(c, songs),
    slides.topSongs(c, songs),
    extras.skips,
    slides.albums(c),
    extras.travel,
    slides.race(c),
    slides.topArtists(c, artists),
    slides.fanCard(c, artists),
    slides.sky(c),
    slides.comeback(c),
    slides.obsession(c, lightning),
    slides.chapters(c),
    extras.lateNight,
    isClassical ? undefined : slides.listeningAge(c),
    extras.standingDate,
    years ?? slides.versus(c),
    role,
    {
      kind: "summary",
      ...total(c.plays),
      artists: artists.slice(0, 5).map(({ key }) => c.artist(key)),
      songs: songs.slice(0, 5).map(({ key }) => c.song(key)),
      genre: genreSlide?.genres[0]!.label,
      role: role?.role,
    },
  ]);
}

/** The whole story, or undefined if there are too few plays for one. */
export async function buildRecap(
  user: User,
  history: History,
  id: string,
): Promise<Recap | undefined> {
  const first = history.plays[0];
  if (!first) {
    return undefined;
  }
  const { metricUsed } = user.settings;
  const period = createPeriod(id, history.zone, first.at);
  const context = new RecapContext(history, period, metricUsed);
  if (context.plays.length < MIN_PLAYS[period.kind]) {
    return undefined;
  }
  return {
    period: id,
    kind: period.kind,
    start: period.start.toISOString(),
    end: period.end.toISOString(),
    running: period.running,
    timezone: history.zone.name,
    metric: metricUsed,
    cover: buildCover(history, context.plays, period.buckets, metricUsed),
    slides: await buildSlides(user, context),
  };
}

/** All years and months with enough plays for a recap. */
export function buildPeriods(history: History, metric: Metric): RecapPeriods {
  const first = history.plays[0];
  if (!first) {
    return { years: [], months: [] };
  }
  const summarize = (id: string, plays: Play[]) => {
    const period = createPeriod(id, history.zone, first.at);
    const inside = playsIn(plays, period);
    if (inside.length < MIN_PLAYS[period.kind]) {
      return undefined;
    }
    const topId = topKey(inside, (play) => play.artist, metric)!;
    const topArtist = history.artists.get(topId)!;
    const summary = {
      period: id,
      running: period.running,
      ...total(inside),
      topArtist,
      topArtistPlays: inside.filter(({ artist }) => artist === topId).length,
    };
    return { period, inside, summary };
  };
  const withCover = (id: string, plays: Play[]): RecapPeriod | undefined => {
    const result = summarize(id, plays);
    return (
      result && {
        ...result.summary,
        cover: buildCover(
          history,
          result.inside,
          result.period.buckets,
          metric,
        ),
      }
    );
  };

  const all = createPeriod("all", history.zone, first.at);
  const years = all.buckets
    .map(({ key, from, to }) => ({
      key,
      plays: playsIn(history.plays, { from, to }),
    }))
    .reverse();
  return {
    // "All years" says nothing new when there is only one.
    all: years.length > 1 ? withCover("all", history.plays) : undefined,
    years: compact(years.map(({ key, plays }) => withCover(key, plays))),
    months: compact(
      years.flatMap(({ key, plays }) =>
        Array.from({ length: 12 }, (_, index) => {
          const month = String(12 - index).padStart(2, "0");
          return summarize(`${key}-${month}`, plays)?.summary;
        }),
      ),
    ),
  };
}
