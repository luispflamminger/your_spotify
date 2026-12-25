import {
  ActivityModel,
  RadarMarkModel,
  RadarProfileModel,
  UserModel,
} from "../../database/Models";
import {
  EventChange,
  RadarEvent,
  RadarMark,
} from "../../database/schemas/radar";
import { get } from "../../tools/env";
import { logger } from "../../tools/logger";
import { addActivity } from "../activity";
import {
  findEvents,
  getToday,
  isOwn,
  MatchedEvent,
  toObjectId,
} from "./concerts";
import { radarSettings, RadarSettings } from "./settings";
import { addDays, daysBetween, formatDay, toLocal } from "./time";
import { sendWebhook } from "./webhook";

/** With more new concerts at once, one message tells about all. */
const MAX_SINGLE_MESSAGES = 5;
const TWO_WEEKS = 14;
/** Older changes are no news. */
const CHANGE_DAYS = 14;
const LINK = "/radar";

interface Message {
  /** For the activity feed, for example "radar.concert". */
  kind: string;
  title: string;
  detail: string;
  /** Page that opens on a click. */
  link: string;
  dedupeKey: string;
}

type RadarMessage = Omit<Message, "kind" | "link"> & {
  event: "concert" | "concerts" | "change" | "reminder";
};

const addressOf = (link: string) =>
  get("CLIENT_ENDPOINT").replace(/\/$/, "") + link;

async function isAdmin(userId: string) {
  const user = await UserModel.findById(userId, { admin: 1 }).lean();
  return Boolean(user?.admin);
}

/** Adds a message to the activity feed and sends it on, but only once. */
export async function sendMessage(userId: string, message: Message) {
  const { title, detail, link, dedupeKey } = message;
  const isKnown = await ActivityModel.exists({
    owner: toObjectId(userId),
    dedupeKey,
  });
  if (isKnown) {
    return false;
  }
  await addActivity(userId, message);
  const { webhookUrl } = await radarSettings.get(userId);
  if (webhookUrl) {
    try {
      await sendWebhook(
        webhookUrl,
        { title, text: detail, link: addressOf(link) },
        { allowPrivate: await isAdmin(userId) },
      );
    } catch (e) {
      // The entry in the activity feed is there. Without the address, because
      // it can contain a secret.
      logger.warn(`Could not send a message: ${e.message}`);
    }
  }
  return true;
}

const tell = (userId: string, { event, ...message }: RadarMessage) =>
  sendMessage(userId, { ...message, kind: `radar.${event}`, link: LINK });

const describeTime = (event: RadarEvent) =>
  [
    formatDay(event.day),
    event.time,
    event.venue,
    event.venue && event.city && event.venue.includes(event.city)
      ? undefined
      : event.city,
  ]
    .filter(Boolean)
    .join(", ");

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

const ownArtists = ({ match }: MatchedEvent) =>
  (match?.reasons ?? [])
    .filter(({ kind }) => kind === "watched")
    .map(({ artist }) => artist);

function describeConcert(entry: MatchedEvent) {
  const { event } = entry;
  const artists = ownArtists(entry);
  const names = listFormat.format(artists.slice(0, 3));
  const verb = artists.length === 1 ? "plays" : "play";
  return event.festival
    ? `${names} ${verb} at ${event.title}`
    : `${names} ${verb} in ${event.city ?? "your area"}`;
}

/**
 * Tells about concerts that the user has not heard of yet. The first time,
 * all of them are new, so there is only one message.
 */
async function tellAboutNewConcerts(
  userId: string,
  settings: RadarSettings,
  upcoming: MatchedEvent[],
) {
  const owner = toObjectId(userId);
  const profile = await RadarProfileModel.findOne(
    { owner },
    { announced: 1 },
  ).lean();
  const known = new Set(profile?.announced?.map(String));
  const own = upcoming.filter(
    (entry) =>
      ownArtists(entry).length > 0 &&
      entry.mark !== "hidden" &&
      entry.event.status !== "cancelled" &&
      !entry.event.goneAt,
  );
  const fresh = own.filter(({ event }) => !known.has(event._id.toString()));
  if (fresh.length === 0) {
    return 0;
  }
  if (settings.announceConcerts) {
    if (profile?.announced && fresh.length <= MAX_SINGLE_MESSAGES) {
      for (const entry of fresh) {
        await tell(userId, {
          event: "concert",
          title: describeConcert(entry),
          detail: describeTime(entry.event),
          dedupeKey: `radar.concert:${entry.event._id.toString()}`,
        });
      }
    } else {
      const names = [...new Set(fresh.flatMap(ownArtists))];
      const others = names.length - 4;
      await tell(userId, {
        event: "concerts",
        title:
          fresh.length === 1
            ? "Found a concert of your artists"
            : `Found ${fresh.length} concerts of your artists`,
        detail: listFormat.format([
          ...names.slice(0, 4),
          ...(others > 0 ? [`${others} more`] : []),
        ]),
        dedupeKey: `radar.concerts:${fresh[0]!.event._id.toString()}:${fresh.length}`,
      });
    }
  }
  // After the messages: a crash in between repeats them, and `tell` drops
  // those that exist.
  await RadarProfileModel.updateOne(
    { owner },
    {
      $set: {
        announced: [
          ...(profile?.announced ?? []).filter((id) =>
            // Past events never come back.
            upcoming.some(({ event }) => event._id.equals(id)),
          ),
          ...fresh.map(({ event }) => event._id),
        ],
      },
    },
    { upsert: true },
  );
  return fresh.length;
}

function describeChange(event: RadarEvent, { field, to }: EventChange) {
  switch (field) {
    case "status":
      return to === "cancelled"
        ? `${event.title} was cancelled`
        : to === "postponed"
          ? `${event.title} was postponed`
          : `${event.title} takes place after all`;
    case "date":
      return `${event.title} moved to ${formatDay(event.day)}`;
    case "venue":
      return `${event.title} moved to ${event.venue}`;
    case "time":
      return `${event.title} now starts at ${event.time}`;
    case "tickets":
      return to === "sold-out"
        ? `${event.title} is sold out`
        : `${event.title} has tickets again`;
  }
}

async function tellAboutChanges(
  userId: string,
  settings: RadarSettings,
  marked: { event: RadarEvent; mark: RadarMark }[],
  now: Date,
) {
  for (const { event, mark } of marked) {
    const changes = event.changes.filter(
      ({ at, field }) =>
        at > mark.createdAt &&
        daysBetween(
          at.toISOString().slice(0, 10),
          now.toISOString().slice(0, 10),
        ) <= CHANGE_DAYS &&
        // With a ticket, it does not matter that there are no others.
        !(field === "tickets" && mark.mark === "going"),
    );
    for (const change of changes) {
      await tell(userId, {
        event: "change",
        title: describeChange(event, change),
        detail: describeTime(event),
        dedupeKey: `radar.change:${event._id.toString()}:${change.field}:${change.at.getTime()}`,
      });
    }
  }
}

const describeDistance = (days: number) =>
  days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;

async function remind(
  userId: string,
  settings: RadarSettings,
  marked: { event: RadarEvent; mark: RadarMark }[],
  today: string,
) {
  for (const { event, mark } of marked) {
    const days = daysBetween(today, event.day);
    if (
      days < 0 ||
      event.status !== "scheduled" ||
      (mark.mark === "interested" && !settings.remindInterested)
    ) {
      continue;
    }
    const markedOn = toLocal(mark.createdAt, settings.place.timeZone).day;
    // No reminder for a date that was over when the user marked the event.
    const isDue = (before: number) =>
      days <= before && markedOn < addDays(event.day, -before);
    const [kind] = [
      ...(settings.remindDayBefore && isDue(1) ? ["day"] : []),
      ...(settings.remindTwoWeeksBefore && days > 1 && isDue(TWO_WEEKS)
        ? ["weeks"]
        : []),
    ];
    if (!kind) {
      continue;
    }
    await tell(userId, {
      event: "reminder",
      title: `${event.title} ${describeDistance(days)}`,
      detail: [
        describeTime(event),
        ...(mark.mark === "interested" ? ["You are interested"] : []),
      ].join(". "),
      // With the date: a concert that moved needs new reminders.
      dedupeKey: `radar.reminder:${event._id.toString()}:${event.day}:${kind}`,
    });
  }
}

/** Sends everything that is due for one user. */
export async function notifyUser(userId: string, now = new Date()) {
  const settings = await radarSettings.get(userId);
  const today = getToday(settings.place, now);
  const { found } = await findEvents(userId, settings, { from: today });
  const marks = new Map(
    (
      await RadarMarkModel.find({
        owner: toObjectId(userId),
        mark: { $in: ["going", "interested"] },
      }).lean<RadarMark[]>()
    ).map((mark) => [mark.target.toString(), mark]),
  );
  const marked = found.filter(isOwn).flatMap(({ event }) => {
    const mark = marks.get(event._id.toString());
    return mark ? [{ event, mark }] : [];
  });
  const fresh = await tellAboutNewConcerts(userId, settings, found);
  await tellAboutChanges(userId, settings, marked, now);
  await remind(userId, settings, marked, today);
  return fresh;
}

export async function testWebhook(userId: string, address: string) {
  await sendWebhook(
    address,
    {
      title: "Radar test message",
      text: "Messages about concerts will arrive here.",
      link: addressOf(LINK),
    },
    { allowPrivate: await isAdmin(userId) },
  );
}
