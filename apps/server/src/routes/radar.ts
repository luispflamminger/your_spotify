import { Router } from "express";
import { z } from "zod";

import { ARTIST_CHOICES, EVENT_MARKS } from "../database/schemas/radar";
import {
  addReleaseToPlaylist,
  chooseArtist,
  getArtistConcerts,
  getArtistReleases,
  getArtistsPage,
  getCalendarFeed,
  getCalendarUrl,
  getConcertsPage,
  getEditablePlaylists,
  getEvent,
  getNextConcerts,
  getPermissions,
  getReleasesPage,
  getReleasesProgress,
  isChoosingArtists,
  markEvent,
  markReleases,
  parseWebhookUrl,
  radarSettings,
  refreshConcerts,
  renewCalendarToken,
  saveRelease,
  testWebhook,
  toCalendar,
} from "../features/radar";
import { searchCities } from "../tools/apis/geocodingApi";
import { logger } from "../tools/logger";
import { logged, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";
import { toNumber } from "../tools/zod";

export const router = Router();

const userIdOf = (req: unknown) => (req as LoggedRequest).user._id.toString();

const objectId = z.string().regex(/^[0-9a-f]{24}$/);
const eventParams = z.object({ id: objectId });
const artistParams = z.object({ id: z.string().min(1).max(200) });

router.get("/concerts", logged, async (req, res) => {
  const userId = userIdOf(req);
  const [page, choosingArtists] = await Promise.all([
    getConcertsPage(userId),
    isChoosingArtists(userId),
  ]);
  res.status(200).send({ ...page, choosingArtists });
});

const markSchema = z.object({ mark: z.enum(EVENT_MARKS).nullable() });

router.put("/events/:id", logged, async (req, res) => {
  const { id } = validate(req.params, eventParams);
  const { mark } = validate(req.body, markSchema);
  await markEvent(userIdOf(req), id, mark);
  res.status(204).end();
});

const CALENDAR_TYPE = "text/calendar; charset=utf-8";

router.get("/events/:id/calendar", logged, async (req, res) => {
  const { id } = validate(req.params, eventParams);
  const event = await getEvent(id);
  res
    .status(200)
    .type(CALENDAR_TYPE)
    .attachment(`concert-${event.day}.ics`)
    .send(toCalendar([{ event, mark: "going" }]));
});

// Calendar programs cannot sign in, so the address itself is the secret.
router.get("/calendar/:token.ics", async (req, res) => {
  const calendar = await getCalendarFeed(String(req.params.token));
  if (calendar === undefined) {
    res.status(404).end();
    return;
  }
  res
    .status(200)
    .type(CALENDAR_TYPE)
    .setHeader("Cache-Control", "private, no-cache")
    .send(calendar);
});

const releasesQuery = z.object({
  days: z.preprocess(toNumber, z.number().int().min(7).max(180).optional()),
});

router.get("/releases", logged, async (req, res) => {
  const { days } = validate(req.query, releasesQuery);
  const userId = userIdOf(req);
  const [page, permissions, progress, choosingArtists] = await Promise.all([
    getReleasesPage(userId, { days }),
    getPermissions(userId),
    getReleasesProgress(userId),
    isChoosingArtists(userId),
  ]);
  res.status(200).send({ ...page, ...permissions, progress, choosingArtists });
});

const seenSchema = z.object({
  ids: z.array(objectId).min(1).max(1000),
  seen: z.boolean(),
});

router.post("/releases/seen", logged, async (req, res) => {
  const { ids, seen } = validate(req.body, seenSchema);
  await markReleases(userIdOf(req), ids, seen);
  res.status(204).end();
});

router.post("/releases/:id/save", logged, async (req, res) => {
  const { id } = validate(req.params, eventParams);
  res.status(200).send(await saveRelease(userIdOf(req), id));
});

const playlistSchema = z.object({ playlistId: z.string().min(1).max(100) });

router.post("/releases/:id/playlist", logged, async (req, res) => {
  const { id } = validate(req.params, eventParams);
  const { playlistId } = validate(req.body, playlistSchema);
  res
    .status(200)
    .send(await addReleaseToPlaylist(userIdOf(req), id, playlistId));
});

router.get("/playlists", logged, async (req, res) => {
  res.status(200).send(await getEditablePlaylists(userIdOf(req)));
});

const TEASER_CONCERTS = 3;
const TEASER_RELEASES = 4;

router.get("/teaser", logged, async (req, res) => {
  const userId = userIdOf(req);
  const [concerts, { releases }] = await Promise.all([
    getNextConcerts(userId, TEASER_CONCERTS),
    getReleasesPage(userId, { days: 30 }),
  ]);
  res
    .status(200)
    .send({
      concerts,
      releases: releases
        .filter(({ announced, isFeature }) => !announced && !isFeature)
        .slice(0, TEASER_RELEASES),
    });
});

router.get("/artists", logged, async (req, res) => {
  const userId = userIdOf(req);
  const [page, choosingArtists] = await Promise.all([
    getArtistsPage(userId),
    isChoosingArtists(userId),
  ]);
  res.status(200).send({ ...page, choosingArtists });
});

const choiceSchema = z.object({ choice: z.enum(ARTIST_CHOICES).nullable() });

router.put("/artists/:id", logged, async (req, res) => {
  const { id } = validate(req.params, artistParams);
  const { choice } = validate(req.body, choiceSchema);
  await chooseArtist(userIdOf(req), id, choice);
  res.status(204).end();
});

router.get("/artist/:id", logged, async (req, res) => {
  const { id } = validate(req.params, artistParams);
  const userId = userIdOf(req);
  const [concerts, releases] = await Promise.all([
    getArtistConcerts(userId, id),
    getArtistReleases(userId, id),
  ]);
  res.status(200).send({ concerts, releases });
});

const describeSettings = async (userId: string) => ({
  settings: await radarSettings.get(userId),
  calendarUrl: await getCalendarUrl(userId),
});

router.get("/settings", logged, async (req, res) => {
  res.status(200).send(await describeSettings(userIdOf(req)));
});

const settingsSchema = z.object(
  // Without the defaults: a field that is not sent must not change.
  Object.fromEntries(
    Object.entries(radarSettings.schema.shape).map(([name, field]) => [
      name,
      field.unwrap().optional(),
    ]),
  ) as {
    [K in keyof typeof radarSettings.schema.shape]: z.ZodOptional<
      ReturnType<(typeof radarSettings.schema.shape)[K]["unwrap"]>
    >;
  },
);

router.put("/settings", logged, async (req, res) => {
  const changes = validate(req.body, settingsSchema);
  if (changes.webhookUrl) {
    parseWebhookUrl(changes.webhookUrl);
  }
  const userId = userIdOf(req);
  await radarSettings.update(userId, changes);
  if (changes.place) {
    // Some sources need a request for the new place.
    refreshConcerts().catch(logger.error);
  }
  res.status(200).send(await describeSettings(userId));
});

router.post("/calendar/renew", logged, async (req, res) => {
  const userId = userIdOf(req);
  await renewCalendarToken(userId);
  res.status(200).send(await describeSettings(userId));
});

const webhookSchema = z.object({ url: z.string().trim().min(1).max(500) });

router.post("/webhook/test", logged, async (req, res) => {
  const { url } = validate(req.body, webhookSchema);
  await testWebhook(userIdOf(req), url);
  res.status(204).end();
});

const citySchema = z.object({ q: z.string().trim().min(2).max(100) });

router.get("/cities", logged, async (req, res) => {
  const { q } = validate(req.query, citySchema);
  res.status(200).send(await searchCities(q));
});
