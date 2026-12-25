import { Router } from "express";
import { z } from "zod";

import { SORTING_MODES } from "../database/schemas/smartPlaylists";
import { allGenres, genreLabel } from "../features/genres/vocabulary";
import {
  acceptSuggestions,
  dismissSuggestions,
  getInbox,
  getSortingExamples,
  getSortingOverview,
  refreshInbox,
  reopenSuggestions,
  setSortingMode,
  startSortingUpdate,
} from "../features/playlists/autosort";
import { smartPlaylistSchema } from "../features/playlists/definitions";
import {
  createFromProposal,
  getProposals,
} from "../features/playlists/proposals";
import { searchSeeds } from "../features/playlists/seeds";
import { playlistsSettings } from "../features/playlists/settings";
import {
  createSmartPlaylist,
  forgetSmartPlaylist,
  getSmartPlaylist,
  getSmartPlaylists,
  previewSmartPlaylist,
  refreshSmartPlaylist,
  suggestGenrePlaylists,
  updateSmartPlaylist,
} from "../features/playlists/smartPlaylists";
import { logged, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";
import { toBoolean, toNumber } from "../tools/zod";

export const router = Router();

const userIdOf = (req: unknown) => (req as LoggedRequest).user._id.toString();

const MAX_SELECTION = 1000;
const trackIds = z.array(z.string().max(64)).min(1).max(MAX_SELECTION);
const excluded = z.array(z.string().max(64)).max(MAX_SELECTION).default([]);

// ---- Smart playlists ----

router.get("/", logged, async (req, res) => {
  res.status(200).send(await getSmartPlaylists(userIdOf(req)));
});

const previewSchema = z.object({
  playlist: smartPlaylistSchema,
  excluded,
  discover: z.boolean().default(false),
});

router.post("/preview", logged, async (req, res) => {
  const { playlist, ...options } = validate(req.body, previewSchema);
  res
    .status(200)
    .send(await previewSmartPlaylist(userIdOf(req), playlist, options));
});

const createSchema = previewSchema.extend({ autoUpdate: z.boolean() });

router.post("/", logged, async (req, res) => {
  const { playlist, ...options } = validate(req.body, createSchema);
  res
    .status(201)
    .send(await createSmartPlaylist(userIdOf(req), playlist, options));
});

router.get("/seeds", logged, async (req, res) => {
  const { query } = validate(
    req.query,
    z.object({ query: z.string().max(100).default("") }),
  );
  res.status(200).send(await searchSeeds(userIdOf(req), query));
});

router.get("/genres", logged, async (req, res) => {
  res
    .status(200)
    .send({
      suggestions: await suggestGenrePlaylists(userIdOf(req)),
      all: allGenres().map(({ name, family }) => ({
        genre: name,
        label: genreLabel(name),
        family,
      })),
    });
});

// ---- Autosort ----

const inboxSchema = z.object({
  matched: z.preprocess(toBoolean, z.boolean().default(true)),
  offset: z.preprocess(toNumber, z.number().int().min(0).default(0)),
  limit: z.preprocess(toNumber, z.number().int().min(1).max(200).default(50)),
});

router.get("/inbox", logged, async (req, res) => {
  const query = validate(req.query, inboxSchema);
  res.status(200).send(await getInbox(userIdOf(req), query));
});

const acceptSchema = z.object({
  items: z
    .array(
      z.object({
        trackId: z.string().max(64),
        playlistIds: z.array(z.string().max(64)).min(1).max(10),
      }),
    )
    .min(1)
    .max(MAX_SELECTION),
});

router.post("/inbox/accept", logged, async (req, res) => {
  const { items } = validate(req.body, acceptSchema);
  res
    .status(200)
    .send({ results: await acceptSuggestions(userIdOf(req), items) });
});

const selectionSchema = z.object({ trackIds });

router.post("/inbox/dismiss", logged, async (req, res) => {
  const selection = validate(req.body, selectionSchema);
  await dismissSuggestions(userIdOf(req), selection.trackIds);
  res.status(204).end();
});

router.post("/inbox/reopen", logged, async (req, res) => {
  const selection = validate(req.body, selectionSchema);
  await reopenSuggestions(userIdOf(req), selection.trackIds);
  res.status(204).end();
});

router.get("/proposals", logged, async (req, res) => {
  res.status(200).send({ proposals: await getProposals(userIdOf(req)) });
});

const proposalSchema = z.object({
  name: z.string().trim().min(1).max(100),
  trackIds,
});

router.post("/proposals", logged, async (req, res) => {
  const proposal = validate(req.body, proposalSchema);
  res.status(201).send(await createFromProposal(userIdOf(req), proposal));
});

router.get("/sorting", logged, async (req, res) => {
  res.status(200).send(await getSortingOverview(userIdOf(req)));
});

router.post("/sorting/update", logged, (req, res) => {
  // Takes some seconds. The client reads `updating` of GET /sorting.
  startSortingUpdate(userIdOf(req));
  res.status(202).end();
});

const settingsSchema = playlistsSettings.schema.partial();

router.put("/sorting/settings", logged, async (req, res) => {
  const changes = validate(req.body, settingsSchema);
  const settings = await playlistsSettings.update(userIdOf(req), changes);
  await refreshInbox(userIdOf(req));
  res.status(200).send(settings);
});

const playlistSchema = z.object({ id: z.string().max(64) });

router.get("/sorting/:id/examples", logged, async (req, res) => {
  const { id } = validate(req.params, playlistSchema);
  res.status(200).send(await getSortingExamples(userIdOf(req), id));
});

const modeSchema = z.object({ mode: z.enum(SORTING_MODES) });

router.put("/sorting/:id", logged, async (req, res) => {
  const { id } = validate(req.params, playlistSchema);
  const { mode } = validate(req.body, modeSchema);
  await setSortingMode(userIdOf(req), id, mode);
  res.status(204).end();
});

// ---- One smart playlist. Last, because ":id" matches everything. ----

const idSchema = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) });

router.get("/:id", logged, async (req, res) => {
  const { id } = validate(req.params, idSchema);
  res.status(200).send(await getSmartPlaylist(userIdOf(req), id));
});

router.put("/:id", logged, async (req, res) => {
  const { id } = validate(req.params, idSchema);
  const changes = validate(req.body, z.object({ autoUpdate: z.boolean() }));
  await updateSmartPlaylist(userIdOf(req), id, changes);
  res.status(204).end();
});

router.post("/:id/refresh", logged, async (req, res) => {
  const { id } = validate(req.params, idSchema);
  res.status(200).send(await refreshSmartPlaylist(userIdOf(req), id));
});

router.delete("/:id", logged, async (req, res) => {
  const { id } = validate(req.params, idSchema);
  await forgetSmartPlaylist(userIdOf(req), id);
  res.status(204).end();
});
