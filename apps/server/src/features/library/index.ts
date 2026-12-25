/** What other features may use of the library. */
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
