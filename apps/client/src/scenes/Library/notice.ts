import { ChangeResult } from "../../services/apis/library";
import { formatPlural } from "../../ui";

/** What the last action did, with a way back. */
export interface Notice {
  text: string;
  failed?: boolean;
  action?: { label: string; run: () => Promise<void> };
}

const ERRORS = {
  permission: "Spotify did not allow it. Reconnect Spotify and try again.",
  connection: "The connection to Spotify has ended. Connect again first.",
  "rate-limit": "Spotify is busy right now. Try again in a few minutes.",
  "read-only": "This server is set to never change Spotify.",
  unavailable: "Spotify did not answer as expected. Try again later.",
};

export const requestFailed: Notice = {
  text: "The server did not answer as expected. Try again.",
  failed: true,
};

/** Says exactly what a change did, for example "Followed 3 of 5 artists". */
export function describeChange(
  { changed, unchanged, failed, error }: ChangeResult,
  verb: string,
  noun: string,
): Notice {
  if (error) {
    const total = changed.length + unchanged.length + failed.length;
    const done =
      changed.length === 0
        ? "Nothing changed."
        : `${verb} ${changed.length} of ${formatPlural(total, noun)}.`;
    return { text: `${done} ${ERRORS[error]}`, failed: true };
  }
  if (changed.length === 0) {
    return { text: "Nothing to change: Spotify was up to date already." };
  }
  return {
    text:
      changed.length === 1
        ? `${verb} ${changed[0]!.name}`
        : `${verb} ${formatPlural(changed.length, noun)}`,
  };
}
