import { LibraryKind } from "../../database/schemas/library";
import { albumKey } from "./albumCoverage";
import { getAlbumInfos } from "./queries";
import { Suggestion } from "./rules/types";
import { getSongs } from "./songs";

/**
 * What the IDs stand for on any release: the song or the album. Values that
 * are not IDs of the catalogue, for example a `songKey`, stand for themselves.
 */
async function identify(kind: LibraryKind, values: string[]) {
  const identities = new Map(values.map((value) => [value, [value]]));
  if (kind === "track") {
    for (const { id, song, isrc } of await getSongs({ id: { $in: values } })) {
      identities.get(id)!.push(song, ...(isrc ? [isrc] : []));
    }
  } else if (kind === "album") {
    for (const [id, album] of await getAlbumInfos(values)) {
      identities.get(id)!.push(albumKey(album));
    }
  }
  return identities;
}

/**
 * Returns a function that finds which of the values stand for the same song,
 * album or artist as a suggestion. The values are IDs or keys of suggestions.
 */
export async function createIdentityMatcher(
  kind: LibraryKind,
  values: Iterable<string>,
) {
  const index = new Map<string, string[]>();
  for (const [value, identities] of await identify(kind, [...values])) {
    for (const identity of identities) {
      index.set(identity, [...(index.get(identity) ?? []), value]);
    }
  }
  return ({ key, aliases = [] }: Pick<Suggestion, "key" | "aliases">) => [
    ...new Set([key, ...aliases].flatMap((value) => index.get(value) ?? [])),
  ];
}
