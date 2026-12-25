import { expect, test } from "vitest";

import { exportEntry, writeExport } from "../../../test/exportEntries";
import { createTestUser } from "../../../test/helpers";
import { runImporter } from "../../tools/importers/importer";
import { Timesplit } from "../../tools/types";
import { AlbumModel } from "../Models";
import { searchAlbum, searchArtist, searchTrack } from "./search";
import { albumDateRatio } from "./stats";

async function importPlays(
  plays: [track: string, artist: string, album: string, at: string][],
) {
  const { user, userId } = await createTestUser();
  const paths = await writeExport(
    plays.map(([track, artist, album, at]) =>
      exportEntry(track, artist, at, {
        master_metadata_album_album_name: album,
      }),
    ),
  );
  await runImporter(null, "full-privacy", userId, paths, () => {});
  return user;
}

test("finds imported music by its name, best matches first", async () => {
  await importPlays([
    ["A Long Way to the River", "Quiet Lake", "Boats", "2024-01-01T10:00:00Z"],
    ["River", "Quiet Lake", "Boats", "2024-01-01T10:10:00Z"],
    ["River of Glass", "Quiet Lake", "Boats", "2024-01-01T10:20:00Z"],
    ["What? (Live)", "Dots...", "Boats [Live]", "2024-01-01T10:30:00Z"],
  ]);

  const tracks = await searchTrack("river");
  expect(tracks.map((track) => track.name)).toEqual([
    "River",
    "River of Glass",
    "A Long Way to the River",
  ]);
  expect(tracks[0]!.toJSON()).toMatchObject({
    full_album: { name: "Boats" },
    full_artists: [{ name: "Quiet Lake" }],
  });

  // The text is no regular expression.
  expect(await searchTrack("(live")).toHaveLength(1);
  expect(await searchTrack("r.v")).toHaveLength(0);
  expect(await searchArtist("...")).toMatchObject([{ name: "Dots..." }]);
  expect(await searchAlbum("boats [")).toMatchObject([
    { name: "Boats [Live]" },
  ]);
});

test("the average release year leaves out albums without a date", async () => {
  const user = await importPlays([
    ["One", "Quiet Lake", "Old", "2024-01-01T10:00:00Z"],
    ["One", "Quiet Lake", "Old", "2024-01-02T10:00:00Z"],
    ["Two", "Quiet Lake", "New", "2024-02-01T10:00:00Z"],
    ["Three", "Quiet Lake", "Unknown", "2024-02-02T10:00:00Z"],
  ]);
  await AlbumModel.updateOne({ name: "Old" }, { release_date: "1990-05" });
  await AlbumModel.updateOne({ name: "New" }, { release_date: "2020" });
  const start = new Date("2023-01-01");
  const end = new Date("2025-01-01");

  expect(await albumDateRatio(user, start, end, Timesplit.all)).toEqual([
    { _id: null, totalYear: 2000, count: 3 },
  ]);
  expect(await albumDateRatio(user, start, end, Timesplit.month)).toEqual([
    { _id: { year: 2024, month: 1 }, totalYear: 1990, count: 2 },
    { _id: { year: 2024, month: 2 }, totalYear: 2020, count: 1 },
  ]);
});
