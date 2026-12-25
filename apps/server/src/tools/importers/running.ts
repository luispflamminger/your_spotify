import type { ImporterStateType } from "./types";

/** The users whose import runs now. Each user can have only one. */
export const runningImports = new Map<string, ImporterStateType>();

/**
 * An import of the extended streaming history stores all its tracks before
 * the first play. Until its end, the plays do not tell which tracks are used
 * and how much.
 */
export const isTrackUseIncomplete = () =>
  [...runningImports.values()].includes("full-privacy");
