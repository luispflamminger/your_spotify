import { expect, test, vi } from "vitest";
import { z } from "zod";

import { createTestUser } from "../../test/helpers";
import {
  addActivity,
  getActivities,
  registerUndoHandler,
  undoActivity,
} from "./activity";
import { defineFeatureSettings } from "./settings";

test("adds an event with a dedupe key only once", async () => {
  const { userId } = await createTestUser();
  for (let i = 0; i < 2; i += 1) {
    await addActivity(userId, {
      kind: "radar.concert",
      title: "Concert",
      dedupeKey: "concert:1",
    });
  }
  const { items, unread } = await getActivities(userId, { limit: 10 });
  expect(items).toHaveLength(1);
  expect(items[0]!.createdAt).toBeInstanceOf(Date);
  expect(unread).toBe(1);
});

test("undoes an action once, and again after a failure", async () => {
  const { userId } = await createTestUser();
  const handler = vi.fn(async () => {});
  registerUndoHandler("test", handler);
  await addActivity(userId, {
    kind: "test.followed",
    title: "Followed",
    undo: { uris: ["a"] },
  });
  const { items } = await getActivities(userId, { limit: 10 });
  const id = items[0]!._id.toString();
  expect(items[0]).toMatchObject({ canUndo: true });

  handler.mockRejectedValueOnce(new Error("offline"));
  await expect(undoActivity(userId, id)).rejects.toThrow("offline");
  await undoActivity(userId, id);
  expect(handler).toHaveBeenLastCalledWith(userId, { uris: ["a"] }, id);
  await expect(undoActivity(userId, id)).rejects.toThrow("cannot be undone");
});

test("does not undo the action of another user", async () => {
  const { userId } = await createTestUser();
  const other = await createTestUser("other");
  registerUndoHandler("test", async () => {});
  await addActivity(userId, { kind: "test.x", title: "x", undo: { a: 1 } });
  const { items } = await getActivities(userId, { limit: 1 });
  await expect(
    undoActivity(other.userId, items[0]!._id.toString()),
  ).rejects.toThrow();
});

test("feature settings have defaults and keep other fields", async () => {
  const { userId } = await createTestUser();
  const settings = defineFeatureSettings(
    "demo",
    z.object({
      city: z.string().default("Berlin"),
      km: z.number().default(50),
    }),
  );
  expect(await settings.get(userId)).toEqual({ city: "Berlin", km: 50 });
  await settings.update(userId, { km: 10 });
  expect(await settings.get(userId)).toEqual({ city: "Berlin", km: 10 });
});
