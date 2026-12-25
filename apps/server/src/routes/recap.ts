import { Router } from "express";
import { z } from "zod";

import { getRecap, getRecapPeriods, PERIOD_ID } from "../features/recap";
import { isLoggedOrGuest, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";

export const router = Router();

router.get("/periods", isLoggedOrGuest, async (req, res) => {
  const { user } = req as LoggedRequest;
  res.status(200).send(await getRecapPeriods(user));
});

const periodSchema = z.object({ period: z.string().regex(PERIOD_ID) });
const guestSchema = z.object({ token: z.string().optional() });

router.get("/:period", isLoggedOrGuest, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { period } = validate(req.params, periodSchema);
  const { token } = validate(req.query, guestSchema);
  const recap = await getRecap(user, period);
  // A public link must not tell where the user was.
  const slides = token
    ? recap.slides.filter((slide) => slide.kind !== "travel")
    : recap.slides;
  res.status(200).send({ ...recap, slides });
});
