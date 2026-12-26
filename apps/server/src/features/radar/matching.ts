import {
  EventArtist,
  RadarArtist,
  RadarIdentity,
  RadarProfile,
} from "../../database/schemas/radar";
import type { ArtistGenre } from "../genres";
import {
  describeInterest,
  isWatched,
  STRONG_SCORE,
  WATCH_SCORE,
} from "./artists";

export interface Reason {
  /**
   * "watched": the user's artist plays. "known": the user played the artist,
   * but not often. "namesake": somebody with the name
   * of a watched artist plays, and it is not clear that it is the artist.
   */
  kind: "watched" | "known" | "similar" | "genre" | "namesake";
  /** Name in the line-up. */
  artist: string;
  /** Artist of the user, not for "similar". */
  artistId?: string;
  text: string;
}

export interface Match {
  /** The user's own artists. Without one, the event is only a suggestion. */
  reasons: Reason[];
  /** For sorting suggestions. */
  score: number;
}

/** What is needed to decide which events are for a user. */
export interface Interests {
  artists: RadarArtist[];
  identities: Map<string, RadarIdentity>;
  profile: Pick<RadarProfile, "similar" | "genres"> | null;
  /** Genres of all artists of the user, by artist ID. */
  genres: Map<string, ArtistGenre[]>;
}

/** Names with up to so many letters often belong to several artists. */
const SHORT_NAME = 4;
/** Such names are never clear, whatever Deezer says. */
const VERY_SHORT_NAME = 2;
/** Enough interest for a suggestion: about 10 minutes in the last year. */
const KNOWN_SCORE = 5;
const MIN_GENRE_WEIGHT = 0.3;
const MIN_GENRE_CONFIDENCE = 0.3;

const andList = new Intl.ListFormat("en", { type: "conjunction" });

/** "DJ_Dave" or "Kwam.E": nobody else writes a name like this. */
const DISTINCT_SPELLING = /[^\p{L}\s]|\p{Ll}\p{Lu}/u;

type Evidence = "sure" | "likely" | "unsure" | "none";

/** Decides whether an act in a line-up is the artist that the user knows. */
export function compareArtists(
  act: EventArtist,
  artist: Pick<RadarArtist, "name" | "key" | "score" | "choice">,
  identity: Pick<RadarIdentity, "jamBaseId" | "namesakes"> | undefined,
): Evidence {
  if (identity?.jamBaseId) {
    return act.jamBaseId === identity.jamBaseId ? "sure" : "none";
  }
  if (act.key !== artist.key) {
    return "none";
  }
  const { length } = artist.key;
  const isAmbiguous =
    identity?.namesakes === undefined
      ? length <= SHORT_NAME
      : identity.namesakes > 0 || length <= VERY_SHORT_NAME;
  const isSpelledAlike =
    act.name === artist.name && DISTINCT_SPELLING.test(act.name);
  // The more somebody means to the user, the less it is a coincidence.
  const isFavourite =
    artist.choice === "pinned" || artist.score >= STRONG_SCORE;
  return !isAmbiguous || isFavourite || isSpelledAlike ? "likely" : "unsure";
}

/** Prepares the interests of one user and returns the function that matches. */
export function createMatcher({
  artists,
  identities,
  profile,
  genres,
}: Interests) {
  const byKey = new Map<string, RadarArtist[]>();
  const byJamBaseId = new Map<string, RadarArtist>();
  for (const artist of artists) {
    byKey.set(artist.key, [...(byKey.get(artist.key) ?? []), artist]);
    const jamBaseId = identities.get(artist.artistId)?.jamBaseId;
    if (jamBaseId) {
      byJamBaseId.set(jamBaseId, artist);
    }
  }
  const similarByKey = new Map(
    profile?.similar.map((entry) => [entry.key, entry]),
  );
  const strongGenres = new Map(
    profile?.genres.map((entry) => [entry.genre, entry]),
  );

  const findArtist = (act: EventArtist) => {
    const candidates = [
      byJamBaseId.get(act.jamBaseId),
      ...(byKey.get(act.key) ?? []),
    ].filter((artist) => artist !== undefined);
    let best: { artist: RadarArtist; evidence: Evidence } | undefined;
    const order: Evidence[] = ["none", "unsure", "likely", "sure"];
    for (const artist of candidates) {
      const evidence = compareArtists(
        act,
        artist,
        identities.get(artist.artistId),
      );
      if (
        evidence !== "none" &&
        (!best || order.indexOf(evidence) > order.indexOf(best.evidence))
      ) {
        best = { artist, evidence };
      }
    }
    return best;
  };

  return (event: { artists: EventArtist[] }): Match | undefined => {
    const own: Reason[] = [];
    const others: (Reason & { score: number })[] = [];
    let score = 0;
    let isMuted = false;
    for (const act of event.artists) {
      const found = findArtist(act);
      if (found?.artist.choice === "muted") {
        isMuted = true;
        continue;
      }
      if (found && isWatched(found.artist)) {
        const { artist, evidence } = found;
        const text = describeInterest(artist);
        if (evidence === "unsure") {
          others.push({
            kind: "namesake",
            artist: act.name,
            artistId: artist.artistId,
            text: `Same name as an artist you play (${text}), but it could be another act`,
            score: 1,
          });
        } else {
          own.push({
            kind: "watched",
            artist: artist.name,
            artistId: artist.artistId,
            text,
          });
          score += artist.score;
        }
        continue;
      }
      const isVague = act.key.length <= SHORT_NAME;
      const isSame = found && found.evidence !== "unsure";
      if (isSame && found.artist.score >= KNOWN_SCORE) {
        others.push({
          kind: "known",
          artist: found.artist.name,
          artistId: found.artist.artistId,
          text: describeInterest(found.artist),
          score: 1 + found.artist.score / WATCH_SCORE,
        });
        continue;
      }
      const similar = similarByKey.get(act.key);
      if (similar && !isVague) {
        others.push({
          kind: "similar",
          artist: similar.name,
          text: `Similar to ${andList.format(similar.similarTo.slice(0, 3))}`,
          score: 1 + similar.score,
        });
        continue;
      }
      // Only artists that the user played have an entry here, so a genre
      // never comes from a stranger with the same name.
      if (found && (isSame || !isVague)) {
        const genre = genres
          .get(found.artist.artistId)
          ?.find(
            (entry) =>
              entry.weight >= MIN_GENRE_WEIGHT &&
              entry.confidence >= MIN_GENRE_CONFIDENCE &&
              strongGenres.has(entry.genre),
          );
        if (genre) {
          others.push({
            kind: "genre",
            artist: found.artist.name,
            artistId: found.artist.artistId,
            text: `${genre.label}, one of your main genres. You have played this artist before`,
            score: strongGenres.get(genre.genre)!.share,
          });
        }
      }
    }
    if (own.length > 0) {
      return { reasons: own, score };
    }
    // Who mutes an artist does not want its concerts back as suggestions.
    if (isMuted || others.length === 0) {
      return undefined;
    }
    others.sort((a, b) => b.score - a.score);
    return {
      reasons: others.map(({ score: _, ...reason }) => reason),
      score: others[0]!.score,
    };
  };
}
