import { RecapSlide } from "../../../services/apis/recap";
import { albums } from "./albums";
import { bigDay } from "./bigDay";
import { calendar } from "./calendar";
import { chapters } from "./chapters";
import { clock } from "./clock";
import { comeback } from "./comeback";
import { SlideDefinition, SlideKind } from "./definition";
import { discovery } from "./discovery";
import { earAge } from "./earAge";
import { fanCard } from "./fanCard";
import { genres } from "./genres";
import { lateNight } from "./lateNight";
import { lightning } from "./lightning";
import { minutes } from "./minutes";
import { obsession } from "./obsession";
import { opening } from "./opening";
import { quiz } from "./quiz";
import { race } from "./race";
import { role } from "./role";
import { skips } from "./skips";
import { sky } from "./sky";
import { standingDate } from "./standingDate";
import { streak } from "./streak";
import { summary } from "./summary";
import { topArtists } from "./topArtists";
import { topSong } from "./topSong";
import { topSongs } from "./topSongs";
import { travel } from "./travel";
import { versus } from "./versus";
import { years } from "./years";

const DEFINITIONS: { [K in SlideKind]: SlideDefinition<K> } = {
  albums,
  bigDay,
  calendar,
  chapters,
  clock,
  comeback,
  discovery,
  earAge,
  fanCard,
  genres,
  lateNight,
  lightning,
  minutes,
  obsession,
  opening,
  quiz,
  race,
  role,
  skips,
  sky,
  standingDate,
  streak,
  summary,
  topArtists,
  topSong,
  topSongs,
  travel,
  versus,
  years,
};

/** The definition for a slide. The two always have the same kind. */
export const definitionOf = (slide: RecapSlide) =>
  DEFINITIONS[slide.kind] as SlideDefinition<SlideKind>;
