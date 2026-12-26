import { Router } from "express";
import { z } from "zod";

import {
  getActivities,
  markActivitiesRead,
  undoActivity,
} from "../features/activity";
import { logged, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";
import { toDate, toNumber } from "../tools/zod";

export const router = Router();

const listSchema = z.object({
  limit: z.preprocess(toNumber, z.number().int().min(1).max(100).default(30)),
  before: z.preprocess(toDate, z.date().optional()),
  kind: z.string().optional(),
});

router.get("/", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const query = validate(req.query, listSchema);
  res.status(200).send(await getActivities(user._id.toString(), query));
});

router.post("/read", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  await markActivitiesRead(user._id.toString());
  res.status(204).end();
});

const undoSchema = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) });

router.post("/:id/undo", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { id } = validate(req.params, undoSchema);
  await undoActivity(user._id.toString(), id);
  res.status(204).end();
});
