import Axios from "axios";

import { api } from "../../../apis/api";
import { myAsyncThunk } from "../../tools";
import { alertMessage } from "../message/reducer";
import { selectImportStates } from "./selector";
import { ImporterState, ImporterStateType } from "./types";

export const getImports = myAsyncThunk<
  ImporterState[] | null,
  boolean | undefined
>("@import/get", async (force, tapi) => {
  if (!force && selectImportStates(tapi.getState())) {
    return null;
  }
  const { data: imports } = await api.getImports();
  return imports;
});

function importErrorMessage(e: any) {
  const code = e?.response?.data?.code;
  if (code === "ALREADY_IMPORTING") {
    return "An import is already running on this account";
  }
  if (code === "SPOTIFY_CONNECTION_LOST") {
    return "The connection to Spotify has ended. Connect again, then start the import";
  }
  if (code === "IMPORT_INIT_FAILED") {
    return "The server could not read the files. Check that they are the right ones";
  }
  const status = e?.response?.status;
  if (status === 413) {
    return "The files are too large for the server";
  }
  if (status) {
    return `The import could not start (HTTP ${status})`;
  }
  return "The server could not be reached, check your connection";
}

export const startImport = myAsyncThunk<
  void,
  {
    type: ImporterStateType;
    files: File[];
    onUploadProgress?: (fraction: number) => void;
    signal?: AbortSignal;
  }
>("@import/start", async ({ type, files, onUploadProgress, signal }, tapi) => {
  try {
    await api.doImport(type, files, onUploadProgress, signal);
    // Wait for the new state, so that the page shows the running import
    // before the upload button can be used again.
    await tapi.dispatch(getImports(true)).catch(console.error);
    tapi.dispatch(
      alertMessage({ level: "success", message: "The import has started" }),
    );
  } catch (e) {
    if (Axios.isCancel(e)) {
      return;
    }
    tapi.dispatch(
      alertMessage({ level: "error", message: importErrorMessage(e) }),
    );
    console.error(e);
  }
});

export const retryImport = myAsyncThunk<void, string>(
  "@import/retry",
  async (id, tapi) => {
    try {
      await api.retryImport(id);
      tapi.dispatch(getImports(true)).catch(console.error);
      tapi.dispatch(
        alertMessage({ level: "success", message: "The import has started" }),
      );
    } catch (e) {
      tapi.dispatch(
        alertMessage({ level: "error", message: importErrorMessage(e) }),
      );
      console.error(e);
    }
  },
);

export const cleanupImport = myAsyncThunk<void, string>(
  "@import/cleanup",
  async (id, tapi) => {
    try {
      await api.cleanupImport(id);
      tapi.dispatch(
        alertMessage({
          level: "success",
          message: "Removed the files of the import",
        }),
      );
      tapi.dispatch(getImports(true)).catch(console.error);
    } catch {
      tapi.dispatch(
        alertMessage({
          level: "error",
          message: "Could not remove the files of the import",
        }),
      );
    }
  },
);
