import { removeDuplicates } from "./duplicates";
import { followAlbumArtists, followLikedArtists } from "./followArtists";
import { unfollowForgottenArtists } from "./forgottenFollows";
import { likePlayedSongs } from "./likeSongs";
import { saveLikedAlbums } from "./saveAlbums";
import { RuleDefinition } from "./types";

/** The rules of "Library care", in the order in which the page shows them. */
export const RULES = {
  "follow-album-artists": followAlbumArtists,
  "follow-liked-artists": followLikedArtists,
  "save-liked-albums": saveLikedAlbums,
  "like-played-songs": likePlayedSongs,
  "remove-duplicates": removeDuplicates,
  "unfollow-forgotten": unfollowForgottenArtists,
} as const;

export type RuleId = keyof typeof RULES;
export const RULE_IDS = Object.keys(RULES) as [RuleId, ...RuleId[]];

export const getRule = (id: RuleId) => RULES[id] as unknown as RuleDefinition;
