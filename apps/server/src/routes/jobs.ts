import { Router } from "express";
import { z } from "zod";

import { getJobs, runJob } from "../jobs/scheduler";
import { logger } from "../tools/logger";
import { admin, logged, validate } from "../tools/middleware";

export const router = Router();

router.get("/", logged, async (_, res) => {
  res.status(200).send(await getJobs());
});

const runSchema = z.object({ name: z.string() });

router.post("/:name/run", logged, admin, async (req, res) => {
  const { name } = validate(req.params, runSchema);
  const jobs = await getJobs();
  if (!jobs.some((job) => job.name === name)) {
    res.status(404).end();
    return;
  }
  // Jobs can take minutes. The client reads the result from GET /jobs.
  runJob(name).catch(logger.error);
  res.status(202).end();
});
