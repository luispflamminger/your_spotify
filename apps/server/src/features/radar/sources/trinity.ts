import { z } from "zod";

import { getWebPage } from "../../../tools/apis/webPage";
import { readTitle } from "../names";
import { BERLIN } from "../settings";
import { toLocal } from "../time";
import { getElement, getElements, parseEntries } from "./markup";
import { ConcertSource, SourceFormatError } from "./types";

const itemSchema = z.object({
  title: z.string().trim().min(1),
  link: z.url({ protocol: /^https?$/ }),
  // The date of the event, not of the publication.
  pubDate: z.coerce.date(),
  description: z.string(),
});

export const trinity: ConcertSource = {
  id: "trinity",
  provider: "trinity",
  name: "Trinity Music",
  homepage: "https://trinitymusic.de/events",
  covers: "Concerts of this promoter in about 45 venues",
  region: BERLIN,
  complete: true,
  fetch: async () => {
    const xml = await getWebPage("https://trinitymusic.de/events/feed");
    if (!xml.includes("<rss")) {
      throw new SourceFormatError("The answer is not a feed");
    }
    const items = getElements(xml, "item").map((item) =>
      Object.fromEntries(
        ["title", "link", "pubDate", "description"].map((name) => [
          name,
          getElement(item, name),
        ]),
      ),
    );
    return parseEntries(items, itemSchema).map((item) => {
      // "Dienstag, 29. Dezember 2026 - 20:00 - 23:00", venue, street, city.
      const [date = "", venue, ...address] = item.description
        .split(/<br\s*\/?>/)
        .map((part) => part.trim());
      const { day, time } = toLocal(item.pubDate, BERLIN.timeZone);
      const { title, status, tickets } = readTitle(item.title);
      return {
        key: item.link,
        url: item.link,
        title,
        day,
        // Midnight stands for "to be announced".
        time: /\d{1,2}:\d{2}/.test(date) ? time : undefined,
        timeZone: BERLIN.timeZone,
        venue: venue || undefined,
        city: address.at(-1) || BERLIN.city,
        latitude: BERLIN.latitude,
        longitude: BERLIN.longitude,
        status: status ?? "scheduled",
        tickets,
      };
    });
  },
};
