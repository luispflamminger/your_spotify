import { z } from "zod";

import { RadarReleaseModel, UserModel } from "../../database/Models";
import { RadarRelease } from "../../database/schemas/radar";
import { HttpError, ReadOnlyError } from "../../tools/apis/queueHttpClient";
import { SpotifyAPI } from "../../tools/apis/spotifyApi";
import { YourSpotifyError } from "../../tools/errors/error";
import { logger } from "../../tools/logger";
import { SpotifyConnectionError } from "../../tools/oauth/connection";
import { addActivity, registerUndoHandler } from "../activity";
import { ChangeError, changeLibrary, getPlaylistsWithItems } from "../library";

const NO_WAIT = { waitForQuota: false } as const;

export class ReleaseActionError extends YourSpotifyError {
  type = "CONFLICT" as const;

  constructor(
    public code:
      | "NOT_AT_SPOTIFY"
      | "MISSING_PERMISSION"
      | "READ_ONLY"
      | "BUSY"
      | "NO_PLAYLIST"
      | "NOTHING_TO_ADD",
    message: string,
  ) {
    super(message);
  }
}

async function getSpotifyRelease(id: string) {
  const release = await RadarReleaseModel.findById(id).lean<RadarRelease>();
  if (!release?.spotify) {
    throw new ReleaseActionError(
      "NOT_AT_SPOTIFY",
      "This release was not found at Spotify yet",
    );
  }
  return { ...release, spotify: release.spotify };
}

/** Which actions the sign-in of the user allows. */
export async function getPermissions(userId: string) {
  const user = await UserModel.findById(userId, { scopes: 1 }).lean();
  const scopes = new Set(user?.scopes ?? []);
  return {
    canSave: scopes.has("user-library-modify"),
    canAddToPlaylist:
      scopes.has("playlist-modify-private") &&
      scopes.has("playlist-modify-public"),
  };
}

async function requirePermission(
  userId: string,
  permission: "canSave" | "canAddToPlaylist",
) {
  if (!(await getPermissions(userId))[permission]) {
    throw new ReleaseActionError(
      "MISSING_PERMISSION",
      "Sign in to Spotify again to allow this",
    );
  }
}

/** Turns failed requests into errors that the page can explain. */
async function atSpotify<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (e) {
    logger.warn("Radar: a change at Spotify failed", e);
    if (e instanceof SpotifyConnectionError) {
      throw e;
    }
    if (e instanceof ReadOnlyError) {
      throw new ReleaseActionError("READ_ONLY", "This server is read-only");
    }
    if (e instanceof HttpError && e.status === 403) {
      throw new ReleaseActionError(
        "MISSING_PERMISSION",
        "Spotify did not allow this",
      );
    }
    if (e instanceof HttpError && e.status !== 429 && e.status < 500) {
      throw e;
    }
    throw new ReleaseActionError("BUSY", "Spotify does not answer now");
  }
}

const describe = ({ title, artists }: RadarRelease) =>
  `${title} by ${artists.map(({ name }) => name).join(", ")}`;

const LIBRARY_ERRORS = {
  permission: ["MISSING_PERMISSION", "Spotify did not allow this"],
  "read-only": ["READ_ONLY", "This server is read-only"],
  "rate-limit": ["BUSY", "Spotify does not answer now"],
  unavailable: ["BUSY", "Spotify does not answer now"],
} as const satisfies Record<
  Exclude<ChangeError, "connection">,
  readonly [ReleaseActionError["code"], string]
>;

/** Saves the release in the user's Spotify library. */
export async function saveRelease(userId: string, id: string) {
  const release = await getSpotifyRelease(id);
  await requirePermission(userId, "canSave");
  const { changed, error } = await changeLibrary(
    userId,
    {
      add: [
        {
          kind: "album",
          id: release.spotify.albumId,
          name: describe(release),
          image: release.cover,
        },
      ],
    },
    {
      event: "saved-release",
      title: () => "Saved a new release",
      link: "/radar/releases",
    },
  );
  if (error === "connection") {
    throw new SpotifyConnectionError();
  }
  if (error) {
    const [code, message] = LIBRARY_ERRORS[error];
    throw new ReleaseActionError(code, message);
  }
  return { saved: changed.length > 0 };
}

/** Adds all songs of the release to one of the user's playlists. */
export async function addReleaseToPlaylist(
  userId: string,
  id: string,
  playlistId: string,
) {
  const release = await getSpotifyRelease(id);
  await requirePermission(userId, "canAddToPlaylist");
  const playlist = (await getPlaylistsWithItems(userId)).find(
    (entry) => entry.id === playlistId && entry.editable,
  );
  if (!playlist) {
    throw new ReleaseActionError(
      "NO_PLAYLIST",
      "This playlist cannot be changed",
    );
  }
  const { albumId, totalTracks } = release.spotify;
  const api = new SpotifyAPI(userId);
  const trackIds = await atSpotify(() =>
    api.searchAlbumTracks(
      {
        id: albumId,
        name: release.title,
        artist: release.artists[0]!.name,
        totalTracks,
      },
      NO_WAIT,
    ),
  );
  // From Spotify, because the copy in the database can be some hours old.
  const present = new Set(
    (await atSpotify(() => api.playlistItems(playlistId, NO_WAIT))).flatMap(
      ({ item }) => item?.id ?? [],
    ),
  );
  const added = trackIds.filter((trackId) => !present.has(trackId));
  if (added.length === 0) {
    throw new ReleaseActionError(
      "NOTHING_TO_ADD",
      trackIds.length > 0
        ? "All songs are in this playlist already"
        : "Spotify did not give the songs of this release",
    );
  }
  await atSpotify(() => api.addToPlaylist(playlistId, added, NO_WAIT));
  await addActivity(userId, {
    kind: "radar.playlist",
    title: `Added ${added.length === 1 ? "a song" : `${added.length} songs`} to ${playlist.name}`,
    detail: describe(release),
    image: release.cover,
    link: "/radar/releases",
    undo: { action: "playlist", playlistId, trackIds: added },
  });
  return { added: added.length };
}

/** The playlists that `addReleaseToPlaylist` accepts, by position. */
export const getEditablePlaylists = async (userId: string) =>
  (await getPlaylistsWithItems(userId))
    .filter(({ editable }) => editable)
    .map(({ id, name, image, total }) => ({ id, name, image, total }));

// Saved releases are undone by the library feature.
const undoSchema = z.object({
  action: z.literal("playlist"),
  playlistId: z.string(),
  trackIds: z.array(z.string()),
});

registerUndoHandler("radar", async (userId, data) => {
  const { playlistId, trackIds } = undoSchema.parse(data);
  const api = new SpotifyAPI(userId);
  await atSpotify(() => api.removeFromPlaylist(playlistId, trackIds, NO_WAIT));
});
