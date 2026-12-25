import { api } from "../../../apis/api";
import { myAsyncThunk } from "../../tools";
import { alertMessage } from "../message/reducer";
import { PlaylistContext } from "./types";

interface AddToPlaylistPayload {
  /** An existing playlist. Without it, a new one with the name is created. */
  id?: string;
  name: string;
  context: PlaylistContext;
}

export const addToPlaylist = myAsyncThunk<void, AddToPlaylistPayload>(
  "@playlist/add",
  async ({ id, name, context }, tapi) => {
    try {
      await api.addToPlaylist(id, id ? undefined : name, context);
      tapi.dispatch(
        alertMessage({
          level: "success",
          message: id ? `Added to “${name}”` : `Created “${name}” in Spotify`,
        }),
      );
    } catch (e) {
      console.error(e);
      tapi.dispatch(
        alertMessage({
          level: "error",
          message: id
            ? `Could not add the songs to “${name}”`
            : "Could not create the playlist",
        }),
      );
      throw e;
    }
  },
);
