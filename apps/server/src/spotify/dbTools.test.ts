import { expect, test } from "vitest";

import { exportEntry, writeExport } from "../../test/exportEntries";
import { createTestUser } from "../../test/helpers";
import { spotify } from "../../test/setup";
import { addPlays } from "../database";
import { InfosModel, TrackModel } from "../database/Models";
import { RecentlyPlayedTrack } from "../database/schemas/track";
import { runImporter } from "../tools/importers/importer";
import { longWriteDbLock } from "../tools/lock";
import { storeIterationOfLoop } from "./dbTools";
import { isLocalId } from "./localIds";
import { repairMissingReferences } from "./repairReferences";

const PLAYED_AT = "2024-01-01T10:00:00.000Z";

const playOf = (track: { id: string; album: any; artists: any[] }) => ({
  id: track.id,
  albumId: track.album.id,
  primaryArtistId: track.artists[0].id,
  artistIds: track.artists.map((artist) => artist.id),
  durationMs: 180_000,
  played_at: new Date(PLAYED_AT),
});

test("does not record a play that an import stored meanwhile", async () => {
  const { userId } = await createTestUser();
  const track = spotify.track(
    "One",
    spotify.album("Hits", [spotify.artist("Star")]),
  );
  const items = [{ track, played_at: PLAYED_AT }] as RecentlyPlayedTrack[];
  let recorded: ReturnType<typeof storeIterationOfLoop>;
  await longWriteDbLock.run(async () => {
    recorded = storeIterationOfLoop(userId, Date.now(), items);
    // Enough time for a check outside of the lock.
    await InfosModel.countDocuments();
    await addPlays(userId, [playOf(track)]);
  });
  expect(await recorded!).toMatchObject({ plays: 0 });
  expect(await InfosModel.countDocuments()).toBe(1);
});

test("repairs what an older version stored without album and artist", async () => {
  const { userId } = await createTestUser();
  const paths = await writeExport([exportEntry("One", "Star", PLAYED_AT)]);
  await runImporter(null, "full-privacy", userId, paths, () => {});
  const provisional = await TrackModel.findOne().lean();
  const star = spotify.artist("Star");
  // A play of the provisional track with the IDs of Spotify.
  const one = spotify.track("One", spotify.album("Hits", [star]));
  await addPlays(userId, [
    { ...playOf(one), played_at: new Date("2024-01-01T11:00:00Z") },
  ]);
  // A track that lost its album.
  await TrackModel.create({
    id: "lost",
    name: "Lost",
    album: "missing",
    artists: provisional!.artists,
    lookedUpAt: new Date(),
  });

  await repairMissingReferences();
  for (const play of await InfosModel.find().lean()) {
    expect(isLocalId(play.albumId)).toBe(true);
    expect(play).toMatchObject({
      albumId: provisional!.album,
      primaryArtistId: provisional!.artists[0],
      artistIds: provisional!.artists,
    });
  }
  const lost = await TrackModel.findOne({ id: "lost" }).lean();
  expect(lost).toMatchObject({ provisional: true });
  expect(lost).not.toHaveProperty("lookedUpAt");
});
