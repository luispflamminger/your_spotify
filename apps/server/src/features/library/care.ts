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
  dismissSuggestions,
  LibraryEntry,
  restoreSuggestions,
} from "./changes";
import { getRule, RULE_IDS, RuleId } from "./rules";
import { Suggestion } from "./rules/types";
import { getLibraryStatus } from "./status";
import { plural } from "./text";
import { createLibraryView, LibraryView } from "./view";

export const RULE_MODES = ["off", "suggest", "auto"] as const;
export type RuleMode = (typeof RULE_MODES)[number];

/**
 * An automatic rule that finds more than this at once does nothing and asks
 * the user. Many new suggestions come from an event such as an import of old
 * plays, not from what the user does from day to day.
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
  hidden: Suggestion[];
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
  for (const suggestion of suggestions) {
    const { key, entry } = suggestion;
    if (isLocalId(entry.id)) {
      continue;
    }
    // Who removed an artist from the library does not want them back, even if
    // that happened in Spotify's own app.
    const isHidden =
      dismissed.has(key) ||
      (rule.action === "add" && removed[entry.kind].has(entry.id));
    result[isHidden ? "hidden" : "open"].push(suggestion);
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
  return { suggestions: open, hidden: hidden.length };
}

class ManualRuleError extends YourSpotifyError {
  type = "MALFORMED" as const;
  code = "MANUAL_RULE";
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
      const kept = versions.some(({ id }) => id === keep[key])
        ? keep[key]
        : entry.id;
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
  /** For duplicates: which track ID to keep, by the key of the suggestion. */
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
    restored.map(({ key }) => key),
    getRule(id).action === "add" ? restored.map(({ entry }) => entry.id) : [],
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
    const known = new Set(backlog.keys);
    const fresh = open.filter(({ key }) => !known.has(key));
    if (fresh.length > MAX_AUTOMATIC_CHANGES) {
      await storeBacklog(userId, id, fresh);
      await addActivity(userId, {
        kind: "library.review",
        title: `${fresh.length} new suggestions wait for your review`,
        detail: "These are too many to apply automatically.",
        link: `/library/care/${id}`,
      });
      continue;
    }
    if (fresh.length > 0) {
      const result = await applySuggestions(userId, id, fresh, {
        automatic: true,
      });
      changes += result.changed.length;
    }
  }
  return changes;
}
