import { ancestorsOf, genreLabel } from "../genres/vocabulary";
import { plural } from "../library/text";
import { MusicContext, Song } from "./context";
import { RulesDefinition, Season, SEASONS } from "./definitions";
import { createLocalTime } from "./listening";
import { MixSong, orderSongs, uniqueSongs } from "./mix";
import { stableRandom } from "./random";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Share of a genre in the artist's music from which a song belongs to it. */
const MIN_GENRE_SHARE = 0.3;
/** One play at a time of the year is chance. */
const MIN_PLAYS_THEN = 2;
const MAX_ORDERED = 200;

const monthYear = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

function seasonOf(date: Date): { season: Season; year: number } {
  const month = date.getUTCMonth();
  return {
    season: SEASONS[Math.floor(((month + 10) % 12) / 3)]!,
    // The winter of 2018 starts in December 2017.
    year: date.getUTCFullYear() + (month === 11 ? 1 : 0),
  };
}

/** Counts the plays of each song at the wished times. */
function countPlaysThen(
  context: Pick<MusicContext, "plays" | "timezone">,
  { seasons, years, hours, weekdays }: NonNullable<RulesDefinition["listened"]>,
) {
  const { times, songs, songIds } = context.plays;
  const toLocal = createLocalTime(context.timezone);
  const counts = new Map<string, number>();
  for (const [index, time] of times.entries()) {
    const local = toLocal(time);
    const { season, year } = seasonOf(local);
    const hour = local.getUTCHours();
    const day = local.getUTCDay();
    const matches =
      (seasons.length === 0 || seasons.includes(season)) &&
      (years.length === 0 ||
        years.includes(seasons.length > 0 ? year : local.getUTCFullYear())) &&
      (!hours ||
        (hours.from <= hours.to
          ? hour >= hours.from && hour <= hours.to
          : hour >= hours.from || hour <= hours.to)) &&
      (!weekdays || (weekdays === "weekend") === (day === 0 || day === 6));
    if (matches) {
      const id = songIds[songs[index]!]!;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** How much of the song's artists belongs to one of the genres. */
export function genreShare(
  context: Pick<MusicContext, "artists">,
  song: Song,
  genres: Set<string>,
) {
  const own = context.artists.get(song.artistIds[0]!)?.genres ?? [];
  return own
    .filter(({ genre }) =>
      [genre, ...ancestorsOf(genre)].some((name) => genres.has(name)),
    )
    .reduce((sum, { weight }) => sum + weight, 0);
}

interface Match {
  song: Song;
  playsThen?: number;
  share: number;
}

function findMatches(
  context: MusicContext,
  rules: RulesDefinition,
  now: number,
): Match[] {
  const genres = new Set(rules.genres);
  const then = rules.listened && countPlaysThen(context, rules.listened);
  const likedFrom = rules.likedFrom && new Date(rules.likedFrom);
  const likedTo =
    rules.likedTo && new Date(new Date(rules.likedTo).getTime() + DAY_MS);
  const isBetween = (
    value: number | undefined,
    min: number | undefined,
    max: number | undefined,
  ) =>
    (min === undefined && max === undefined) ||
    (value !== undefined &&
      value >= (min ?? -Infinity) &&
      value <= (max ?? Infinity));

  return uniqueSongs(context.songs.values()).flatMap((song): Match[] => {
    const sinceLastPlay = song.lastPlayedAt
      ? (now - song.lastPlayedAt.getTime()) / DAY_MS
      : Infinity;
    const isWanted =
      (rules.source === "all" || song.likedAt !== undefined) &&
      isBetween(song.year, rules.releasedFrom, rules.releasedTo) &&
      isBetween(song.plays, rules.minPlays, rules.maxPlays) &&
      sinceLastPlay >= (rules.notPlayedForDays ?? 0) &&
      sinceLastPlay <= (rules.playedInDays ?? Infinity) &&
      (!likedFrom ||
        (song.likedAt !== undefined && song.likedAt >= likedFrom)) &&
      (!likedTo || (song.likedAt !== undefined && song.likedAt < likedTo));
    if (!isWanted) {
      return [];
    }
    const playsThen = then && (then.get(song.id) ?? 0);
    if (playsThen !== undefined && playsThen < MIN_PLAYS_THEN) {
      return [];
    }
    const share = genres.size === 0 ? 1 : genreShare(context, song, genres);
    return share >= MIN_GENRE_SHARE ? [{ song, playsThen, share }] : [];
  });
}

/** Higher is better. */
function rank(match: Match, sort: RulesDefinition["sort"], now: number) {
  const { song, playsThen, share } = match;
  switch (sort) {
    case "most-played":
      return playsThen ?? song.plays;
    case "newest-likes":
      return song.likedAt?.getTime() ?? 0;
    case "longest-unheard":
      return song.lastPlayedAt ? now - song.lastPlayedAt.getTime() : 0;
    case "shuffle":
      return stableRandom(`${Math.floor(now / DAY_MS)}:${song.id}`);
    default:
      return (
        share *
        (Math.log1p(playsThen ?? song.plays) +
          // Songs that belong to this time more than to others come first.
          (playsThen ? (2 * playsThen) / Math.max(1, song.plays) : 0) +
          (song.likedAt ? 1 : 0))
      );
  }
}

function describeTime({
  seasons,
  years,
  hours,
}: NonNullable<RulesDefinition["listened"]>) {
  if (hours) {
    return hours.from > hours.to || hours.from >= 21 || hours.to <= 6
      ? "at night"
      : `between ${hours.from}:00 and ${hours.to}:59`;
  }
  const season = seasons.length === 1 ? seasons[0]! : undefined;
  const year = years.length === 1 ? ` ${years[0]}` : "";
  return season || year
    ? `in ${season ?? ""}${year}`.replace("  ", " ")
    : "then";
}

function explain(
  context: MusicContext,
  rules: RulesDefinition,
  { song, playsThen }: Match,
) {
  if (playsThen && rules.listened) {
    return `${plural(playsThen, "play")} ${describeTime(rules.listened)}`;
  }
  if (rules.notPlayedForDays) {
    return song.lastPlayedAt
      ? `${plural(song.plays, "play")}, last in ${monthYear.format(song.lastPlayedAt)}`
      : "Never played";
  }
  if (rules.genres.length > 0) {
    const wanted = new Set(rules.genres);
    const genre = context.artists
      .get(song.artistIds[0]!)
      ?.genres.find((entry) =>
        [entry.genre, ...ancestorsOf(entry.genre)].some((n) => wanted.has(n)),
      );
    if (genre) {
      return genreLabel(genre.genre);
    }
  }
  if (rules.likedFrom || rules.likedTo || rules.sort === "newest-likes") {
    return song.likedAt
      ? `Liked in ${monthYear.format(song.likedAt)}`
      : "Not liked";
  }
  return song.plays > 0 ? plural(song.plays, "play") : "Never played";
}

/** The songs that match the rules, and how many there are without the limit. */
export function buildFromRules(
  context: MusicContext,
  rules: RulesDefinition,
  now = Date.now(),
): { songs: MixSong[]; total: number } {
  const matches = findMatches(context, rules, now)
    .map((match) => ({ ...match, rank: rank(match, rules.sort, now) }))
    .sort((a, b) => b.rank - a.rank || (a.song.id < b.song.id ? -1 : 1));
  const counts = new Map<string, number>();
  const chosen: Match[] = [];
  for (const match of matches) {
    const artist = match.song.artistIds[0]!;
    const count = counts.get(artist) ?? 0;
    if (
      chosen.length < rules.limit &&
      count < (rules.maxPerArtist ?? Infinity)
    ) {
      counts.set(artist, count + 1);
      chosen.push(match);
    }
  }
  // An exact order such as "most played" is a wish. "best" is only a choice.
  const ordered =
    rules.sort === "best" && chosen.length <= MAX_ORDERED
      ? orderSongs(chosen)
      : chosen;
  return {
    total: matches.length,
    songs: ordered.map((match) => ({
      id: match.song.id,
      reason: explain(context, rules, match),
      isNew: false,
    })),
  };
}
