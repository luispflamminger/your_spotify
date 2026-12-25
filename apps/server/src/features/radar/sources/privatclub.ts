import { getWebPage } from "../../../tools/apis/webPage";
import { readTitle } from "../names";
import { BERLIN } from "../settings";
import { getJsonLd, parseEntries } from "./markup";
import { readSchemaOrgEvent, schemaOrgEvent } from "./schemaOrg";
import { ConcertSource } from "./types";

export const privatclub: ConcertSource = {
  id: "privatclub",
  provider: "privatclub",
  name: "Privatclub",
  homepage: "https://privatclub-berlin.de/",
  covers: "Concerts in this club in Kreuzberg",
  region: { ...BERLIN, latitude: 52.4995, longitude: 13.4343 },
  complete: true,
  fetch: async () => {
    const html = await getWebPage(privatclub.homepage);
    return (
      parseEntries(getJsonLd(html, "MusicEvent"), schemaOrgEvent)
        // "Party am Donnerstag ..." is a club night without artists.
        .filter((event) => !/^party\b/i.test(event.description ?? ""))
        .map((event) => {
          const { title, status, tickets } = readTitle(event.name);
          const fields = readSchemaOrgEvent(event);
          return {
            ...fields,
            title,
            timeZone: BERLIN.timeZone,
            city: BERLIN.city,
            latitude: privatclub.region!.latitude,
            longitude: privatclub.region!.longitude,
            status: status ?? fields.status,
            tickets: tickets ?? fields.tickets,
          };
        })
    );
  },
};
