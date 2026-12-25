import { expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { ArtistModel, InfosModel } from "../Models";
import { User } from "../schemas/user";
import {
  CollaborativeMode,
  getCollaborativeBestArtists,
} from "./collaborative";

const START = new Date("2024-01-01T00:00:00Z");
const END = new Date("2025-01-01T00:00:00Z");

const addPlays = async (user: User, artistId: string, count: number) => {
  for (let i = 0; i < count; i += 1) {
    await InfosModel.create({
      owner: user._id,
      id: `${artistId}-song`,
      albumId: `${artistId}-album`,
      primaryArtistId: artistId,
      artistIds: [artistId],
      durationMs: 180_000,
      played_at: new Date(START.getTime() + (i + 1) * 3_600_000),
    });
  }
};

const setUp = async () => {
  const { user: anna } = await createTestUser("anna");
  const { user: ben } = await createTestUser("ben");
  for (const id of ["both", "only-anna"]) {
    await ArtistModel.create({ id, name: id });
  }
  return { anna, ben, ids: [anna, ben].map((user) => user._id.toString()) };
};

test("compares shares of the plays, not numbers of plays", async () => {
  const { anna, ben, ids } = await setUp();
  await addPlays(anna, "only-anna", 6);
  await addPlays(anna, "both", 2);
  await addPlays(ben, "both", 1);

  const artists = await getCollaborativeBestArtists(
    ids,
    START,
    END,
    CollaborativeMode.MINIMA,
  );

  expect(artists.map((row) => row.artist.id)).toEqual(["both", "only-anna"]);
  expect(artists[0]).toMatchObject({
    [`percent_${ids[0]}`]: 0.25,
    [`percent_${ids[1]}`]: 1,
    average_percents: 0.625,
    minima: 0.25,
  });
});

test("accepts a user without plays in the interval", async () => {
  const { anna, ids } = await setUp();
  await addPlays(anna, "only-anna", 1);

  const [first] = await getCollaborativeBestArtists(
    ids,
    START,
    END,
    CollaborativeMode.AVERAGE,
  );

  expect(first).toMatchObject({
    [`percent_${ids[0]}`]: 1,
    [`percent_${ids[1]}`]: 0,
  });
});
