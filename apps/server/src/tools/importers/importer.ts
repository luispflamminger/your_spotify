import { Types } from "mongoose";

import { getUserFromField } from "../../database";
import {
  createImporterState,
  getImporterState,
  getImporterStatesWithStatus,
  setImporterStateStatus,
} from "../../database/queries/importer";
import { User } from "../../database/schemas/user";
import { METADATA_JOB } from "../../features/metadata";
import { runJob } from "../../jobs/scheduler";
import { logger } from "../logger";
import { Metrics } from "../metrics";
import { clearCache } from "./cache";
import { FullPrivacyImporter } from "./full_privacy";
import { PrivacyImporter } from "./privacy";
import {
  HistoryImporter,
  ImporterStateFromType,
  ImporterStateType,
} from "./types";

const importers: {
  [typ in ImporterStateType]: (user: User) => HistoryImporter<typ>;
} = {
  privacy: (user: User) => new PrivacyImporter(user),
  "full-privacy": (user: User) => new FullPrivacyImporter(user),
} as const;

const userImporters: { [userId: string]: HistoryImporter<any> } = {};

export function canUserImport(userId: string) {
  return !(userId in userImporters);
}
export async function cleanupImport(existingStateId: string) {
  const importState = await getImporterState(existingStateId);
  if (!importState) {
    return;
  }
  const { type, status } = importState;
  if (status !== "failure") {
    return;
  }
  await setImporterStateStatus(existingStateId, "failure-removed");
  const instanceClass = importers[type];
  if (!instanceClass) {
    return;
  }
  const user = await getUserFromField("_id", importState.user, false);
  if (!user) {
    return;
  }
  const instance = instanceClass(user);
  try {
    await instance.cleanup(importState.metadata);
  } catch {
    // nothing
  }
}

/**
 * Starts an import and runs it to the end. `initDone` is called exactly
 * once, when the import started or could not start, also if an error is
 * thrown. The upload routes use it to answer the request.
 */
export async function runImporter<T extends ImporterStateType>(
  existingStateId: string | null,
  name: T,
  userId: string,
  requiredInitData: ImporterStateFromType<T>["metadata"],
  initDone: (success: boolean) => void,
) {
  let initDoneCalled = false;
  const onInitDone = (success: boolean) => {
    if (!initDoneCalled) {
      initDoneCalled = true;
      initDone(success);
    }
  };
  try {
    await startAndRunImport(
      existingStateId,
      name,
      userId,
      requiredInitData,
      onInitDone,
    );
  } finally {
    onInitDone(false);
  }
}

async function startAndRunImport<T extends ImporterStateType>(
  existingStateId: string | null,
  name: T,
  userId: string,
  requiredInitData: ImporterStateFromType<T>["metadata"],
  onInitDone: (success: boolean) => void,
) {
  const user = await getUserFromField("_id", new Types.ObjectId(userId), true);
  if (!user) {
    logger.error(`User with id ${userId} was not found`);
    Metrics.importsTotal
      .labels({ status: "failure", user: userId, type: name })
      .inc();
    return onInitDone(false);
  }
  const importerClass = importers[name];
  if (!importerClass) {
    logger.error(`${name} importer was not found`);
    Metrics.importsTotal
      .labels({ status: "failure", user: userId, type: name })
      .inc();
    return onInitDone(false);
  }
  if (!user.accessToken || !user.refreshToken) {
    logger.error(`User ${user.username} has no accessToken or no refreshToken`);
    Metrics.importsTotal
      .labels({ status: "failure", user: userId, type: name })
      .inc();
    return onInitDone(false);
  }
  const instance = importerClass(user) as unknown as HistoryImporter<T>;
  if (userId in userImporters) {
    return onInitDone(false);
  }
  userImporters[userId] = instance;
  clearCache(userId);
  let existingState: ImporterStateFromType<T> | null = null;
  try {
    if (existingStateId) {
      existingState = (await getImporterState<T>(existingStateId)) ?? null;
    }
    const initedMetadata = await instance.init(existingState, requiredInitData);
    if (!initedMetadata) {
      if (existingState) {
        await cleanupImport(existingState._id.toString());
      }
      return onInitDone(false);
    }
    if (existingState) {
      await setImporterStateStatus(existingState._id.toString(), "progress");
    }
    if (!existingState) {
      const data = {
        type: name,
        current: 0,
        total: initedMetadata.total,
        metadata: requiredInitData,
        status: "progress",
      } as ImporterStateFromType<T>;
      existingState = (await createImporterState(
        userId,
        data,
      )) as any as ImporterStateFromType<T>;
    }
    onInitDone(true);
    await instance.run(existingState._id.toString());
    await instance.cleanup(requiredInitData);
    await setImporterStateStatus(existingState._id.toString(), "success");
    Metrics.importsTotal
      .labels({ status: "success", user: userId, type: name })
      .inc();
    // Start to complete the imported tracks now, not at the next interval.
    runJob(METADATA_JOB).catch(logger.error);
  } catch (e) {
    onInitDone(false);
    logger.error(e);
    if (existingState) {
      await setImporterStateStatus(
        existingState._id.toString(),
        "failure",
      ).catch(logger.error);
      Metrics.importsTotal
        .labels({ status: "failure", user: userId, type: name })
        .inc();
    }
    logger.error(
      "This import failed, but metadata is kept so that you can retry it later in the settings",
    );
  } finally {
    // Release the import lock of the user, also if the catch fails.
    clearCache(userId);
    delete userImporters[userId];
  }
}

/**
 * Continues the imports that were running when the server stopped. Each
 * import continues from its last saved position. An import whose files are
 * gone cannot continue and is removed, like on a failed retry.
 */
export async function resumeImportsAtStart() {
  const runningStates = await getImporterStatesWithStatus("progress");
  for (const state of runningStates) {
    const stateId = state._id.toString();
    // runImporter sets the status back to "progress" when the import
    // starts. If it cannot start, the import stays failed or is removed.
    await setImporterStateStatus(stateId, "failure");
    logger.info(
      `Resuming ${state.type} import ${stateId} at ${state.current}/${state.total}`,
    );
    runImporter(
      stateId,
      state.type,
      state.user.toString(),
      state.metadata,
      (success) => {
        if (!success) {
          logger.warn(`Could not resume import ${stateId}`);
        }
      },
    ).catch(logger.error);
  }
}
