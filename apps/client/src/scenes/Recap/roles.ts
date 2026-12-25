import { Role, Trait } from "../../services/apis/recap";
import { formatShare } from "../../ui";

interface RoleText {
  name: string;
  /** What this role says about the user. */
  text: string;
  /** Name of the measured value. */
  trait: string;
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
    trait: "Plays between 23:00 and 5:00",
  },
  "early-bird": {
    name: "The Early Bird",
    text: "The first song plays before the day has properly started.",
    trait: "Plays between 5:00 and 9:00",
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
    text: "From Monday to Friday you wait. On Saturday the music begins.",
    trait: "Plays on Saturday and Sunday",
  },
  "long-hauler": {
    name: "The Long Hauler",
    text: "You do not listen to a song, you go on a journey of hours.",
    trait: "Average length without a break",
    format: (value) => `${Math.round(value * 60)} min`,
  },
  clockwork: {
    name: "The Clockwork",
    text: "Your music has its hours, and it is on time every day.",
    trait: "Listening in your three strongest hours",
  },
};

export const formatTrait = ({ role, value }: Pick<Trait, "role" | "value">) =>
  (ROLE_TEXTS[role].format ?? formatShare)(value);
