/** What other features may use of the library. */
export { changeLibrary } from "./changes";
export type { ChangeError } from "./changes";
export { onNewLikedTracks } from "./events";
export {
  getFollowedArtists,
  getLikedTracks,
  getLikedTracksWithoutPlaylist,
  getPlaylistsWithItems,
  getSavedAlbums,
} from "./queries";
export type {
  AlbumInfo,
  ArtistName,
  FollowedArtist,
  LikedTrack,
  PlaylistWithItems,
  SavedAlbum,
  TrackInfo,
} from "./queries";
