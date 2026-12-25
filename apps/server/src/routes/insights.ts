import { Router } from "express";
import { z } from "zod";

import { INSIGHT_REPORTS } from "../database/schemas/insights";
import {
  getDay,
  getGenreStory,
  getOnThisDay,
  getReport,
} from "../features/insights";
import { logged, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";
import { toDate } from "../tools/zod";

export const router = Router();

const dateSchema = z.iso.date();

router.get("/day/:date", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { date } = validate(req.params, z.object({ date: dateSchema }));
  res.status(200).send(await getDay(user, date));
});

router.get("/on-this-day", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { date } = validate(
    req.query,
    z.object({ date: dateSchema.optional() }),
  );
  res.status(200).send(await getOnThisDay(user, date));
});

const rangeSchema = z.object({
  start: z.preprocess(
    toDate,
    z.date().default(() => new Date(0)),
  ),
  end: z.preprocess(
    toDate,
    z.date().default(() => new Date()),
  ),
});

router.get("/genre/:genre", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { genre } = validate(req.params, z.object({ genre: z.string() }));
  const range = validate(req.query, rangeSchema);
  res.status(200).send(await getGenreStory(user, genre, range));
});

// After the other routes: it takes all remaining names.
router.get("/:name", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { name } = validate(
    req.params,
    z.object({ name: z.enum(INSIGHT_REPORTS) }),
  );
  res.status(200).send(await getReport(user, name));
});
