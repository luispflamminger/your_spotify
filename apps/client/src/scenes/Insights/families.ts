import { OTHER_COLOR, seriesColor } from "./chartTools";

// Fixed for the app and not by rank, so that a family has the same colour in
// the river and in the galaxy, in each time range. Eight are the most that
// people can tell apart; the families that are rare for most listeners share
// the neutral colour.
const SLOTS: Record<string, number> = {
  electronic: 1,
  "hip-hop": 2,
  chill: 3,
  "jazz-blues": 4,
  pop: 5,
  folk: 6,
  "rnb-soul": 7,
  rock: 8,
};

export const FAMILY_LABELS: Record<string, string> = {
  electronic: "Electronic",
  "hip-hop": "Hip-Hop",
  chill: "Chill",
  "jazz-blues": "Jazz & Blues",
  pop: "Pop",
  folk: "Folk",
  "rnb-soul": "R&B & Soul",
  rock: "Rock",
  metal: "Metal",
  latin: "Latin",
  reggae: "Reggae",
  world: "World",
  classical: "Classical",
  spoken: "Children & Spoken",
};

export const hasOwnColor = (family: string) => family in SLOTS;

export const familyColor = (family: string) =>
  hasOwnColor(family) ? seriesColor(SLOTS[family]!) : OTHER_COLOR;
