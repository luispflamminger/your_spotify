import { Role, Trait } from "../../services/apis/recap";
import { formatListening, formatShare } from "../../ui";
import { formatHour } from "./format";

interface RoleText {
  name: string;
  /** What this role says about the user. */
  text: string;
  /** Name of the measured value. */
  readonly trait: string;
  format?: (value: number) => string;
}

export const ROLE_TEXTS: Record<Role, RoleText> = {
  lighthouse: {
    name: "The Lighthouse",
    text: "One artist shines above all the others, and you always steer back.",
    trait: "Plays of your first artist",
  },
  cartographer: {
    name: "The Cartographer",
    text: "You draw the map while you walk. New artists are your favourite roads.",
    trait: "Plays of artists new to you",
  },
  archivist: {
    name: "The Archivist",
    text: "You keep the old records in good shape. Good music has no date.",
    trait: "Plays of music older than 15 years",
  },
  "first-in-line": {
    name: "The First in Line",
    text: "A song is hardly out, and you have already heard it.",
    trait: "Plays within 60 days of the release",
  },
  "night-porter": {
    name: "The Night Porter",
    text: "When the lights go out, your music is still on duty.",
    get trait() {
      return `Music between ${formatHour(23)} and ${formatHour(5)}`;
    },
  },
  "early-bird": {
    name: "The Early Bird",
    text: "The first song plays before the day has properly started.",
    get trait() {
      return `Music between ${formatHour(5)} and ${formatHour(9)}`;
    },
  },
  "loop-pilot": {
    name: "The Loop Pilot",
    text: "Once is not enough. When you like a song, it flies another round.",
    trait: "Plays that repeat a song",
  },
  "album-purist": {
    name: "The Album Purist",
    text: "You let a record play from start to end, as somebody meant it to be.",
    trait: "Plays as part of a whole album",
  },
  magpie: {
    name: "The Magpie",
    text: "You collect what shines, everywhere. No artist gets you alone.",
    trait: "How evenly your artists share the plays",
  },
  weekender: {
    name: "The Weekender",
    text: "During the week you wait. The music begins with the weekend.",
    trait: "Plays on the weekend",
  },
  "long-hauler": {
    name: "The Long Hauler",
    text: "You do not listen to a song, you go on a journey of hours.",
    trait: "Average length without a break",
    format: (hours) => formatListening(hours * 3_600_000),
  },
  clockwork: {
    name: "The Clockwork",
    text: "Your music has its hours, and it is on time.",
    trait: "Listening in your three strongest hours",
  },
};

/** Shares that are closer are about the same. */
const SAME = 0.05;

/**
 * What the value is compared with. A role can stand out in every year, and
 * then "79%, usually 80%" would not explain it.
 */
export const describeUsual = (
  { role, value, usual }: Trait,
  ownReference: boolean,
) =>
  ownReference && Math.abs(value - usual) < SAME
    ? "about the same as always"
    : `usually ${formatTrait({ role, value: usual })}`;

export const formatTrait = ({ role, value }: Pick<Trait, "role" | "value">) =>
  (ROLE_TEXTS[role].format ?? formatShare)(value);
