import { Router } from "express";
import { z } from "zod";

import {
  getArtistGenres,
  getGenreMap,
  getGenreProfile,
  getGenresProgress,
  getSimilarArtists,
} from "../features/genres";
import { logged, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";
import { toDate } from "../tools/zod";

export const router = Router();

const MAX_SIMILAR = 20;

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

router.get("/artist/:id", logged, async (req, res) => {
  const { id } = validate(req.params, z.object({ id: z.string() }));
  const [genres, similar] = await Promise.all([
    getArtistGenres([id]),
    getSimilarArtists([id]),
  ]);
  res
    .status(200)
    .send({
      genres: genres.get(id) ?? [],
      similar: (similar.get(id) ?? []).slice(0, MAX_SIMILAR),
    });
});

router.get("/profile", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const range = validate(req.query, rangeSchema);
  res.status(200).send(await getGenreProfile(user._id.toString(), range));
});

router.get("/progress", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  res.status(200).send(await getGenresProgress(user._id.toString()));
});

router.get("/map", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const range = validate(req.query, rangeSchema);
  res.status(200).send(await getGenreMap(user._id.toString(), range));
});
