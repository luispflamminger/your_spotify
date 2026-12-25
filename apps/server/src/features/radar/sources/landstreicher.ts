import { getWebPage } from "../../../tools/apis/webPage";
import { readTitle } from "../names";
import { BERLIN } from "../settings";
import { getJsonLd, parseEntries } from "./markup";
import { readSchemaOrgEvent, schemaOrgEvent } from "./schemaOrg";
import { ConcertSource } from "./types";

export const landstreicher: ConcertSource = {
  id: "landstreicher",
  provider: "landstreicher",
  name: "Landstreicher Konzerte",
  homepage: "https://landstreicher-konzerte.de/konzerte-in-berlin",
  covers: "Concerts of this promoter in Berlin",
  region: BERLIN,
  complete: true,
  fetch: async () => {
    const html = await getWebPage(landstreicher.homepage);
    return parseEntries(getJsonLd(html, "MusicEvent"), schemaOrgEvent).map(
      (event) => {
        const { title, status, tickets } = readTitle(
          // "OG Keemo Berlin 2027 - Tickets"
          event.name.replace(/\s+\S+\s+\d{4}\s+-\s+Tickets$/, ""),
        );
        const fields = readSchemaOrgEvent(event);
        return {
          ...fields,
          title,
          timeZone: BERLIN.timeZone,
          city: event.location.address?.addressLocality || BERLIN.city,
          latitude: BERLIN.latitude,
          longitude: BERLIN.longitude,
          status: status ?? fields.status,
          tickets: tickets ?? fields.tickets,
        };
      },
    );
  },
};
