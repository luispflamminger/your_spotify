import { createAction, createReducer } from "@reduxjs/toolkit";

import { addToPlaylist } from "./thunk";
import { PlaylistContext } from "./types";

interface PlaylistReducer {
  /** The songs that the open playlist dialog is about. */
  context: PlaylistContext | null;
}

const initialState: PlaylistReducer = { context: null };

export const clearPlaylistContext = createAction("@playlist/clear");
export const setPlaylistContext =
  createAction<PlaylistContext>("@playlist/set");

export default createReducer(initialState, (builder) => {
  builder.addCase(addToPlaylist.fulfilled, (state) => {
    state.context = null;
  });

  builder.addCase(clearPlaylistContext, (state) => {
    state.context = null;
  });

  builder.addCase(setPlaylistContext, (state, { payload }) => {
    state.context = payload;
  });
});
