import { Model } from "mongoose";

import { uniqBy } from "../tools/misc";

// MongoDB error code of a write that breaks a unique index.
const DUPLICATE_KEY_ERROR = 11000;

/**
 * Inserts the documents and skips those that are stored already, according
 * to a unique index. So an interrupted import can store the same items again,
 * and play recording and an import can store them at the same time.
 */
export async function insertNew<T>(model: Model<T>, docs: T[]) {
  if (docs.length === 0) {
    return;
  }
  // The unique index is made in the background after the server starts. An
  // import that continues at once must not store anything twice before that.
  await model.init();
  try {
    await model.insertMany(docs, { ordered: false });
  } catch (e) {
    // Mongoose replaces the driver's WriteError objects with plain copies,
    // which keep the error code only in `err.code`.
    const writeErrors: { code?: number; err?: { code?: number } }[] =
      (e as any)?.writeErrors ?? [];
    const onlyDuplicates =
      writeErrors.length > 0 &&
      writeErrors.every(
        (writeError) =>
          (writeError.code ?? writeError.err?.code) === DUPLICATE_KEY_ERROR,
      );
    if (!onlyDuplicates) {
      throw e;
    }
  }
}

/**
 * Inserts the items whose Spotify ID is not in the collection yet, and
 * returns them.
 */
export async function insertNewById<T extends { id: string }>(
  model: Model<T>,
  items: T[],
) {
  const unique = uniqBy(items, (item) => item.id);
  const stored = await model
    .find({ id: { $in: unique.map((item) => item.id) } }, { id: 1, _id: 0 })
    .lean<{ id: string }[]>();
  const storedIds = new Set(stored.map((item) => item.id));
  const missing = unique.filter((item) => !storedIds.has(item.id));
  await insertNew(model, missing);
  return missing;
}
