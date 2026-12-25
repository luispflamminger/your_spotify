import { randomBytes } from "node:crypto";

import { RadarProfileModel } from "../../database/Models";
import { RadarEvent } from "../../database/schemas/radar";
import { get } from "../../tools/env";
import { logger } from "../../tools/logger";
import {
  findEvents,
  getToday,
  isOwn,
  MatchedEvent,
  toObjectId,
} from "./concerts";
import { radarSettings } from "./settings";
import { addDays, isTimeZone, toInstant } from "./time";

/** Lines may have at most 75 bytes, without the line break (RFC 5545, 3.1). */
const MAX_LINE_BYTES = 75;
/** Nobody publishes the end, but calendars need one. */
const SHOW_HOURS = 3;
/** Marked concerts stay in the calendar for a year. */
const KEEP_PAST_DAYS = 365;

const escapeText = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");

/** Splits a long line. The rest starts with a space on the next line. */
export function foldLine(line: string) {
  const lines: string[] = [];
  let current = "";
  let bytes = 0;
  // By character, so that no character is cut in half.
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (bytes + size > MAX_LINE_BYTES) {
      lines.push(current);
      current = " ";
      bytes = 1;
    }
    current += character;
    bytes += size;
  }
  return [...lines, current].join("\r\n");
}

const compactDay = (day: string) => day.replaceAll("-", "");
/** "20270320T190000Z" */
const compactInstant = (date: Date) =>
  `${date.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

function getTimes({ day, lastDay, time, timeZone }: RadarEvent) {
  if (!time || lastDay > day) {
    // All day. The end is the first day after the event.
    return [
      `DTSTART;VALUE=DATE:${compactDay(day)}`,
      `DTEND;VALUE=DATE:${compactDay(addDays(lastDay, 1))}`,
    ];
  }
  if (timeZone && isTimeZone(timeZone)) {
    const start = toInstant(day, time, timeZone);
    const end = new Date(start.getTime() + SHOW_HOURS * 60 * 60 * 1000);
    return [`DTSTART:${compactInstant(start)}`, `DTEND:${compactInstant(end)}`];
  }
  // Without a time zone, a calendar shows the time as it is.
  return [
    `DTSTART:${compactDay(day)}T${time.replace(":", "")}00`,
    `DURATION:PT${SHOW_HOURS}H`,
  ];
}

function toEntry({ event, mark }: Pick<MatchedEvent, "event" | "mark">) {
  const url = event.listings.find(({ goneAt }) => !goneAt)?.url;
  const link = url ?? event.listings[0]?.url;
  const details = [
    ...(event.artists.length > 1
      ? [event.artists.map(({ name }) => name).join(", ")]
      : []),
    ...(event.tickets === "sold-out" ? ["Sold out"] : []),
    ...(event.status === "postponed" ? ["Postponed, no new date yet"] : []),
    ...(event.goneAt ? ["The promoter does not list it any more"] : []),
    ...(link ? [link] : []),
  ];
  return [
    "BEGIN:VEVENT",
    `UID:radar-${event._id.toString()}@your-spotify`,
    `DTSTAMP:${compactInstant(event.updatedAt)}`,
    `LAST-MODIFIED:${compactInstant(event.updatedAt)}`,
    `SEQUENCE:${event.changes.length}`,
    ...getTimes(event),
    `SUMMARY:${escapeText(event.title)}`,
    ...(event.venue || event.city
      ? [
          `LOCATION:${escapeText(
            [event.venue, event.city].filter(Boolean).join(", "),
          )}`,
        ]
      : []),
    `DESCRIPTION:${escapeText(details.join("\n"))}`,
    ...(link ? [`URL:${link}`] : []),
    `STATUS:${
      event.status === "cancelled"
        ? "CANCELLED"
        : mark === "going"
          ? "CONFIRMED"
          : "TENTATIVE"
    }`,
    // "Interested" must not make the user look busy.
    `TRANSP:${mark === "going" ? "OPAQUE" : "TRANSPARENT"}`,
    "END:VEVENT",
  ];
}

/** One event with wrong data must not take away the whole calendar. */
function toSafeEntry(entry: Pick<MatchedEvent, "event" | "mark">) {
  try {
    return toEntry(entry);
  } catch (e) {
    logger.warn(`Radar: left ${entry.event.title} out of a calendar`, e);
    return [];
  }
}

/** An iCalendar file, see RFC 5545. */
export const toCalendar = (entries: Pick<MatchedEvent, "event" | "mark">[]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//your-spotify//Radar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Radar concerts",
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H",
    ...entries.flatMap(toSafeEntry),
    "END:VCALENDAR",
  ]
    .map((line) => `${foldLine(line)}\r\n`)
    .join("");

const createToken = () => randomBytes(24).toString("base64url");

/** Creates a new secret address. The old one stops working. */
export async function renewCalendarToken(userId: string) {
  const calendarToken = createToken();
  await RadarProfileModel.updateOne(
    { owner: toObjectId(userId) },
    { $set: { calendarToken } },
    { upsert: true },
  );
  return calendarToken;
}

export async function getCalendarUrl(userId: string) {
  const profile = await RadarProfileModel.findOne(
    { owner: toObjectId(userId) },
    { calendarToken: 1 },
  ).lean();
  const token = profile?.calendarToken ?? (await renewCalendarToken(userId));
  return `${get("API_ENDPOINT").replace(/\/$/, "")}/radar/calendar/${token}.ics`;
}

/** The calendar behind a secret address, or undefined for a wrong one. */
export async function getCalendarFeed(calendarToken: string, now = new Date()) {
  const profile = await RadarProfileModel.findOne(
    { calendarToken },
    { owner: 1 },
  ).lean();
  if (!profile) {
    return undefined;
  }
  const userId = profile.owner.toString();
  const settings = await radarSettings.get(userId);
  const today = getToday(settings.place, now);
  const { found } = await findEvents(userId, settings, {
    from: addDays(today, -KEEP_PAST_DAYS),
  });
  return toCalendar(
    found.filter((entry) => {
      const isMarked = entry.mark === "going" || entry.mark === "interested";
      return (
        isMarked ||
        (settings.calendarHasAll &&
          entry.mark !== "hidden" &&
          entry.event.lastDay >= today &&
          entry.event.status !== "cancelled" &&
          !entry.event.goneAt &&
          isOwn(entry))
      );
    }),
  );
}
