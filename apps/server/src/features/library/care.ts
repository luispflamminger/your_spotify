import { Types } from "mongoose";
import { z } from "zod";

import { LibraryBacklogModel } from "../../database/Models";
import { isLocalId } from "../../spotify/localIds";
import { YourSpotifyError } from "../../tools/errors/error";
import { addActivity } from "../activity";
import { defineFeatureSettings } from "../settings";
import {
  ChangeResult,
  changeLibrary,
  countAutomaticChanges,
  dismissSuggestions,
  LibraryEntry,
  restoreSuggestions,
} from "./changes";
import { createIdentityMatcher } from "./identity";
import { getRule, RULE_IDS, RuleId } from "./rules";
import { Suggestion } from "./rules/types";
import { getLibraryStatus } from "./status";
import { plural } from "./text";
import { createLibraryView, daysAgo, LibraryView } from "./view";

export const RULE_MODES = ["off", "suggest", "auto"] as const;
export type RuleMode = (typeof RULE_MODES)[number];

/**
 * All automatic rules together change at most so many entries in 24 hours.
 * A rule that finds more than this at once does nothing and asks the user:
 * many new suggestions come from an event such as an import of old plays,
 * not from what the user does from day to day.
 */
const MAX_AUTOMATIC_CHANGES = 25;
/** So many suggestions of each rule are in the overview, for their images. */
const SAMPLE_LENGTH = 5;

// The settings of each rule are checked on their own when they are read, so
// that one invalid value does not reset the other rules.
const storedRuleSchema = z.object({
  mode: z.enum(RULE_MODES).default("suggest"),
  settings: z.record(z.string(), z.unknown()).default({}),
});

const careSettings = defineFeatureSettings(
  "library-care",
  z.object({ rules: z.record(z.string(), storedRuleSchema).default({}) }),
);

export interface RuleState {
  id: RuleId;
  mode: RuleMode;
  settings: Record<string, unknown>;
  action: "add" | "remove";
  /** The rule has no automatic mode. */
  manualOnly: boolean;
}

export async function getRuleStates(userId: string): Promise<RuleState[]> {
  const { rules } = await careSettings.get(userId);
  return RULE_IDS.map((id) => {
    const rule = getRule(id);
    const { mode, settings } = storedRuleSchema.parse(rules[id] ?? {});
    const parsed = rule.settings.safeParse(settings);
    return {
      id,
      mode,
      settings: parsed.success ? parsed.data : rule.settings.parse({}),
      action: rule.action,
      manualOnly: rule.manualOnly ?? false,
    };
  });
}

export const getRuleState = async (userId: string, id: RuleId) =>
  (await getRuleStates(userId)).find((state) => state.id === id)!;

interface RuleSuggestions {
  open: Suggestion[];
  /** Suggestions that the user dismissed or undid. */
  hidden: HiddenSuggestion[];
}

interface HiddenSuggestion extends Suggestion {
  /** The dismissals that hide it, and the IDs of removed entries. */
  hiddenBy: { keys: string[]; ids: string[] };
}

async function findSuggestions(
  view: LibraryView,
  id: RuleId,
  settings: Record<string, unknown>,
): Promise<RuleSuggestions> {
  const rule = getRule(id);
  const [suggestions, dismissed, removed] = await Promise.all([
    rule.find(view, settings),
    view.dismissed(id),
    view.removed(),
  ]);
  const result: RuleSuggestions = { open: [], hidden: [] };
  const kind = suggestions[0]?.entry.kind;
  if (!kind) {
    return result;
  }
  const [findDismissals, findRemoved] = await Promise.all([
    createIdentityMatcher(kind, dismissed),
    // Who removed an artist from the library does not want them back, even if
    // that happened in Spotify's own app.
    createIdentityMatcher(kind, rule.action === "add" ? removed[kind] : []),
  ]);
  for (const suggestion of suggestions) {
    if (isLocalId(suggestion.entry.id)) {
      continue;
    }
    const hiddenBy = {
      keys: findDismissals(suggestion),
      ids: findRemoved(suggestion),
    };
    if (hiddenBy.keys.length + hiddenBy.ids.length > 0) {
      result.hidden.push({ ...suggestion, hiddenBy });
    } else {
      result.open.push(suggestion);
    }
  }
  return result;
}

/** All rules with the number of their suggestions. */
export async function getCareOverview(userId: string) {
  const view = createLibraryView(userId);
  const states = await getRuleStates(userId);
  return Promise.all(
    states.map(async (state) => {
      if (state.mode === "off") {
        return { ...state, open: 0, hidden: 0, sample: [] };
      }
      const { open, hidden } = await findSuggestions(
        view,
        state.id,
        state.settings,
      );
      return {
        ...state,
        open: open.length,
        hidden: hidden.length,
        sample: open.slice(0, SAMPLE_LENGTH).map(({ entry }) => entry),
      };
    }),
  );
}

/**
 * The suggestions of one rule. With `settings`, shows what the rule would
 * find with other settings, without a change.
 */
export async function getSuggestions(
  userId: string,
  id: RuleId,
  settings?: Record<string, unknown>,
) {
  const state = await getRuleState(userId, id);
  const { open, hidden } = await findSuggestions(
    createLibraryView(userId),
    id,
    settings
      ? getRule(id).settings.parse({ ...state.settings, ...settings })
      : state.settings,
  );
  return {
    suggestions: open.map(({ aliases: _, ...suggestion }) => suggestion),
    hidden: hidden.length,
  };
}

class ManualRuleError extends YourSpotifyError {
  type = "MALFORMED" as const;
  code = "MANUAL_RULE";
}

class MissingChoiceError extends YourSpotifyError {
  type = "MALFORMED" as const;
  code = "MISSING_CHOICE";
}

/** The automatic mode leaves these suggestions to the user. */
async function storeBacklog(userId: string, id: RuleId, open: Suggestion[]) {
  await LibraryBacklogModel.updateOne(
    { owner: new Types.ObjectId(userId), rule: id },
    { $addToSet: { keys: { $each: open.map(({ key }) => key) } } },
    { upsert: true },
  );
}

export async function updateRule(
  userId: string,
  id: RuleId,
  changes: { mode?: RuleMode; settings?: Record<string, unknown> },
) {
  if (changes.mode === "auto" && getRule(id).manualOnly) {
    throw new ManualRuleError("This rule has no automatic mode");
  }
  const { mode, settings } = await getRuleState(userId, id);
  const { rules } = await careSettings.get(userId);
  await careSettings.update(userId, {
    rules: {
      ...rules,
      [id]: {
        mode: changes.mode ?? mode,
        settings: getRule(id).settings.parse({
          ...settings,
          ...changes.settings,
        }),
      },
    },
  });
  const state = await getRuleState(userId, id);
  // New settings find other suggestions. These are not changes either.
  await LibraryBacklogModel.deleteOne({
    owner: new Types.ObjectId(userId),
    rule: id,
  });
  // Before the first complete sync nobody knows what is new. Then the first
  // run of the rule stores the backlog.
  if (state.mode === "auto" && (await getLibraryStatus(userId)).ready) {
    const { open } = await findSuggestions(
      createLibraryView(userId),
      id,
      state.settings,
    );
    await storeBacklog(userId, id, open);
  }
  return state;
}

const EVENTS = {
  add: { artist: "followed", album: "saved", track: "liked" },
  remove: { artist: "unfollowed", album: "removed", track: "unliked" },
} as const;
const VERBS = {
  add: { artist: "Followed", album: "Saved", track: "Liked" },
  remove: { artist: "Unfollowed", album: "Removed", track: "Unliked" },
} as const;
const NOUNS = { artist: "artist", album: "album", track: "song" } as const;

const toChange = (
  { action }: { action: "add" | "remove" },
  suggestions: Suggestion[],
  keep: Record<string, string>,
) => {
  if (action === "add") {
    return { add: suggestions.map(({ entry }) => entry) };
  }
  return {
    remove: suggestions.flatMap(({ key, entry, versions }): LibraryEntry[] => {
      if (!versions) {
        return [entry];
      }
      // The suggested version can have changed since the user saw it.
      const kept = keep[key];
      if (!versions.some(({ id }) => id === kept)) {
        throw new MissingChoiceError(`Choose the version of ${key} to keep`);
      }
      return versions
        .filter(({ id }) => id !== kept)
        .map(({ id, name, image }) => ({ kind: "track", id, name, image }));
    }),
  };
};

async function applySuggestions(
  userId: string,
  id: RuleId,
  suggestions: Suggestion[],
  { keep = {}, automatic = false }: ApplyOptions & { automatic?: boolean } = {},
): Promise<ChangeResult> {
  const rule = getRule(id);
  const kind = suggestions[0]?.entry.kind;
  if (!kind) {
    return { changed: [], unchanged: [], failed: [] };
  }
  return changeLibrary(userId, toChange(rule, suggestions, keep), {
    event: EVENTS[rule.action][kind],
    title: (changed) =>
      [
        VERBS[rule.action][kind],
        plural(changed.length, NOUNS[kind]),
        ...(automatic ? ["automatically"] : []),
      ].join(" "),
    link: `/library/care/${id}`,
    automatic,
    suggestions: (changed) => {
      const ids = new Set(changed.map((entry) => entry.id));
      return {
        rule: id,
        keys: suggestions
          .filter(
            ({ entry, versions }) =>
              ids.has(entry.id) || versions?.some((v) => ids.has(v.id)),
          )
          .map(({ key }) => key),
      };
    },
  });
}

interface ApplyOptions {
  /**
   * Which track ID to keep, by the key of the suggestion. Each accepted
   * suggestion of the rule for duplicates needs one.
   */
  keep?: Record<string, string>;
}

/** Does what the user accepted. Ignores suggestions that no longer apply. */
export async function acceptSuggestions(
  userId: string,
  id: RuleId,
  keys: string[],
  options: ApplyOptions = {},
) {
  const { settings } = await getRuleState(userId, id);
  const { open } = await findSuggestions(
    createLibraryView(userId),
    id,
    settings,
  );
  const wanted = new Set(keys);
  return applySuggestions(
    userId,
    id,
    open.filter(({ key }) => wanted.has(key)),
    options,
  );
}

export const dismissRuleSuggestions = (
  userId: string,
  id: RuleId,
  keys: string[],
) => dismissSuggestions(userId, id, keys);

/** Shows dismissed suggestions of the rule again: the given or all ones. */
export async function restoreRuleSuggestions(
  userId: string,
  id: RuleId,
  keys?: string[],
) {
  const { settings } = await getRuleState(userId, id);
  const { hidden } = await findSuggestions(
    createLibraryView(userId),
    id,
    settings,
  );
  const wanted = keys && new Set(keys);
  const restored = hidden.filter(({ key }) => !wanted || wanted.has(key));
  await restoreSuggestions(
    userId,
    id,
    restored.flatMap(({ key, hiddenBy }) => [key, ...hiddenBy.keys]),
    restored.flatMap(({ hiddenBy }) => hiddenBy.ids),
  );
}

/**
 * Applies the rules in automatic mode to what changed since they were
 * switched on. Returns the number of changes.
 */
export async function runAutomaticRules(userId: string) {
  const status = await getLibraryStatus(userId);
  if (!status.ready || status.needsReconnect) {
    return 0;
  }
  let left =
    MAX_AUTOMATIC_CHANGES - (await countAutomaticChanges(userId, daysAgo(1)));
  let changes = 0;
  for (const state of await getRuleStates(userId)) {
    if (state.mode !== "auto" || state.manualOnly) {
      continue;
    }
    const { id, settings } = state;
    // A new view: the rule before can have changed the library.
    const view = createLibraryView(userId);
    const { open } = await findSuggestions(view, id, settings);
    const backlog = await LibraryBacklogModel.findOne({
      owner: new Types.ObjectId(userId),
      rule: id,
    }).lean();
    if (!backlog) {
      await storeBacklog(userId, id, open);
      continue;
    }
    const kind = open[0]?.entry.kind;
    if (!kind) {
      continue;
    }
    const findKnown = await createIdentityMatcher(kind, backlog.keys);
    const fresh = open.filter((entry) => findKnown(entry).length === 0);
    const count = fresh.length > MAX_AUTOMATIC_CHANGES ? 0 : Math.max(0, left);
    const rest = fresh.slice(count);
    if (rest.length > 0) {
      await storeBacklog(userId, id, rest);
      await addActivity(userId, {
        kind: "library.review",
        title: `${plural(rest.length, "new suggestion")} ${rest.length === 1 ? "waits" : "wait"} for your review`,
        detail: "These are too many to apply automatically.",
        link: `/library/care/${id}`,
      });
    }
    const result = await applySuggestions(userId, id, fresh.slice(0, count), {
      automatic: true,
    });
    changes += result.changed.length;
    left -= result.changed.length;
  }
  return changes;
}
