import { LibraryEntry, RuleId } from "../../../services/apis/library";

interface RuleTexts {
  title: string;
  description: string;
  /** What accepting a suggestion does. */
  verb: string;
  done: string;
  noun: string;
  /** What the automatic mode does. Rules without it have none. */
  automatic?: string;
  /** Nothing to suggest. */
  empty: string;
}

export const RULES: Record<RuleId, RuleTexts> = {
  "follow-album-artists": {
    title: "Follow the artists of saved albums",
    description: "You saved an album, but do not follow who made it.",
    verb: "Follow",
    done: "Followed",
    noun: "artist",
    automatic: "When you save an album, the app follows its artists.",
    empty: "You follow every artist that you saved an album of.",
  },
  "follow-liked-artists": {
    title: "Follow the artists you like most",
    description: "You like several of their songs, but do not follow them.",
    verb: "Follow",
    done: "Followed",
    noun: "artist",
    automatic: "When you like enough songs of an artist, the app follows them.",
    empty: "You follow every artist that you like enough songs of.",
  },
  "save-liked-albums": {
    title: "Save the albums you mostly like",
    description: "You like most of the songs, but did not save the album.",
    verb: "Save",
    done: "Saved",
    noun: "album",
    automatic: "When you like enough songs of an album, the app saves it.",
    empty: "Every album that you mostly like is saved.",
  },
  "like-played-songs": {
    title: "Like the songs you keep playing",
    description: "You play them again and again, but never liked them.",
    verb: "Like",
    done: "Liked",
    noun: "song",
    automatic: "When you have played a song often enough, the app likes it.",
    empty: "You like every song that you play a lot.",
  },
  "remove-duplicates": {
    title: "Keep one version of each song",
    description:
      "The same recording is liked twice, for example as a single and on the album.",
    verb: "Unlike",
    done: "Unliked",
    noun: "song",
    empty: "No song is liked twice.",
  },
  "unfollow-forgotten": {
    title: "Unfollow artists you left behind",
    description: "You follow them, but have not played them for a long time.",
    verb: "Unfollow",
    done: "Unfollowed",
    noun: "artist",
    empty: "You still play every artist that you follow.",
  },
};

export const isRuleId = (id: string | undefined): id is RuleId =>
  id !== undefined && id in RULES;

const PAGES = { track: "song", album: "album", artist: "artist" };

export const pageOf = ({ kind, id }: Pick<LibraryEntry, "kind" | "id">) =>
  `/${PAGES[kind]}/${id}`;
