import { rm } from "fs/promises";
import { resolve } from "path";

import { RequestHandler, Router } from "express";
import multer from "multer";
import { z } from "zod";

import {
  getImporterState,
  getUserImporterState,
} from "../database/queries/importer";
import { getMetadataStatus } from "../features/metadata/status";
import { spotifyHttpClientFactory } from "../tools/apis/queuedHttpClient.providers";
import { getWithDefault } from "../tools/env";
import {
  canUserImport,
  cleanupImport,
  runImporter,
} from "../tools/importers/importer";
import { ImporterStateType } from "../tools/importers/types";
import { logger } from "../tools/logger";
import {
  connected,
  logged,
  notAlreadyImporting,
  validate,
} from "../tools/middleware";
import { requireConnection } from "../tools/oauth/connection";
import { LoggedRequest } from "../tools/types";

export const router = Router();

// Uploaded files stay in this directory until their import succeeds or is
// removed, so that a failed or interrupted import can continue later. Use a
// directory that persists across restarts.
const upload = multer({
  // Absolute, because the file paths are stored in the import state.
  dest: resolve(getWithDefault("IMPORT_DIRECTORY", "/tmp/imports/")),
  limits: {
    files: 50,
    fileSize: 1024 * 1024 * 20, // 20 mo
  },
});

// Deletes the files of an upload that did not start an import. No import
// state refers to them, so nothing else deletes them.
const discardUpload = (files: Express.Multer.File[]) =>
  Promise.all(files.map((f) => rm(f.path, { force: true }))).catch(
    logger.error,
  );

// Answers multer errors, for example a file over the size limit, with a
// status and a code instead of the default HTTP 500. Multer deletes the
// files it already wrote.
const uploadImportFiles: RequestHandler = (req, res, next) => {
  upload.array("imports", 50)(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const tooLarge =
        err.code === "LIMIT_FILE_SIZE" || err.code === "LIMIT_FILE_COUNT";
      res.status(tooLarge ? 413 : 400).send({ code: err.code });
      return;
    }
    next(err);
  });
};

router.post(
  "/import/privacy",
  logged,
  // It searches each song at Spotify. The other import needs only its files.
  connected,
  notAlreadyImporting,
  uploadImportFiles,
  async (req, res) => {
    const { files, user } = req as LoggedRequest;

    if (!files) {
      res.status(400).end();
      return;
    }

    if (!canUserImport(user._id.toString())) {
      await discardUpload(files as Express.Multer.File[]);
      res.status(400).send({ code: "ALREADY_IMPORTING" });
      return;
    }

    runImporter(
      null,
      "privacy",
      user._id.toString(),
      (files as Express.Multer.File[]).map((f) => f.path),
      (success) => {
        if (success) {
          res.status(200).send({ code: "IMPORT_STARTED" });
          return;
        }
        void discardUpload(files as Express.Multer.File[]);
        res.status(400).send({ code: "IMPORT_INIT_FAILED" });
        return;
      },
    ).catch(logger.error);
  },
);

router.post(
  "/import/full-privacy",
  logged,
  notAlreadyImporting,
  uploadImportFiles,
  async (req, res) => {
    const { files, user } = req as LoggedRequest;

    if (!files) {
      res.status(400).end();
      return;
    }

    if (!canUserImport(user._id.toString())) {
      await discardUpload(files as Express.Multer.File[]);
      res.status(400).send({ code: "ALREADY_IMPORTING" });
      return;
    }

    runImporter(
      null,
      "full-privacy",
      user._id.toString(),
      (files as Express.Multer.File[]).map((f) => f.path),
      (success) => {
        if (success) {
          res.status(200).send({ code: "IMPORT_STARTED" });
          return;
        }
        void discardUpload(files as Express.Multer.File[]);
        res.status(400).send({ code: "IMPORT_INIT_FAILED" });
        return;
      },
    ).catch(logger.error);
  },
);

const retrySchema = z.object({ existingStateId: z.string() });

router.post("/import/retry", logged, notAlreadyImporting, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { existingStateId } = validate(req.body, retrySchema);

  const importState =
    await getImporterState<ImporterStateType>(existingStateId);
  if (!importState || importState.user.toString() !== user._id.toString()) {
    res.status(404).end();
    return;
  }

  if (importState.status !== "failure") {
    res.status(400).end();
    return;
  }

  if (importState.type === "privacy") {
    await requireConnection(user._id);
  }

  runImporter(
    importState._id.toString(),
    importState.type,
    user._id.toString(),
    importState.metadata,
    (success) => {
      if (success) {
        res.status(200).send({ code: "IMPORT_STARTED" });
        return;
      }
      res.status(400).send({ code: "IMPORT_INIT_FAILED" });
      return;
    },
  ).catch(logger.error);
});

const cleanupImportSchema = z.object({ id: z.string() });

router.delete("/import/clean/:id", logged, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { id } = validate(req.params, cleanupImportSchema);

  const importState = await getImporterState(id);
  if (!importState) {
    res.status(404).end();
    return;
  }
  if (importState.user.toString() !== user._id.toString()) {
    res.status(404).end();
    return;
  }
  await cleanupImport(importState._id.toString());
  res.status(204).end();
});

// The Spotify quota is shared by all users of the server, so this is not
// specific to the user or the import.
router.get("/import/rate-limit", logged, async (_, res) => {
  const rateLimitedUntil = spotifyHttpClientFactory.getRateLimitedUntil();
  res.status(200).send({ rateLimitedUntil: rateLimitedUntil ?? null });
});

// The tracks belong to all users, but the shares of plays are the user's own.
router.get("/import/metadata-status", logged, async (req, res) => {
  const { user } = req as LoggedRequest;

  res.status(200).send(await getMetadataStatus(user));
});

router.get("/imports", logged, async (req, res) => {
  const { user } = req as LoggedRequest;

  const state = await getUserImporterState(user._id.toString());
  res.status(200).send(state);
});
