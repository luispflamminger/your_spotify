import { HttpError } from "../../tools/apis/queueHttpClient";

/** Spotify's answer when the access token lacks a permission. */
export const isPermissionError = (e: unknown) =>
  e instanceof HttpError && e.status === 403 && /scope/i.test(e.body);
