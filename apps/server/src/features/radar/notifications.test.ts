import { beforeEach, expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { concert, createSource, watch } from "../../../test/radar";
import { RadarMarkModel } from "../../database/Models";
import { getActivities } from "../activity";
import { getConcertsPage, markEvent } from "./concerts";
import { readConcertSources } from "./concertSync";
import { notifyUser } from "./notifications";
import { radarSettings } from "./settings";
import { SourceEvent } from "./sources/types";

const START = new Date("2027-01-10T12:00:00Z");
const on = (day: string) => new Date(`${day}T12:00:00Z`);

let userId: string;
beforeEach(async () => {
  ({ userId } = await createTestUser());
  await watch(userId, "Neon Foxes");
  await watch(userId, "Paper Moon");
});

const read = (events: SourceEvent[], now: Date) =>
  readConcertSources([createSource(() => events)], now);

/** Marks the concert as if the user had done it on START. */
async function mark(day: string, as: "going" | "interested") {
  const { concerts } = await getConcertsPage(userId, START);
  const { id } = concerts.find((entry) => entry.day === day)!;
  await markEvent(userId, id, as);
  await RadarMarkModel.updateOne({ target: id }, { createdAt: START });
}

/** Titles of the messages, the newest one first. */
const getTitles = async () =>
  (await getActivities(userId, { limit: 50 })).items.map(({ title }) => title);

test("tells once about each new concert", async () => {
  const first = [
    concert("Neon Foxes", "2027-03-12"),
    concert("Paper Moon", "2027-03-14"),
  ];
  await read(first, START);
  await notifyUser(userId, START);
  await notifyUser(userId, START);
  // One message for everything that was there from the start.
  expect(await getTitles()).toEqual(["Found 2 concerts of your artists"]);

  await read([...first, concert("Paper Moon", "2027-05-01")], on("2027-01-12"));
  await notifyUser(userId, on("2027-01-12"));
  await notifyUser(userId, on("2027-01-13"));
  expect(await getTitles()).toEqual([
    "Paper Moon plays in Berlin",
    "Found 2 concerts of your artists",
  ]);
});

test("reminds two weeks and one day before", async () => {
  await radarSettings.update(userId, { announceConcerts: false });
  await read(
    [concert("Neon Foxes", "2027-03-12"), concert("Paper Moon", "2027-03-12")],
    START,
  );
  await mark("2027-03-12", "going");
  const send = async (day: string) => {
    await notifyUser(userId, on(day));
    return getTitles();
  };
  expect(await send("2027-02-25")).toEqual([]);
  expect(await send("2027-02-26")).toEqual(["Neon Foxes in 14 days"]);
  expect(await send("2027-03-10")).toHaveLength(1);
  expect(await send("2027-03-11")).toEqual([
    "Neon Foxes tomorrow",
    "Neon Foxes in 14 days",
  ]);
  expect(await send("2027-03-12")).toHaveLength(2);
});

test("respects the settings for reminders", async () => {
  await radarSettings.update(userId, {
    announceConcerts: false,
    remindInterested: false,
    remindTwoWeeksBefore: false,
  });
  await read(
    [concert("Neon Foxes", "2027-03-12"), concert("Paper Moon", "2027-03-13")],
    START,
  );
  await mark("2027-03-12", "interested");
  await mark("2027-03-13", "going");
  await notifyUser(userId, on("2027-03-11"));
  expect(await getTitles()).toEqual([]);
  await notifyUser(userId, on("2027-03-12"));
  expect(await getTitles()).toEqual(["Paper Moon tomorrow"]);
});

test("tells when a marked concert is cancelled, and stops reminders", async () => {
  await radarSettings.update(userId, { announceConcerts: false });
  await read([concert("Neon Foxes", "2027-03-12")], START);
  await mark("2027-03-12", "going");
  await read(
    [concert("Neon Foxes", "2027-03-12", { status: "cancelled" })],
    on("2027-03-01"),
  );
  await notifyUser(userId, on("2027-03-01"));
  await notifyUser(userId, on("2027-03-11"));
  expect(await getTitles()).toEqual(["Neon Foxes was cancelled"]);
});
