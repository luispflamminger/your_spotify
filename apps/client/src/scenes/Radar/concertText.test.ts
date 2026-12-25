import { expect, test } from "vitest";

import { getTicketText } from "./concertText";

test.each([
  ["Eventim DE", "Tickets at Eventim"],
  ["Ticketmaster (mfx-de)", "Tickets at Ticketmaster"],
  ["DICE", "Tickets at DICE"],
  ["Ticketing Site", "Tickets"],
])("%s is %s", (seller, text) => {
  expect(getTicketText(seller)).toBe(text);
});
