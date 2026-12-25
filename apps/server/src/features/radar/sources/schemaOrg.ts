import { z } from "zod";

import { EventStatus, TicketStatus } from "../../../database/schemas/radar";
import { toTime } from "../time";
import { decodeEntities } from "./markup";

const text = z.string().transform((value) => decodeEntities(value).trim());

/** The parts of a schema.org event that promoters fill in. */
export const schemaOrgEvent = z.object({
  name: text.pipe(z.string().min(1)),
  url: z.url({ protocol: /^https?$/ }),
  /** Local time at the venue, with or without an offset. */
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}|$)/),
  description: text.optional(),
  eventStatus: z.string().optional(),
  location: z.object({
    name: text,
    address: z.object({ addressLocality: text }).optional(),
  }),
  offers: z
    .union([z.array(z.unknown()), z.unknown()])
    .transform((offers) => [offers].flat())
    .optional(),
});
export type SchemaOrgEvent = z.infer<typeof schemaOrgEvent>;

const offerSchema = z.object({
  availability: z.string().optional(),
  price: z.coerce.number().positive().optional(),
  priceCurrency: z.string().length(3).optional(),
});

const lastPart = (url: string | undefined) => url?.split("/").pop();

const STATUS: Record<string, EventStatus> = {
  EventCancelled: "cancelled",
  EventPostponed: "postponed",
};
const TICKETS: Record<string, TicketStatus> = {
  InStock: "available",
  LimitedAvailability: "limited",
  SoldOut: "sold-out",
};

/** The fields that all pages with schema.org events have in common. */
export function readSchemaOrgEvent(event: SchemaOrgEvent) {
  const offers = (event.offers ?? []).flatMap((offer) => {
    const result = offerSchema.safeParse(offer);
    return result.success ? [result.data] : [];
  });
  const tickets = offers.map(
    ({ availability }) => TICKETS[lastPart(availability) ?? ""],
  );
  const cheapest = offers
    .filter((offer) => offer.price && offer.priceCurrency)
    .sort((a, b) => a.price! - b.price!)[0];
  const [day, time] = event.startDate.split("T") as [string, string?];
  return {
    key: event.url,
    url: event.url,
    day,
    time: toTime(time),
    venue: event.location.name,
    status: STATUS[lastPart(event.eventStatus) ?? ""] ?? "scheduled",
    // Sold out only when no kind of ticket is left.
    tickets:
      tickets.find((status) => status === "available") ??
      tickets.find((status) => status === "limited") ??
      tickets.find((status) => status === "sold-out"),
    price: cheapest && {
      amount: cheapest.price!,
      currency: cheapest.priceCurrency!,
    },
  };
}
