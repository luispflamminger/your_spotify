import { createSelector } from "@reduxjs/toolkit";

import { RootState } from "../..";

const selectPlaylistState = (state: RootState) => state.playlist;

export const selectPlaylistContext = createSelector(
  selectPlaylistState,
  (state) => state.context,
);
