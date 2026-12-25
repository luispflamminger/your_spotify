import { FC } from "react";

import { Recap, RecapSlide, SlideOf } from "../../../services/apis/recap";
import { SpotifyImage } from "../../../services/types";
import { WorldName } from "../art/worlds";

export type SlideKind = RecapSlide["kind"];

export interface SlideProps<K extends SlideKind> {
  slide: SlideOf<K>;
  recap: Recap;
}

export interface Explanation {
  /** In plain words: what was counted, and what was left out. */
  text: string;
  /** The numbers behind the slide. */
  rows: [label: string, value: string][];
}

export interface SlideDefinition<K extends SlideKind> {
  View: FC<SlideProps<K>>;
  /** Says in one sentence what the slide shows: for screen readers. */
  title: (slide: SlideOf<K>, recap: Recap) => string;
  /** How long autoplay shows the slide. */
  seconds: number;
  world: WorldName;
  /** Colours the slide instead of `world`, if there is a picture. */
  artwork?: {
    images: (slide: SlideOf<K>) => SpotifyImage[];
    mood: "deep" | "vivid";
  };
  /**
   * Colours of the buttons at the top and the bottom, if the slide does not
   * have its ground there.
   */
  chrome?: { top?: string; topLandscape?: string; bottom?: string };
  /** Autoplay waits for an answer. */
  question?: boolean;
  explain: (slide: SlideOf<K>, recap: Recap) => Explanation;
}
