import { Router } from "express";
import { z } from "zod";

import {
  dismissAlbums,
  getAlbumsPage,
  restoreAlbums,
  saveAlbums,
} from "../features/library/albums";
import {
  acceptSuggestions,
  dismissRuleSuggestions,
  getCareOverview,
  getSuggestions,
  restoreRuleSuggestions,
  RULE_MODES,
  updateRule,
} from "../features/library/care";
import { refreshLibrary } from "../features/library/jobs";
import { getRule, RULE_IDS } from "../features/library/rules";
import {
  getLibraryOverview,
  getPlaylistsHealth,
} from "../features/library/statistics";
import { getLibraryStatus } from "../features/library/status";
import { logger } from "../tools/logger";
import { logged, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";

export const router = Router();

const userIdOf = (req: unknown) => (req as LoggedRequest).user._id.toString();

router.get("/status", logged, async (req, res) => {
  res.status(200).send(await getLibraryStatus(userIdOf(req)));
});

router.post("/sync", logged, async (req, res) => {
  // The first sync can take minutes. The client reads GET /library/status.
  refreshLibrary(userIdOf(req), { complete: true }).catch(logger.error);
  res.status(202).end();
});

router.get("/overview", logged, async (req, res) => {
  res.status(200).send(await getLibraryOverview(userIdOf(req)));
});

router.get("/playlists", logged, async (req, res) => {
  res.status(200).send(await getPlaylistsHealth(userIdOf(req)));
});

const MAX_SELECTION = 2000;
const idsSchema = z.object({
  ids: z.array(z.string()).min(1).max(MAX_SELECTION),
});

router.get("/albums", logged, async (req, res) => {
  res.status(200).send(await getAlbumsPage(userIdOf(req)));
});

router.post("/albums/save", logged, async (req, res) => {
  const { ids } = validate(req.body, idsSchema);
  res.status(200).send(await saveAlbums(userIdOf(req), ids));
});

router.post("/albums/dismiss", logged, async (req, res) => {
  const { ids } = validate(req.body, idsSchema);
  await dismissAlbums(userIdOf(req), ids);
  res.status(204).end();
});

router.post("/albums/restore", logged, async (req, res) => {
  const { ids } = validate(req.body, idsSchema);
  await restoreAlbums(userIdOf(req), ids);
  res.status(204).end();
});

const ruleSchema = z.object({ rule: z.enum(RULE_IDS) });
const settingsSchema = z.record(z.string(), z.union([z.number(), z.boolean()]));
const keysSchema = z.object({
  keys: z.array(z.string()).min(1).max(MAX_SELECTION),
});

router.get("/care", logged, async (req, res) => {
  res.status(200).send({ rules: await getCareOverview(userIdOf(req)) });
});

router.get("/care/:rule", logged, async (req, res) => {
  const { rule } = validate(req.params, ruleSchema);
  res.status(200).send(await getSuggestions(userIdOf(req), rule));
});

const updateSchema = z.object({
  mode: z.enum(RULE_MODES).optional(),
  settings: settingsSchema.optional(),
});

router.put("/care/:rule", logged, async (req, res) => {
  const { rule } = validate(req.params, ruleSchema);
  const { mode, settings } = validate(req.body, updateSchema);
  const state = await updateRule(userIdOf(req), rule, {
    mode,
    settings: settings && validate(settings, getRule(rule).settings),
  });
  res.status(200).send(state);
});

const previewSchema = z.object({ settings: settingsSchema });

router.post("/care/:rule/preview", logged, async (req, res) => {
  const { rule } = validate(req.params, ruleSchema);
  const { settings } = validate(req.body, previewSchema);
  const preview = await getSuggestions(
    userIdOf(req),
    rule,
    validate(settings, getRule(rule).settings),
  );
  res.status(200).send(preview);
});

const acceptSchema = keysSchema.extend({
  keep: z.record(z.string(), z.string()).optional(),
});

router.post("/care/:rule/accept", logged, async (req, res) => {
  const { rule } = validate(req.params, ruleSchema);
  const { keys, keep } = validate(req.body, acceptSchema);
  res
    .status(200)
    .send(await acceptSuggestions(userIdOf(req), rule, keys, { keep }));
});

router.post("/care/:rule/dismiss", logged, async (req, res) => {
  const { rule } = validate(req.params, ruleSchema);
  const { keys } = validate(req.body, keysSchema);
  await dismissRuleSuggestions(userIdOf(req), rule, keys);
  res.status(204).end();
});

const restoreSchema = keysSchema.partial();

router.post("/care/:rule/restore", logged, async (req, res) => {
  const { rule } = validate(req.params, ruleSchema);
  const { keys } = validate(req.body ?? {}, restoreSchema);
  await restoreRuleSuggestions(userIdOf(req), rule, keys);
  res.status(204).end();
});
