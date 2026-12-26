import { expect, test } from "vitest";

import { createTestUser } from "../../../test/helpers";
import { concert, createSource, watch } from "../../../test/radar";
import { RadarEventModel } from "../../database/Models";
import { RadarEvent } from "../../database/schemas/radar";
import {
  foldLine,
  getCalendarFeed,
  getCalendarUrl,
  renewCalendarToken,
  toCalendar,
} from "./calendar";
import { getConcertsPage, markEvent } from "./concerts";
import { readConcertSources } from "./concertSync";
import { radarSettings } from "./settings";

const NOW = new Date("2027-01-10T12:00:00Z");
const tokenOf = (url: string) => url.match(/([^/]+)\.ics$/)![1]!;

test("folds long lines without cutting characters", () => {
  const line = `SUMMARY:${"Größenwahn 🎸 ".repeat(20)}`;
  const folded = foldLine(line);
  for (const part of folded.split("\r\n")) {
    expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
  }
  expect(folded.replaceAll("\r\n ", "")).toBe(line);
});

test("the feed has the marked concerts", async () => {
  const { userId } = await createTestUser();
  await watch(userId, "Neon Foxes");
  await readConcertSources(
    [
      createSource(() => [
        concert("Neon Foxes", "2027-07-12", { venue: "Halle; Saal 1, Hof" }),
        concert("Neon Foxes", "2027-01-20", { tickets: "sold-out" }),
        concert("Neon Foxes", "2027-01-21"),
      ]),
    ],
    NOW,
  );
  const { concerts } = await getConcertsPage(userId, NOW);
  const idOf = (day: string) => concerts.find((entry) => entry.day === day)!.id;
  await markEvent(userId, idOf("2027-07-12"), "going");
  await markEvent(userId, idOf("2027-01-20"), "interested");

  const token = tokenOf(await getCalendarUrl(userId));
  const feed = (await getCalendarFeed(token, NOW))!;
  const lines = feed.replaceAll("\r\n ", "").split("\r\n");
  expect(lines[0]).toBe("BEGIN:VCALENDAR");
  expect(lines.at(-2)).toBe("END:VCALENDAR");
  expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(2);
  expect(lines).toEqual(
    expect.arrayContaining([
      `UID:radar-${idOf("2027-07-12")}@your-spotify`,
      // 20:00 in Berlin, in summer and in winter.
      "DTSTART:20270712T180000Z",
      "DTSTART:20270120T190000Z",
      "LOCATION:Halle\\; Saal 1\\, Hof\\, Berlin",
      "STATUS:CONFIRMED",
      "STATUS:TENTATIVE",
      "TRANSP:TRANSPARENT",
    ]),
  );

  await radarSettings.update(userId, { calendarHasAll: true });
  const all = (await getCalendarFeed(token, NOW))!;
  expect(all.match(/BEGIN:VEVENT/g)).toHaveLength(3);

  // The same IDs each time, or the calendar shows everything twice.
  const uids = (text: string) => text.match(/UID:.*/g);
  expect(uids((await getCalendarFeed(token, NOW))!)).toEqual(uids(all));
});

test("a new address replaces the old one", async () => {
  const { userId } = await createTestUser();
  const old = tokenOf(await getCalendarUrl(userId));
  expect(tokenOf(await getCalendarUrl(userId))).toBe(old);
  const next = await renewCalendarToken(userId);
  expect(next).not.toBe(old);
  expect(await getCalendarFeed(old)).toBeUndefined();
  expect(await getCalendarFeed(next)).toContain("BEGIN:VCALENDAR");
});

test("one event with wrong data does not break the calendar", async () => {
  // Sources are read only for the places of users.
  await createTestUser();
  await readConcertSources(
    [
      createSource(() => [
        concert("Good", "2027-07-12"),
        concert("Unknown Zone", "2027-07-13", { timeZone: "Mars/Base" }),
        concert("Wrong Time", "2027-07-14", { time: "99:99" }),
      ]),
    ],
    NOW,
  );
  const events = await RadarEventModel.find().lean<RadarEvent[]>();
  const text = toCalendar(events.map((event) => ({ event, mark: "going" })));
  expect(text.match(/SUMMARY:.*(?=\r)/g)).toEqual([
    "SUMMARY:Good",
    "SUMMARY:Unknown Zone",
  ]);
  // The local time, without a zone.
  expect(text).toContain("DTSTART:20270713T200000\r\n");
});
