import { Concert, ConcertChange } from "../../services/apis/radar";
import { formatDay } from "./dates";

const KINDS_OF_CHANGE: Record<ConcertChange["field"], string> = {
  date: "New date",
  time: "New time",
  venue: "New venue",
  status: "",
};

/** The most important thing to know about an event, if there is one. */
export function getNotice(concert: Concert) {
  if (concert.status === "cancelled") {
    return { text: "Cancelled", bad: true };
  }
  if (concert.status === "postponed") {
    return { text: "Postponed", bad: true };
  }
  if (concert.unlisted) {
    return { text: "No longer listed, check with the venue", bad: true };
  }
  const change = concert.changes.findLast(
    ({ field }) => KINDS_OF_CHANGE[field],
  );
  if (!change) {
    return undefined;
  }
  const from =
    change.from && change.field === "date"
      ? formatDay(change.from)
      : change.from;
  return {
    text: KINDS_OF_CHANGE[change.field] + (from ? `, was ${from}` : ""),
    bad: false,
  };
}

/** "Astra, Berlin" */
export function getPlace({ venue, city }: Concert) {
  // Some venues have the city in their name: "Privatclub Berlin".
  const parts = city && venue?.includes(city) ? [venue] : [venue, city];
  return parts.filter(Boolean).join(", ");
}

/** "until 6 Jun", "20:00", "Astra, Berlin", "120 km away" */
export const getFacts = (concert: Concert) =>
  [
    concert.endDay && `until ${formatDay(concert.endDay)}`,
    concert.time,
    getPlace(concert),
    concert.distanceKm !== undefined && `${concert.distanceKm} km away`,
  ].filter((text): text is string => Boolean(text));

/** What JamBase writes when it does not know the name of the seller. */
const UNNAMED_SELLER = /^(?:ticketing site|venue website)$/i;

/** "Eventim DE" and "Ticketmaster (mfx-de)" are names for computers. */
export const getTicketText = (seller: string) =>
  UNNAMED_SELLER.test(seller)
    ? "Tickets"
    : `Tickets at ${seller.replace(/\s+(?:[A-Z]{2}|\(.*\))$/, "")}`;
